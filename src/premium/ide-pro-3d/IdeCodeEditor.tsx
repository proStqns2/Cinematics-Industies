import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Code2, Search, Sparkles, X } from 'lucide-react';
import { LatticeLoader } from '../../components/ui/LatticeLoader';
import type { IdeDiagnostic } from './ideProSchema';
// Monaco LOCAL (npm) : configure loader + workers AVANT le premier rendu.
import './monacoLocal';

const LazyMonaco = lazy(() => import('@monaco-editor/react'));

interface IdeCodeEditorProps {
  filename: string;
  language: 'csharp' | 'typescript' | 'glsl' | 'json';
  value: string;
  readOnly?: boolean;
  startInMonaco?: boolean;
  errorLines?: number[];
  diagnostics?: IdeDiagnostic[];
  onChange: (next: string) => void;
  onRunShortcut?: () => void;
}

const KEYWORD_SETS: Record<IdeCodeEditorProps['language'], Set<string>> = {
  csharp: new Set([
    'using', 'namespace', 'public', 'private', 'static', 'class', 'struct', 'void',
    'return', 'new', 'var', 'const', 'double', 'float', 'int', 'string', 'bool',
    'decimal', 'for', 'foreach', 'while', 'if', 'else', 'true', 'false', 'null',
    'Param', 'MeshBuilder', 'Vector3', 'Math', 'MathF', 'in',
  ]),
  typescript: new Set([
    'export', 'import', 'from', 'const', 'let', 'var', 'function', 'return',
    'interface', 'type', 'as', 'new', 'if', 'else', 'for', 'while', 'true', 'false',
    'number', 'string', 'boolean', 'void',
  ]),
  glsl: new Set([
    'uniform', 'varying', 'attribute', 'in', 'out', 'void', 'float', 'int', 'bool',
    'vec2', 'vec3', 'vec4', 'mat3', 'mat4', 'sampler2D', 'return', 'if', 'else',
    'for', 'const', 'precision', 'highp', 'mediump', 'normalize', 'dot', 'cross',
    'mix', 'smoothstep', 'clamp', 'pow', 'sin', 'cos', 'abs', 'reflect', 'max', 'min',
  ]),
  json: new Set(['true', 'false', 'null']),
};

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function highlightLine(line: string, lang: IdeCodeEditorProps['language']): string {
  if (!line) return ' ';
  const kw = KEYWORD_SETS[lang];
  // Tokenize comments, strings, preprocessor/attributes, hex colors, numbers, identifiers
  const tokenRe =
    /(\/\/.*$|\/\*[\s\S]*?\*\/|\$?"(?:\\.|[^"\\])*"|\[[A-Za-z_][\w]*\([^\]]*\)\]|#[\w]+|\b\d+(?:\.\d+)?[fdm]?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

  let out = '';
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(line)) !== null) {
    if (m.index > last) out += escapeHtml(line.slice(last, m.index));
    const tok = m[0];
    const esc = escapeHtml(tok);
    if (tok.startsWith('//') || tok.startsWith('/*')) {
      out += `<span class="text-slate-500 italic">${esc}</span>`;
    } else if (tok.startsWith('"') || tok.startsWith('$"')) {
      out += `<span class="text-amber-300">${esc}</span>`;
    } else if (tok.startsWith('[')) {
      out += `<span class="text-violet-300 font-semibold">${esc}</span>`;
    } else if (tok.startsWith('#')) {
      out += `<span class="text-fuchsia-300">${esc}</span>`;
    } else if (/^\d/.test(tok)) {
      out += `<span class="text-emerald-300">${esc}</span>`;
    } else if (kw.has(tok)) {
      out += `<span class="text-[#00F0FF] font-semibold">${esc}</span>`;
    } else if (/^(Add[A-Z]|Boolean[A-Z]|Set[A-Z]|DegToRad|RadToDeg)/.test(tok)) {
      out += `<span class="text-sky-200 font-medium">${esc}</span>`;
    } else {
      out += `<span class="text-slate-100">${esc}</span>`;
    }
    last = m.index + tok.length;
  }
  if (last < line.length) out += escapeHtml(line.slice(last));
  return out;
}

/**
 * Instant 0ms syntax-highlighted multi-file code editor (C#, TS, GLSL, JSON)
 * with live error-line gutter, Ctrl+F search, Tab indent, Ctrl+Enter build shortcut,
 * and optional on-demand Monaco Editor mode (never blocks UI on external CDN!).
 */
