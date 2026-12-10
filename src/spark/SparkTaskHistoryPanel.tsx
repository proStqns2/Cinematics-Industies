import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Filter,
  History,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import type {
  AgentStructuredOutput,
  SiSparkAgentId,
} from '../extensions/schemas/siStudioSchemas';
import { getAgentById, SI_SPARK_AGENTS } from './siSparkAgents';

export interface SparkTaskHistoryEntry {
  id: string;
  projectId: string;
  projectName: string;
  agentId: SiSparkAgentId;
  prompt: string;
  zodValid: boolean;
  output: AgentStructuredOutput;
  createdAt: string;
  pipelineLabel?: string;
}

const HISTORY_STORAGE_KEY = 'si_spark_task_history_v1';
const MAX_HISTORY_ENTRIES = 60;

export function loadSparkTaskHistory(): SparkTaskHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SparkTaskHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveSparkTaskHistory(entries: SparkTaskHistoryEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_HISTORY_ENTRIES))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function appendSparkTaskEntry(
  prev: SparkTaskHistoryEntry[],
  item: Omit<SparkTaskHistoryEntry, 'id' | 'createdAt'>
): SparkTaskHistoryEntry[] {
  const entry: SparkTaskHistoryEntry = {
    ...item,
    id: `TASK-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    createdAt: new Date().toISOString(),
  };
  const next = [entry, ...prev].slice(0, MAX_HISTORY_ENTRIES);
  saveSparkTaskHistory(next);
  return next;
}

export function clearSparkTaskHistory(): SparkTaskHistoryEntry[] {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  return [];
}

export function exportHistoryAsMarkdown(entries: SparkTaskHistoryEntry[]): string {
  const lines: string[] = [
    '# Journal des Tâches & Exécutions IA — SI-SPARK (SI-Studio)',
    '> Développement de RYAD YAZIDI',
    `> Exporté le ${new Date().toISOString()} (${entries.length} exécution(s))`,
    '',
  ];
  for (const e of entries) {
    lines.push(`## [${e.id}] ${e.output.agentName} (${e.output.mode})`);
    lines.push(
      `- **Projet** : ${e.projectName} · **Durée** : ${e.output.durationMs} ms · **Confiance** : ${Math.round(e.output.confidence * 100)} % · **Zod** : ${e.zodValid ? 'VALIDE' : 'ALERTE'}`
    );
    if (e.pipelineLabel) lines.push(`- **Pipeline** : ${e.pipelineLabel}`);
    lines.push(`- **Prompt** : ${e.prompt}`);
    lines.push('');
    lines.push(`**Synthèse** : ${e.output.summary}`);
    lines.push('');
    if (e.output.findings.length > 0) {
      lines.push('### Constats');
      for (const f of e.output.findings) {
        lines.push(`- \`[${f.severity.toUpperCase()}]\` **${f.title}** — ${f.detail}`);
      }
      lines.push('');
    }
    if (e.output.recommendations.length > 0) {
      lines.push('### Recommandations');
      for (const r of e.output.recommendations) lines.push(`- ${r}`);
      lines.push('');
    }
    lines.push('---');
    lines.push('');
  }
  return lines.join('\n');
}

interface SparkTaskHistoryPanelProps {
  entries: SparkTaskHistoryEntry[];
  onClear: () => void;
  onDeleteEntry: (id: string) => void;
  onRerunEntry?: (entry: SparkTaskHistoryEntry) => void;
  onNotify: (msg: string) => void;
}

/**
 * Historique persistant des tâches IA & pipelines `SI-SPARK` (localStorage),
 * avec filtres par agent/mode, métriques de latence/coût USD, comparaison
 * rapide entre 2 exécutions et export JSON / Markdown.
 */
