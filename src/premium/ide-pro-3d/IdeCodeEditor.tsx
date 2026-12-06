import React, { useEffect, useState } from 'react';
import Editor from '@monaco-editor/react';
import { Code2, Sparkles } from 'lucide-react';

interface IdeCodeEditorProps {
  filename: string;
  language: 'csharp' | 'typescript' | 'glsl' | 'json';
  value: string;
  readOnly?: boolean;
  onChange: (next: string) => void;
  onRunShortcut?: () => void;
}

/**
 * Multi-file Monaco Editor wrapper with automatic instant fallback to a
 * line-numbered dark industrial code editor if the Monaco CDN is blocked/offline.
 */
export const IdeCodeEditor: React.FC<IdeCodeEditorProps> = ({
  filename,
  language,
  value,
  readOnly = false,
  onChange,
  onRunShortcut,
}) => {
  const [monacoReady, setMonacoReady] = useState(false);
  const [useFallback, setUseFallback] = useState(false);

  // If Monaco CDN has not mounted within 4.5s (e.g. offline network), switch cleanly to built-in editor
  useEffect(() => {
    if (monacoReady || useFallback) return;
    const timer = window.setTimeout(() => {
      if (!monacoReady) setUseFallback(true);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [monacoReady, useFallback]);

  const lines = value.split('\n');
  const monacoLang = language === 'glsl' ? 'cpp' : language;

  if (useFallback) {
    return (
      <div className="flex h-full flex-col bg-[#060d12]">
        <div className="flex items-center justify-between border-b border-white/10 bg-black/40 px-3 py-1 font-mono text-[9.5px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Code2 className="h-3 w-3 text-emerald-300" />
            Éditeur intégré hors ligne ({filename} · {lines.length} lignes)
          </span>
          <button
            type="button"
            onClick={() => {
              setMonacoReady(false);
              setUseFallback(false);
            }}
            className="text-amber-300 underline hover:text-amber-200 cursor-pointer"
          >
            Réessayer Monaco
          </button>
        </div>
        <div className="relative flex flex-1 overflow-auto font-mono text-[12px] leading-[1.6]">
          <div
            aria-hidden
            className="select-none border-r border-white/10 bg-black/35 px-3 py-3 text-right text-slate-500"
          >
            {lines.map((_, idx) => (
              <div key={idx}>{idx + 1}</div>
            ))}
          </div>
          <textarea
            value={value}
            readOnly={readOnly}
            spellCheck={false}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                onRunShortcut?.();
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
            className="min-h-full flex-1 resize-none bg-transparent p-3 text-emerald-100 outline-none"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full bg-[#060d12]">
      <Editor
        height="100%"
        path={filename}
        language={monacoLang}
        value={value}
        theme="vs-dark"
        loading={
          <div className="flex h-full items-center justify-center gap-2 bg-[#060d12] font-mono text-xs text-emerald-200">
            <Sparkles className="h-4 w-4 animate-pulse" /> Chargement Monaco Editor…
          </div>
        }
        onMount={(editor, monaco) => {
          setMonacoReady(true);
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
          lineNumbersMinChars: 3,
          padding: { top: 10, bottom: 12 },
          wordWrap: 'off',
          renderLineHighlight: 'all',
        }}
      />
    </div>
  );
};