export const IdeCodeEditor: React.FC<IdeCodeEditorProps> = ({
  filename,
  language,
  value,
  readOnly = false,
  startInMonaco = false,
  errorLines = [],
  diagnostics = [],
  onChange,
  onRunShortcut,
}) => {
  const [useMonaco, setUseMonaco] = useState(startInMonaco);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const taRef = useRef<HTMLTextAreaElement | null>(null);
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const monacoEditorRef = useRef<unknown>(null);
  const monacoApiRef = useRef<unknown>(null);

  const lines = useMemo(() => value.split('\n'), [value]);
  const errorSet = useMemo(() => new Set(errorLines), [errorLines]);
  const diagnosticByLine = useMemo(() => {
    const byLine = new Map<number, IdeDiagnostic[]>();
    diagnostics.forEach((diagnostic) => byLine.set(diagnostic.line, [...(byLine.get(diagnostic.line) ?? []), diagnostic]));
    return byLine;
  }, [diagnostics]);

  useEffect(() => {
    const editor = monacoEditorRef.current as { getModel?: () => unknown } | null;
    const monaco = monacoApiRef.current as {
      editor?: { MarkerSeverity?: { Error: number; Warning: number; Info: number }; setModelMarkers?: (model: unknown, owner: string, markers: unknown[]) => void };
    } | null;
    const model = editor?.getModel?.();
    if (!model || !monaco?.editor?.setModelMarkers || !monaco.editor.MarkerSeverity) return;
    const severity = monaco.editor.MarkerSeverity;
    monaco.editor.setModelMarkers(model, 'ide-pro-3d-transpiler', diagnostics.map((diagnostic) => ({
      startLineNumber: Math.max(1, diagnostic.line),
      endLineNumber: Math.max(1, diagnostic.line),
      startColumn: Math.max(1, diagnostic.column ?? 1),
      endColumn: Math.max(2, (diagnostic.column ?? 1) + 1),
      message: diagnostic.message,
      severity: diagnostic.severity === 'error' ? severity.Error : diagnostic.severity === 'warning' ? severity.Warning : severity.Info,
      source: 'SI-IDE C# subset',
    })));
  }, [diagnostics, filename]);

  const highlightedHtml = useMemo(
    () => lines.map((l) => highlightLine(l, language)).join('\n'),
    [lines, language]
  );

  const matchCount = useMemo(() => {
    if (!searchQuery.trim()) return 0;
    const q = searchQuery.toLowerCase();
    return value.toLowerCase().split(q).length - 1;
  }, [searchQuery, value]);

  const syncScroll = () => {
    const ta = taRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  if (useMonaco) {
    return (
      <div className="flex h-full flex-col bg-[#030508]">
        <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#060912] px-3 py-1 font-mono text-[9.5px] text-slate-400">
          <span className="inline-flex items-center gap-1.5 text-violet-300">
            <Sparkles className="h-3 w-3" /> Monaco Editor ({filename})
          </span>
          <button
            type="button"
            onClick={() => setUseMonaco(false)}
            className="rounded border border-white/10 px-2 py-0.5 text-[9px] text-slate-300 hover:border-[#00F0FF]/50 hover:text-white cursor-pointer"
          >
            Mode Natif Rapide
          </button>
        </div>
        <div className="min-h-0 flex-1">
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center bg-[#030508] text-[#00F0FF]">
                <LatticeLoader label="Chargement Monaco" pattern="orbit" color="#00F0FF" glow />
              </div>
            }
          >
            <LazyMonaco
              height="100%"
              path={filename}
              language={language === 'glsl' ? 'cpp' : language}
              value={value}
              theme="vs-dark"
              loading={
                <div className="flex h-full items-center justify-center bg-[#030508] text-[#00F0FF]">
                  <LatticeLoader label="Initialisation Monaco" pattern="sweep" grid={4} color="#00F0FF" glow />
                </div>
              }
              onMount={(editor, monaco) => {
                monacoEditorRef.current = editor;
                monacoApiRef.current = monaco;
                const model = editor.getModel();
                if (model) monaco.editor.setModelMarkers(model, 'ide-pro-3d-transpiler', diagnostics.map((diagnostic) => ({
                  startLineNumber: Math.max(1, diagnostic.line),
                  endLineNumber: Math.max(1, diagnostic.line),
                  startColumn: Math.max(1, diagnostic.column ?? 1),
                  endColumn: Math.max(2, (diagnostic.column ?? 1) + 1),
                  message: diagnostic.message,
                  severity: diagnostic.severity === 'error' ? monaco.MarkerSeverity.Error : diagnostic.severity === 'warning' ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Info,
                  source: 'SI-IDE C# subset',
                })));
                editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
                  onRunShortcut?.();
                });
              }}
              onChange={(v) => {
                if (!readOnly && typeof v === 'string') onChange(v);
              }}
              options={{
                readOnly,
                fontSize: 12.5,
                fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                automaticLayout: true,
                tabSize: 4,
                smoothScrolling: true,
                padding: { top: 10, bottom: 12 },
              }}
            />
          </Suspense>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[#030508]">
      {/* Thin hairline status bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#060912] px-3 py-1 font-mono text-[9.5px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <Code2 className="h-3 w-3 text-[#00F0FF]" />
          <strong className="text-slate-200">{filename}</strong>
          <span className="opacity-50">·</span>
          <span>{lines.length} lignes</span>
          <span className="hidden text-slate-500 sm:inline">· Ctrl+Entrée = Compiler</span>
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] transition cursor-pointer ${
              searchOpen
                ? 'border-[#00F0FF]/50 bg-[#00F0FF]/15 text-[#00F0FF]'
                : 'border-white/10 text-slate-400 hover:text-white'
            }`}
            title="Rechercher (Ctrl+F)"
          >
            <Search className="h-2.5 w-2.5" />
          </button>
          <button
            type="button"
            onClick={() => setUseMonaco(true)}
            className="rounded border border-white/10 px-2 py-0.5 text-[9px] text-slate-300 transition hover:border-violet-400/50 hover:text-violet-200 cursor-pointer"
            title="Basculer vers Monaco Editor (CDN requis)"
          >
            Monaco
          </button>
        </div>
      </div>

      {/* Inline search bar */}
      {searchOpen && (
        <div className="flex items-center gap-2 border-b border-white/[0.08] bg-black/70 px-3 py-1 font-mono text-[10px]">
          <Search className="h-3 w-3 text-[#00F0FF]" />
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher dans le fichier…"
            className="flex-1 bg-transparent text-white outline-none placeholder:text-slate-600"
          />
          {searchQuery && (
            <span className="text-[9px] text-cyan-300">{matchCount} occ.</span>
          )}
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery('');
            }}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Synchronized gutter + syntax overlay + editable textarea */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden font-mono text-[12px] leading-[1.6]">
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-11 shrink-0 select-none overflow-hidden border-r border-white/[0.07] bg-[#04070e] py-3 pr-2.5 text-right text-[11px] text-slate-600"
        >
          {lines.map((_, idx) => {
            const lineNo = idx + 1;
            const lineDiagnostics = diagnosticByLine.get(lineNo) ?? [];
            const hasErr = errorSet.has(lineNo) || lineDiagnostics.some((item) => item.severity === 'error');
            const details = lineDiagnostics.map((item) => `col. ${item.column ?? 1}: ${item.message}`).join(' · ');
            return (
              <div
                key={idx}
                title={details || undefined}
                className={hasErr ? 'rounded-r bg-rose-500/25 pr-1 font-bold text-rose-300' : ''}
              >
                {lineNo}
              </div>
            );
          })}
        </div>

        <div className="relative min-w-0 flex-1 overflow-hidden">
          <pre
            ref={preRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 m-0 overflow-hidden whitespace-pre p-3 font-mono text-[12px] leading-[1.6]"
            dangerouslySetInnerHTML={{ __html: highlightedHtml }}
          />
          <textarea
            ref={taRef}
            value={value}
            readOnly={readOnly}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            onScroll={syncScroll}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                onRunShortcut?.();
              } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
                e.preventDefault();
                setSearchOpen(true);
              } else if (e.key === 'Tab' && !readOnly) {
                e.preventDefault();
                const el = e.currentTarget;
                const s = el.selectionStart;
                const next = `${value.slice(0, s)}    ${value.slice(el.selectionEnd)}`;
                onChange(next);
                window.requestAnimationFrame(() => {
                  el.selectionStart = el.selectionEnd = s + 4;
                });
              }
            }}
            className="absolute inset-0 h-full w-full resize-none overflow-auto whitespace-pre bg-transparent p-3 font-mono text-[12px] leading-[1.6] text-transparent caret-[#00F0FF] outline-none selection:bg-[#00F0FF]/25"
          />
        </div>
      </div>
    </div>
  );
};