export const SparkTaskHistoryPanel: React.FC<SparkTaskHistoryPanelProps> = ({
  entries,
  onClear,
  onDeleteEntry,
  onRerunEntry,
  onNotify,
}) => {
  const [agentFilter, setAgentFilter] = useState<'all' | SiSparkAgentId>('all');
  const [modeFilter, setModeFilter] = useState<'all' | 'gemini-live' | 'local-analytical'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [compareId, setCompareId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return entries.filter((e) => {
      if (agentFilter !== 'all' && e.agentId !== agentFilter) return false;
      if (modeFilter !== 'all' && e.output.mode !== modeFilter) return false;
      return true;
    });
  }, [entries, agentFilter, modeFilter]);

  const kpis = useMemo(() => {
    const total = entries.length;
    const liveCount = entries.filter((e) => e.output.mode === 'gemini-live').length;
    const zodOkCount = entries.filter((e) => e.zodValid).length;
    const avgMs =
      total > 0
        ? Math.round(entries.reduce((acc, e) => acc + e.output.durationMs, 0) / total)
        : 0;
    const totalCost = entries.reduce((acc, e) => acc + (e.output.estimatedCostUsd ?? 0), 0);
    const totalTokens = entries.reduce((acc, e) => acc + (e.output.estimatedTokens ?? 0), 0);
    return { total, liveCount, zodOkCount, avgMs, totalCost, totalTokens };
  }, [entries]);

  const activeEntry =
    filtered.find((e) => e.id === selectedId) ?? filtered[0] ?? null;
  const compareEntry =
    compareId ? entries.find((e) => e.id === compareId) ?? null : null;

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Fichier ${filename} téléchargé.`);
  };

  return (
    <div className="space-y-4 rounded-2xl border border-amber-400/25 bg-[#090d16]/88 p-4 backdrop-blur-xl">
      {/* En-tête + actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
            <History className="h-4 w-4" />
          </div>
          <div>
            <h3 className="font-display text-sm font-bold text-white">
              Historique des Tâches IA &amp; Pipelines ({entries.length})
            </h3>
            <p className="font-mono text-[10px] text-slate-400">
              Journal persistant Zod · Latence · Tokens · Comparateur d’exécutions
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              downloadFile(
                exportHistoryAsMarkdown(filtered),
                'si-spark-history.md',
                'text/markdown;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-[10px] text-slate-200 transition hover:border-amber-400/45 disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3 w-3" />
            .md
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              downloadFile(
                JSON.stringify(filtered, null, 2),
                'si-spark-history.json',
                'application/json'
              )
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-[10px] text-slate-200 transition hover:border-cyan-400/45 disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3 w-3" />
            .json
          </button>
          <button
            type="button"
            disabled={entries.length === 0}
            onClick={() => {
              onClear();
              setSelectedId(null);
              setCompareId(null);
              onNotify('Historique SI-SPARK vidé.');
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 font-mono text-[10px] text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
            Vider
          </button>
        </div>
      </div>

      {/* Bandeau KPI */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2">
          <div className="font-mono text-[9.5px] uppercase text-slate-400">Exécutions</div>
          <div className="font-display text-lg font-bold text-white">{kpis.total}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2">
          <div className="font-mono text-[9.5px] uppercase text-slate-400">Gemini Live</div>
          <div className="font-display text-lg font-bold text-amber-300">{kpis.liveCount}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2">
          <div className="font-mono text-[9.5px] uppercase text-slate-400">Zod valides</div>
          <div className="font-display text-lg font-bold text-emerald-300">
            {kpis.zodOkCount}/{kpis.total}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2">
          <div className="font-mono text-[9.5px] uppercase text-slate-400">Latence moy.</div>
          <div className="font-display text-lg font-bold text-cyan-300">{kpis.avgMs} ms</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2">
          <div className="font-mono text-[9.5px] uppercase text-slate-400">Tokens / Coût</div>
          <div className="font-mono text-xs font-bold text-slate-100 mt-1">
            {kpis.totalTokens} · ${kpis.totalCost.toFixed(4)}
          </div>
        </div>
      </div>

      {/* Filtres */}
      <div className="flex flex-wrap items-center gap-2 border-y border-slate-800/80 py-2 font-mono text-[10.5px]">
        <Filter className="h-3.5 w-3.5 text-slate-400" />
        <select
          value={agentFilter}
          onChange={(e) => setAgentFilter(e.target.value as 'all' | SiSparkAgentId)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200 focus:border-amber-400 focus:outline-none"
        >
          <option value="all">Tous les agents (10)</option>
          {SI_SPARK_AGENTS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.shortTitle}
            </option>
          ))}
        </select>

        <select
          value={modeFilter}
          onChange={(e) =>
            setModeFilter(e.target.value as 'all' | 'gemini-live' | 'local-analytical')
          }
          className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200 focus:border-amber-400 focus:outline-none"
        >
          <option value="all">Tous les modes</option>
          <option value="gemini-live">Gemini Live</option>
          <option value="local-analytical">Repli analytique local</option>
        </select>

        {compareEntry && (
          <button
            type="button"
            onClick={() => setCompareId(null)}
            className="ml-auto rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] text-cyan-200 cursor-pointer"
          >
            Fermer comparateur ({compareEntry.id}) ×
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-950/50 py-10 text-center">
          <Sparkles className="mx-auto h-6 w-6 text-amber-400/60" />
          <p className="mt-2 text-xs text-slate-300">
            Aucune tâche enregistrée pour ce filtre. Lancez un agent depuis la console ou un pipeline rapide.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Liste des exécutions */}
          <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1 lg:col-span-5">
            {filtered.map((entry) => {
              const def = getAgentById(entry.agentId);
              const isSelected = activeEntry?.id === entry.id;
              const isCompare = compareEntry?.id === entry.id;
              const critCount = entry.output.findings.filter((f) => f.severity === 'critical').length;
              const warnCount = entry.output.findings.filter((f) => f.severity === 'warning').length;
              return (
                <div
                  key={entry.id}
                  onClick={() => setSelectedId(entry.id)}
                  className={`cursor-pointer rounded-xl border p-2.5 transition ${
                    isSelected
                      ? 'border-amber-400/70 bg-amber-500/12'
                      : 'border-slate-800 bg-slate-950/70 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={def.mascotImage}
                        alt={def.shortTitle}
                        className="h-6 w-6 rounded-md object-contain bg-slate-900 p-0.5"
                      />
                      <span className="truncate font-display text-xs font-bold text-white">
                        {def.shortTitle}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                        entry.output.mode === 'gemini-live'
                          ? 'bg-amber-400/20 text-amber-200'
                          : 'bg-cyan-500/15 text-cyan-200'
                      }`}
                    >
                      {entry.output.mode === 'gemini-live' ? 'LIVE' : 'LOCAL'}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-1 text-[11px] text-slate-300">{entry.prompt}</p>
                  <div className="mt-1.5 flex items-center justify-between font-mono text-[9.5px] text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-2.5 w-2.5" />
                      {new Date(entry.createdAt).toLocaleTimeString('fr-FR')} · {entry.output.durationMs} ms
                    </span>
                    <div className="flex items-center gap-1">
                      {critCount > 0 && (
                        <span className="rounded bg-rose-500/20 px-1 text-rose-300">{critCount} crit</span>
                      )}
                      {warnCount > 0 && (
                        <span className="rounded bg-amber-500/20 px-1 text-amber-300">{warnCount} warn</span>
                      )}
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setCompareId(isCompare ? null : entry.id);
                        }}
                        className={`rounded px-1.5 py-0.5 ${
                          isCompare
                            ? 'bg-cyan-400 text-slate-950 font-bold'
                            : 'bg-slate-800 text-slate-300 hover:text-white'
                        }`}
                      >
                        diff
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Détail (+ comparateur côte à côte si activé) */}
          <div className="space-y-3 lg:col-span-7">
            <div className={`grid gap-3 ${compareEntry && activeEntry && compareEntry.id !== activeEntry.id ? 'md:grid-cols-2' : ''}`}>
              {[activeEntry, compareEntry && activeEntry && compareEntry.id !== activeEntry.id ? compareEntry : null]
                .filter((x): x is SparkTaskHistoryEntry => x !== null)
                .map((item, idx) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/85 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                          <span className="font-bold text-amber-300">
                            {idx === 1 ? 'COMPARE · ' : ''}
                            {item.id}
                          </span>
                          <span className="inline-flex items-center gap-0.5 text-emerald-300">
                            {item.zodValid ? (
                              <ShieldCheck className="h-3 w-3" />
                            ) : (
                              <ShieldAlert className="h-3 w-3 text-rose-400" />
                            )}
                            Zod {item.zodValid ? 'OK' : 'WARN'}
                          </span>
                          <span className="text-slate-400">
                            conf. {Math.round(item.output.confidence * 100)}%
                          </span>
                        </div>
                        <div className="mt-0.5 font-display text-sm font-bold text-white">
                          {item.output.agentName}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        {onRerunEntry && (
                          <button
                            type="button"
                            onClick={() => onRerunEntry(item)}
                            title="Relancer cet agent avec ce prompt"
                            className="rounded-lg border border-amber-400/40 bg-amber-500/15 p-1.5 text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                          >
                            <Play className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(JSON.stringify(item.output, null, 2));
                            onNotify('JSON de la tâche copié.');
                          }}
                          title="Copier sortie JSON"
                          className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:text-white cursor-pointer"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteEntry(item.id)}
                          title="Supprimer cette entrée"
                          className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-1.5 font-mono text-[10.5px] text-slate-300">
                      &gt; {item.prompt}
                    </div>

                    <p className="text-xs leading-relaxed text-slate-200">{item.output.summary}</p>

                    <div className="max-h-[180px] space-y-1.5 overflow-y-auto pr-1">
                      {item.output.findings.map((f, fi) => (
                        <div
                          key={fi}
                          className="flex items-start gap-2 rounded-lg border border-slate-800/90 bg-slate-900/50 px-2.5 py-1.5 text-[11px]"
                        >
                          {f.severity === 'ok' ? (
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          ) : f.severity === 'critical' ? (
                            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                          ) : (
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-white">{f.title}</div>
                            <div className="text-slate-400">{f.detail}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
