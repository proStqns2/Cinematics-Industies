import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Terminal,
  Trash2,
  Sparkles,
  Loader2,
  Copy,
  Check,
  CornerDownLeft,
  Activity,
} from 'lucide-react';
import type {
  GeminiConfig,
  MechanicalAnalysis,
  MechaProject,
  PipelineProgress,
  SysMLAuditReport,
  TelemetryLog,
  WorkshopId,
} from '../types/mecha';
import { JOINT_TYPE_LIST } from '../utils/mechanicalCalc';

export const MUSE_INSTALL_PS1 = 'irm https://dev.meta.ai/install.ps1 | iex';

interface CliEntry {
  id: string;
  kind: 'cmd' | 'out' | 'ok' | 'warn' | 'err' | 'muted';
  text: string;
}

interface TelemetryConsoleProps {
  logs: TelemetryLog[];
  open: boolean;
  progress: PipelineProgress;
  onToggle: () => void;
  onClear: () => void;
  /** Optional real app context empowering interactive Muse CLI commands */
  project?: MechaProject;
  analysis?: MechanicalAnalysis;
  auditReport?: SysMLAuditReport;
  geminiConfig?: GeminiConfig;
  onSelectWorkshop?: (id: WorkshopId) => void;
  onRunSparkPrompt?: (prompt: string) => void;
  onOpenApiModal?: () => void;
}

const AGENT_COLORS: Record<TelemetryLog['agent'], string> = {
  SYSTEM: 'text-slate-300 bg-slate-700/50',
  VISION: 'text-sky-300 bg-sky-500/15',
  CINÉMATIQUE: 'text-[#00F5D4] bg-[#00F5D4]/15',
  SYSML: 'text-violet-300 bg-violet-500/15',
  AUDITEUR: 'text-amber-300 bg-amber-500/15',
  COPILOTE: 'text-emerald-300 bg-emerald-500/15',
  LABO: 'text-rose-300 bg-rose-500/15',
};

const LEVEL_TEXT: Record<TelemetryLog['level'], string> = {
  info: 'text-slate-300',
  success: 'text-emerald-300',
  warn: 'text-amber-300',
  error: 'text-rose-300',
  humor: 'text-[#00F5D4] italic',
};

const INITIAL_CLI_ENTRIES: CliEntry[] = [
  {
    id: 'boot-1',
    kind: 'ok',
    text: 'Muse CLI // SI-Spark Integrated Terminal · Développement de RYAD YAZIDI',
  },
  {
    id: 'boot-2',
    kind: 'muted',
    text: `Installateur local Windows PowerShell : ${MUSE_INSTALL_PS1}  (tapez "install" pour copier)`,
  },
  {
    id: 'boot-3',
    kind: 'muted',
    text: 'Commandes intégrées : help · status · analyze · joints · sysml audit · api health · open <atelier> · spark <prompt> · clear',
  },
];

const WORKSHOP_ALIASES: Record<string, WorkshopId> = {
  home: 'home',
  accueil: 'home',
  kinematics: 'kinematics',
  iso: 'kinematics',
  schema: 'kinematics',
  joints: 'joints',
  liaisons: 'joints',
  sysml: 'sysml-home',
  req: 'sysml-req',
  bdd: 'sysml-bdd',
  ibd: 'sysml-ibd',
  stm: 'sysml-stm',
  seq: 'sysml-seq',
  uc: 'sysml-uc',
  act: 'sysml-act',
  ingestion: 'ingestion',
  sd: 'system-design',
  'system-design': 'system-design',
  spark: 'spark',
  doom: 'spark',
  'doom-spark': 'spark',
  workspace: 'workspace',
  cloud: 'workspace',
  export: 'export',
  exports: 'export',
};

export const TelemetryConsole: React.FC<TelemetryConsoleProps> = ({
  logs,
  open,
  progress,
  onToggle,
  onClear,
  project,
  analysis,
  auditReport,
  geminiConfig,
  onSelectWorkshop,
  onRunSparkPrompt,
  onOpenApiModal,
}) => {
  const [tab, setTab] = useState<'telemetry' | 'muse'>('telemetry');
  const [cliEntries, setCliEntries] = useState<CliEntry[]>(INITIAL_CLI_ENTRIES);
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState<number>(-1);
  const [copiedInstall, setCopiedInstall] = useState(false);
  const [cliBusy, setCliBusy] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const cliScrollRef = useRef<HTMLDivElement>(null);
  const cliInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && tab === 'telemetry' && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs, open, tab]);

  useEffect(() => {
    if (open && tab === 'muse' && cliScrollRef.current) {
      cliScrollRef.current.scrollTop = cliScrollRef.current.scrollHeight;
    }
  }, [cliEntries, open, tab]);

  const pushCli = (entries: Array<Omit<CliEntry, 'id'>>) => {
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setCliEntries((prev) => [
      ...prev.slice(-140),
      ...entries.map((e, i) => ({ ...e, id: `${stamp}-${i}` })),
    ]);
  };

  const copyInstallSnippet = () => {
    try {
      void navigator.clipboard.writeText(MUSE_INSTALL_PS1);
      setCopiedInstall(true);
      window.setTimeout(() => setCopiedInstall(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const executeCommand = async (raw: string) => {
    const line = raw.trim();
    if (!line) return;

    setHistory((prev) => [line, ...prev.slice(0, 49)]);
    setHistIdx(-1);
    setInput('');
    pushCli([{ kind: 'cmd', text: `muse> ${line}` }]);

    const normalized = line.replace(/^muse\s+/i, '').trim();
    const lower = normalized.toLowerCase();

    if (lower === 'clear' || lower === 'cls') {
      setCliEntries([]);
      return;
    }

    if (
      lower === 'install' ||
      lower.includes('dev.meta.ai/install.ps1') ||
      lower.startsWith('irm ')
    ) {
      copyInstallSnippet();
      pushCli([
        {
          kind: 'warn',
          text: 'Note sécurité navigateur : une page web ne peut pas exécuter PowerShell distant dans le sandbox.',
        },
        {
          kind: 'ok',
          text: `Commande copiée — exécutez-la dans Windows PowerShell sur votre machine :`,
        },
        { kind: 'out', text: `  ${MUSE_INSTALL_PS1}` },
        {
          kind: 'muted',
          text: 'Dans SI-Spark, utilisez directement les commandes locales ci-dessous (tapez "help").',
        },
      ]);
      return;
    }

    if (lower === 'help' || lower === '?' || lower === '--help') {
      pushCli([
        { kind: 'ok', text: '── COMMANDES MUSE CLI · SI-SPARK ──' },
        { kind: 'out', text: '  status              État projet actif, Gemini API, m/h, score SysML' },
        { kind: 'out', text: '  analyze             Calcul détaillé mobilité & hyperstaticité (ISO 3952)' },
        { kind: 'out', text: '  joints              Lister les 20 liaisons mécaniques NF EN ISO 3952' },
        { kind: 'out', text: '  sysml audit         Score & diagnostics qualité des 7 diagrammes SysML' },
        { kind: 'out', text: '  api health          Requête live GET /api/v1/health (Express 5)' },
        { kind: 'out', text: '  api key             Ouvrir le coffre AES-GCM de clé API Gemini' },
        { kind: 'out', text: '  open <atelier>      Ouvrir: home|kinematics|joints|sysml|sd|spark|export' },
        { kind: 'out', text: '  spark <prompt>      Lancer une génération dans Doom Spark' },
        { kind: 'out', text: '  install             Copier: irm https://dev.meta.ai/install.ps1 | iex' },
        { kind: 'out', text: '  clear               Effacer l’écran du terminal' },
      ]);
      return;
    }

    if (lower === 'status') {
      const hasKey = Boolean(geminiConfig?.apiKey?.trim());
      pushCli([
        { kind: 'ok', text: `Projet : ${project?.name ?? 'N/A'} (${project?.id ?? '—'})` },
        {
          kind: 'out',
          text: `Cinématique : ${project?.solids.length ?? 0} solides · ${project?.joints.length ?? 0} liaisons · m=${analysis?.m ?? '—'} · h=${analysis?.h ?? '—'} (${analysis?.status ?? '—'})`,
        },
        {
          kind: 'out',
          text: `SysML : ${project?.requirements.length ?? 0} exigences · ${project?.bddBlocks.length ?? 0} blocs · Audit QC = ${auditReport?.score ?? '—'}/100`,
        },
        {
          kind: hasKey ? 'ok' : 'warn',
          text: `Gemini IA : ${hasKey ? `CLÉ ACTIVE (${geminiConfig?.model})` : 'Mode analytique local (tapez "api key" pour configurer)'}`,
        },
      ]);
      return;
    }

    if (lower === 'analyze' || lower === 'hyperstatism' || lower === 'calc') {
      if (!analysis || !project) {
        pushCli([{ kind: 'warn', text: 'Aucun projet mécanique actif dans ce contexte.' }]);
        return;
      }
      pushCli([
        { kind: 'ok', text: `── ANALYSE CINÉMATIQUE : ${project.name} ──` },
        {
          kind: 'out',
          text: `Solides N=${analysis.N} · Liaisons L=${analysis.L} · γ=${analysis.gamma} cycle(s) indépendant(s)`,
        },
        {
          kind: 'out',
          text: `Ic=${analysis.Ic} (spatial) · Ic_p=${analysis.IcPlanar} (plan) · Chaîne : ${analysis.chainType}`,
        },
        {
          kind: 'out',
          text: `Mobilité m=${analysis.m} (mu=${analysis.mu}, mi=${analysis.mi}) · Hyperstaticité h=${analysis.h} (h_p=${analysis.hPlanar}) · Statut=${analysis.status.toUpperCase()}`,
        },
        { kind: 'muted', text: analysis.pedagogicalSummary },
      ]);
      return;
    }

    if (lower === 'joints' || lower === 'liaisons') {
      pushCli([
        { kind: 'ok', text: `Catalogue ISO 3952 (${JOINT_TYPE_LIST.length} liaisons disponibles) :` },
        ...JOINT_TYPE_LIST.map((j) => ({
          kind: 'out' as const,
          text: `  ${j.type.padEnd(20, ' ')}  DDL=${j.ddl}  Ns=${j.inconnuesStatiques}  — ${j.label}`,
        })),
      ]);
      return;
    }

    if (lower === 'sysml audit' || lower === 'audit') {
      if (!auditReport) {
        pushCli([{ kind: 'warn', text: 'Rapport d’audit SysML indisponible.' }]);
        return;
      }
      const issues = auditReport.issues.slice(0, 6);
      pushCli([
        {
          kind: auditReport.score >= 80 ? 'ok' : 'warn',
          text: `Audit SysML : ${auditReport.score}/100 (${auditReport.status}) · ${auditReport.issues.length} constat(s)`,
        },
        ...issues.map((f) => ({
          kind: (f.severity === 'error' ? 'err' : f.severity === 'warning' ? 'warn' : 'muted') as CliEntry['kind'],
          text: `  [${f.severity.toUpperCase()}] ${f.title} — ${f.description}`,
        })),
      ]);
      return;
    }

    if (lower === 'api key' || lower === 'apikey' || lower === 'config') {
      if (onOpenApiModal) {
        onOpenApiModal();
        pushCli([{ kind: 'ok', text: 'Ouverture du coffre chiffré AES-GCM Gemini API…' }]);
      } else {
        pushCli([{ kind: 'warn', text: 'Utilisez l’icône clé dans la barre supérieure.' }]);
      }
      return;
    }

    if (lower === 'api health' || lower === 'health' || lower === 'ping') {
      setCliBusy(true);
      try {
        const t0 = performance.now();
        const res = await fetch('/api/v1/health');
        const ms = Math.round(performance.now() - t0);
        if (!res.ok) {
          pushCli([{ kind: 'err', text: `GET /api/v1/health → HTTP ${res.status} (${ms} ms)` }]);
        } else {
          const data = (await res.json()) as Record<string, unknown>;
          pushCli([
            { kind: 'ok', text: `GET /api/v1/health → 200 OK (${ms} ms)` },
            { kind: 'out', text: `  ${JSON.stringify(data)}` },
          ]);
        }
      } catch (err) {
        pushCli([
          {
            kind: 'err',
            text: `API Express inaccessible : ${err instanceof Error ? err.message : 'erreur réseau'}`,
          },
        ]);
      } finally {
        setCliBusy(false);
      }
      return;
    }

    if (lower.startsWith('open ') || lower.startsWith('cd ') || lower.startsWith('goto ')) {
      const targetKey = lower.split(/\s+/)[1] || '';
      const resolved = WORKSHOP_ALIASES[targetKey];
      if (!resolved) {
        pushCli([
          {
            kind: 'err',
            text: `Atelier inconnu « ${targetKey} ». Essayez : home, kinematics, joints, sysml, req, bdd, ibd, stm, seq, uc, act, sd, spark, workspace, export.`,
          },
        ]);
        return;
      }
      onSelectWorkshop?.(resolved);
      pushCli([{ kind: 'ok', text: `Navigation → ${resolved}` }]);
      return;
    }

    if (lower.startsWith('spark ') || lower.startsWith('generate ') || lower.startsWith('gen ')) {
      const promptText = normalized.replace(/^(spark|generate|gen)\s+/i, '').trim();
      if (!promptText) {
        pushCli([{ kind: 'warn', text: 'Usage : spark <description du mécanisme ou architecture>' }]);
        return;
      }
      if (onRunSparkPrompt) {
        onRunSparkPrompt(promptText);
        pushCli([
          { kind: 'ok', text: `Transfert vers Doom Spark Forge : « ${promptText} »` },
        ]);
      } else {
        onSelectWorkshop?.('spark');
        pushCli([{ kind: 'ok', text: `Ouverture de Doom Spark…` }]);
      }
      return;
    }

    pushCli([
      {
        kind: 'err',
        text: `Commande non reconnue : « ${line} ». Tapez "help" pour afficher les commandes disponibles.`,
      },
    ]);
  };

  const latest = logs[logs.length - 1];

  return (
    <div className="shrink-0 border-t border-slate-800/90 bg-[#070a10]/96 backdrop-blur-xl z-20 no-print">
      {/* Compact Header Strip */}
      <div
        onClick={onToggle}
        className="h-8 px-3 flex items-center justify-between gap-2 cursor-pointer hover:bg-white/[0.03] transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          {progress.running || cliBusy ? (
            <Loader2 className="w-3.5 h-3.5 text-[#20B879] animate-spin shrink-0" />
          ) : (
            <Terminal className="w-3.5 h-3.5 text-[#20B879] shrink-0" />
          )}

          {/* Switchable Tabs directly in the bottom bar */}
          <div
            className="flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                setTab('telemetry');
                if (!open) onToggle();
              }}
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wider transition cursor-pointer ${
                tab === 'telemetry' && open
                  ? 'bg-[#00F5D4]/15 text-[#00F5D4] ring-1 ring-[#00F5D4]/35'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Activity className="h-2.5 w-2.5" />
              Telemetry ({logs.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('muse');
                if (!open) onToggle();
                window.setTimeout(() => cliInputRef.current?.focus(), 60);
              }}
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wider transition cursor-pointer ${
                tab === 'muse' && open
                  ? 'bg-[#063C2C] text-[#20B879] ring-1 ring-[#20B879]/50'
                  : 'text-[#AEB7C0] hover:text-[#20B879]'
              }`}
            >
              <span>▸ Muse CLI</span>
            </button>
          </div>

          {latest && tab === 'telemetry' && (
            <span className={`hidden md:inline text-[11px] font-mono truncate ${LEVEL_TEXT[latest.level]}`}>
              [{latest.agent}] {latest.message}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {progress.running && (
            <div className="hidden sm:flex items-center gap-2">
              <div className="w-24 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#00F5D4] to-[#20B879] transition-all duration-500"
                  style={{ width: `${progress.pct}%` }}
                />
              </div>
              <span className="text-[10px] font-mono text-[#00F5D4]">{progress.pct}%</span>
            </div>
          )}

          {open && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (tab === 'telemetry') onClear();
                else setCliEntries([]);
              }}
              className="p-1 text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
              title={tab === 'telemetry' ? 'Effacer les logs' : 'Effacer Muse CLI'}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
          )}
        </div>
      </div>

      {/* Expanded Drawer */}
      {open && tab === 'telemetry' && (
        <div className="border-t border-slate-800/90 bg-[#050810]/98">
          {(progress.running || progress.pct === 100) && (
            <div className="px-3 py-1.5 border-b border-slate-800/70 flex items-center gap-2 overflow-x-auto">
              <Sparkles className="w-3.5 h-3.5 text-[#00F5D4] shrink-0" />
              {progress.steps.map((st, idx) => (
                <div
                  key={st.key}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono border shrink-0 ${
                    st.status === 'active'
                      ? 'bg-[#00F5D4]/15 border-[#00F5D4]/50 text-[#00F5D4]'
                      : st.status === 'done'
                        ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                        : st.status === 'error'
                          ? 'bg-rose-500/12 border-rose-500/35 text-rose-300'
                          : 'bg-slate-900 border-slate-800 text-slate-500'
                  }`}
                >
                  <span>0{idx + 1}</span>
                  <span>{st.label}</span>
                </div>
              ))}
            </div>
          )}

          <div
            ref={scrollRef}
            className="h-40 overflow-y-auto px-3 py-2 space-y-1 font-mono text-[11px]"
          >
            {logs.length === 0 && (
              <div className="text-slate-500">Aucun événement de télémétrie.</div>
            )}
            {logs.map((log) => (
              <div key={log.id} className="flex items-start gap-2 leading-relaxed">
                <span className="text-slate-500 shrink-0 text-[10px] pt-0.5">{log.timestamp}</span>
                <span
                  className={`px-1.5 py-0 rounded text-[10px] font-semibold shrink-0 ${
                    AGENT_COLORS[log.agent]
                  }`}
                >
                  {log.agent}
                </span>
                <span className={LEVEL_TEXT[log.level]}>
                  {log.message}
                  {log.detail && <span className="text-slate-500 ml-1.5">({log.detail})</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {open && tab === 'muse' && (
        <div className="border-t border-[#303943]/80 bg-[#080A0D]">
          {/* Copyable Windows PowerShell Muse CLI installer strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#303943]/60 bg-[#101419] px-3 py-1.5 font-mono text-[10px]">
            <div className="flex flex-wrap items-center gap-2 text-[#AEB7C0]">
              <span className="rounded border border-[#A88A50]/50 bg-[#A88A50]/12 px-1.5 py-0.5 text-[8.5px] font-semibold uppercase tracking-wider text-[#C9AD72]">
                Muse CLI · Local PS1
              </span>
              <code className="rounded bg-[#080A0D] px-2 py-0.5 text-[#20B879]">
                {MUSE_INSTALL_PS1}
              </code>
              <span className="hidden text-[9px] text-[#68737E] xl:inline">
                (à exécuter dans Windows PowerShell local — commandes SI-Spark actives ci-dessous)
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={copyInstallSnippet}
                className="inline-flex items-center gap-1 rounded border border-[#303943] bg-[#080A0D] px-2 py-0.5 text-[9.5px] text-[#AEB7C0] hover:border-[#20B879] hover:text-white cursor-pointer"
              >
                {copiedInstall ? (
                  <>
                    <Check className="h-3 w-3 text-[#20B879]" /> Copié
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> Copier
                  </>
                )}
              </button>
              {(['status', 'analyze', 'api health', 'help'] as const).map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => void executeCommand(cmd)}
                  className="hidden rounded border border-[#303943]/80 bg-[#080A0D] px-1.5 py-0.5 text-[9px] text-[#68737E] hover:border-[#087A50] hover:text-[#20B879] sm:inline-block cursor-pointer"
                >
                  {cmd}
                </button>
              ))}
            </div>
          </div>

          {/* Scrollable terminal history */}
          <div
            ref={cliScrollRef}
            onClick={() => cliInputRef.current?.focus()}
            className="doom-mono h-36 overflow-y-auto px-3 py-2 space-y-0.5 text-[11px] leading-relaxed cursor-text"
          >
            {cliEntries.map((entry) => (
              <div
                key={entry.id}
                className={`whitespace-pre-wrap break-words ${
                  entry.kind === 'cmd'
                    ? 'font-semibold text-[#E6EDF3]'
                    : entry.kind === 'ok'
                      ? 'text-[#20B879]'
                      : entry.kind === 'warn'
                        ? 'text-[#C9AD72]'
                        : entry.kind === 'err'
                          ? 'text-rose-400'
                          : entry.kind === 'muted'
                            ? 'text-[#68737E]'
                            : 'text-[#AEB7C0]'
                }`}
              >
                {entry.text}
              </div>
            ))}
          </div>

          {/* Interactive prompt line */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void executeCommand(input);
            }}
            className="doom-mono flex items-center gap-2 border-t border-[#303943]/60 bg-[#0B0F13] px-3 py-1.5 text-[11.5px]"
          >
            <span className="shrink-0 font-semibold text-[#20B879]">PS SI-Spark\muse&gt;</span>
            <input
              ref={cliInputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp' && history.length > 0) {
                  e.preventDefault();
                  const next = Math.min(history.length - 1, histIdx + 1);
                  setHistIdx(next);
                  setInput(history[next] ?? '');
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  if (histIdx <= 0) {
                    setHistIdx(-1);
                    setInput('');
                  } else {
                    const next = histIdx - 1;
                    setHistIdx(next);
                    setInput(history[next] ?? '');
                  }
                }
              }}
              placeholder="Tapez help, status, analyze, joints, api health, open spark, spark réducteur..."
              autoComplete="off"
              spellCheck={false}
              className="flex-1 bg-transparent text-[#E6EDF3] placeholder:text-[#4b5563] focus:outline-none"
            />
            <button
              type="submit"
              disabled={cliBusy}
              className="inline-flex items-center gap-1 rounded border border-[#087A50]/70 bg-[#063C2C]/70 px-2 py-0.5 text-[9.5px] font-semibold text-[#20B879] hover:border-[#20B879] cursor-pointer"
            >
              <CornerDownLeft className="h-3 w-3" />
              Run
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
