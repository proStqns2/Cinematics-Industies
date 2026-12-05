import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Database,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  XCircle,
} from 'lucide-react';
import type { GeminiConfig, MechaProject } from '../types/mecha';
import type { LiveAndWorkersController } from '../hooks/useLiveAndWorkers';
import {
  clearSparkPipelineCache,
  getSparkPipelineCacheStats,
  runAgentPipeline,
  type AgentPipelineRunResult,
  type PipelineStageEvent,
} from './agentExecutionPipeline';
import {
  analyzeKinematicRankOffloaded,
  runMonteCarloFourBarOffloaded,
  subscribeSimulationWorker,
  type SimulationWorkerTelemetry,
} from '../services/simulationWorkerClient';
import type { MonteCarloFourBarReport } from '../workers/simulation.worker';
import { SiBadge, SiButton, SiCard } from '../extensions/design-system/SiPrimitives';

interface WorkerAndPipelineCockpitProps {
  project: MechaProject;
  geminiConfig: GeminiConfig;
  liveWorkersController?: LiveAndWorkersController;
  onInspectAgent?: (id: AgentPipelineRunResult['selectedAgentId']) => void;
}

const STAGE_LABELS: Record<PipelineStageEvent['stage'], string> = {
  classify: '1. Classification',
  select: '2. Sélection Agent',
  validate_input: '3. Validation In (Zod)',
  cache: '4. Cache LRU',
  execute: '5. Exécution IA',
  validate_output: '6. Validation Out (Zod)',
  present: '7. Présentation',
  log: '8. Journalisation',
};

/**
 * Cockpit V5 intégré dans SI-SPARK Home :
 *  - Pipeline d'exécution structuré 8 étapes (auto-routage 12 agents, AbortController, LRU cache)
 *  - Moniteur des 4 Web Workers Comlink + banc Monte-Carlo / Rang Gauss-Jordan offloaded
 */
export const WorkerAndPipelineCockpit: React.FC<WorkerAndPipelineCockpitProps> = ({
  project,
  geminiConfig,
  liveWorkersController,
  onInspectAgent,
}) => {
  const [query, setQuery] = useState(
    'Vérifie les collisions possibles et explique pas à pas le calcul de γ et h.'
  );
  const [useCache, setUseCache] = useState(true);
  const [preferLive, setPreferLive] = useState(false);
  const [running, setRunning] = useState(false);
  const [stages, setStages] = useState<PipelineStageEvent[]>([]);
  const [result, setResult] = useState<AgentPipelineRunResult | null>(null);
  const [cacheCount, setCacheCount] = useState(() => getSparkPipelineCacheStats().size);
  const abortRef = useRef<AbortController | null>(null);

  const [simTelemetry, setSimTelemetry] = useState<SimulationWorkerTelemetry | null>(null);
  const [mcTrials, setMcTrials] = useState(500);
  const [mcTolMm, setMcTolMm] = useState(0.25);
  const [mcBusy, setMcBusy] = useState(false);
  const [mcReport, setMcReport] = useState<MonteCarloFourBarReport | null>(null);
  const [rankSummary, setRankSummary] = useState<string | null>(null);

  useEffect(() => {
    return subscribeSimulationWorker((st) => setSimTelemetry(st));
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleRunPipeline = async () => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setRunning(true);
    setStages([]);
    setResult(null);

    try {
      const res = await runAgentPipeline({
        input: {
          userInput: query,
          preferLiveGemini: preferLive,
          useCache,
          timeoutMs: 20_000,
          maxRetries: 1,
        },
        project,
        geminiConfig,
        signal: ac.signal,
        onStage: (ev) => {
          setStages((prev) => {
            const idx = prev.findIndex((p) => p.stage === ev.stage);
            if (idx >= 0) {
              const copy = [...prev];
              copy[idx] = ev;
              return copy;
            }
            return [...prev, ev];
          });
        },
      });
      setResult(res);
      setCacheCount(getSparkPipelineCacheStats().size);
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const handleRunMonteCarlo = async () => {
    setMcBusy(true);
    try {
      const rep = await runMonteCarloFourBarOffloaded({
        l0: 120,
        l1: 42,
        l2: 110,
        l3: 90,
        toleranceMm: mcTolMm,
        trials: mcTrials,
        omega2RadS: 10,
      });
      setMcReport(rep);
    } finally {
      setMcBusy(false);
    }
  };

  const handleRunRank = async () => {
    setMcBusy(true);
    try {
      const r = await analyzeKinematicRankOffloaded(project);
      setRankSummary(
        `Matrice ${r.rows}×${r.cols} · rang r_c = ${r.rankSpatial} · h(rang) = ${r.hyperstatismFromRank} (${r.executedInWorker ? 'Worker' : 'Fallback'} · ${r.durationMs} ms)`
      );
    } finally {
      setMcBusy(false);
    }
  };

  const ws = liveWorkersController?.workerStates;
  const workerRows = [
    {
      name: 'kinematics.worker.ts',
      role: 'Schéma ISO / Newton / Torseurs',
      native: ws?.kinematics.usingNativeWorker ?? false,
      jobs: ws?.kinematics.jobsCompleted ?? 0,
      ms: ws?.kinematics.lastDurationMs ?? null,
    },
    {
      name: 'media.worker.ts',
      role: 'Ingestion PDF / Image / Vidéo',
      native: ws?.media.usingNativeWorker ?? false,
      jobs: ws?.media.jobsCompleted ?? 0,
      ms: ws?.media.lastDurationMs ?? null,
    },
    {
      name: 'sysml-audit.worker.ts',
      role: 'Audit SysML REQ/BDD/IBD',
      native: ws?.sysmlAudit.usingNativeWorker ?? false,
      jobs: ws?.sysmlAudit.jobsCompleted ?? 0,
      ms: ws?.sysmlAudit.lastDurationMs ?? null,
    },
    {
      name: 'simulation.worker.ts',
      role: 'Monte-Carlo & Rang Gauss-Jordan',
      native: simTelemetry?.usingNativeWorker ?? false,
      jobs: simTelemetry?.jobsCompleted ?? 0,
      ms: simTelemetry?.lastDurationMs ?? null,
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* 1. Pipeline 8 étapes auto-routé */}
      <SiCard
        className="xl:col-span-7 bg-[#14171f]/90"
        accentTop
        title="Pipeline d’exécution SI-SPARK (8 étapes · Auto-routage 12 Agents)"
        subtitle="Classification → Sélection → Zod In → Cache LRU → Retry/Timeout/Abort → Zod Out → Log"
        action={
          <div className="flex items-center gap-1.5">
            <SiBadge tone="cyan" title="Entrées en cache LRU">
              <Database className="h-2.5 w-2.5" />
              Cache {cacheCount}
            </SiBadge>
            {cacheCount > 0 && (
              <SiButton
                size="xs"
                variant="ghost"
                icon={<RotateCcw className="h-3 w-3" />}
                onClick={() => {
                  clearSparkPipelineCache();
                  setCacheCount(0);
                }}
              >
                Vider
              </SiButton>
            )}
          </div>
        }
      >
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !running) void handleRunPipeline();
              }}
              placeholder="Décrivez votre tâche d’ingénierie (ex: collisions, hyperstatisme, TIPE, REQ, quiz CPGE)…"
              className="min-w-0 flex-1 rounded-xl border border-[#a3afbf]/25 bg-[#101318] px-3 py-2 text-xs text-[#F0F3F7] placeholder:text-[#707d90] focus:border-[#F08A32] focus:outline-none"
            />
            {running ? (
              <SiButton
                variant="danger"
                size="sm"
                icon={<Square className="h-3 w-3" />}
                onClick={() => abortRef.current?.abort()}
              >
                Annuler
              </SiButton>
            ) : (
              <SiButton
                variant="spark"
                size="sm"
                icon={<Sparkles className="h-3.5 w-3.5" />}
                onClick={() => void handleRunPipeline()}
              >
                Exécuter Pipeline
              </SiButton>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 font-mono text-[10.5px] text-[#A3AFBF]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={useCache}
                onChange={(e) => setUseCache(e.target.checked)}
                className="accent-[#36C5DF]"
              />
              Cache LRU (TTL 120s)
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={preferLive}
                disabled={!geminiConfig.apiKey.trim()}
                onChange={(e) => setPreferLive(e.target.checked)}
                className="accent-[#F08A32]"
              />
              Gemini Live{' '}
              {geminiConfig.apiKey.trim()
                ? '(clé détectée)'
                : '(mode analytique local — aucune clé)'}
            </label>
          </div>

          {/* 8 pastilles de progression */}
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {(Object.keys(STAGE_LABELS) as PipelineStageEvent['stage'][]).map((key) => {
              const ev = stages.find((s) => s.stage === key);
              const toneClass =
                ev?.status === 'done'
                  ? 'border-[#42C98B]/45 bg-[#42C98B]/10 text-[#8ce8bd]'
                  : ev?.status === 'error'
                    ? 'border-[#EF6464]/45 bg-[#EF6464]/10 text-[#f7a8a8]'
                    : ev?.status === 'running'
                      ? 'border-[#F08A32]/60 bg-[#F08A32]/15 text-[#f8c18b]'
                      : 'border-[#a3afbf]/14 bg-[#101318] text-[#707d90]';
              return (
                <div
                  key={key}
                  title={ev?.message || STAGE_LABELS[key]}
                  className={`flex items-center justify-between rounded-lg border px-2 py-1 font-mono text-[9.5px] ${toneClass}`}
                >
                  <span className="truncate">{STAGE_LABELS[key]}</span>
                  {ev?.status === 'done' ? (
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                  ) : ev?.status === 'error' ? (
                    <XCircle className="h-3 w-3 shrink-0" />
                  ) : null}
                </div>
              );
            })}
          </div>

          {result && (
            <div className="rounded-xl border border-[#a3afbf]/20 bg-[#101318] p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <SiBadge tone={result.ok ? 'success' : 'error'}>
                    {result.ok ? 'ZOD VALIDE' : result.cancelled ? 'ANNULÉ' : 'ERREUR'}
                  </SiBadge>
                  <SiBadge tone="orange">Agent : {result.selectedAgentId}</SiBadge>
                  <SiBadge tone="neutral">
                    {result.fromCache ? 'CACHE HIT' : `${result.totalDurationMs} ms`}
                  </SiBadge>
                  {result.output && (
                    <SiBadge tone="cyan">{result.output.mode}</SiBadge>
                  )}
                </div>
                {onInspectAgent && (
                  <button
                    type="button"
                    onClick={() => onInspectAgent(result.selectedAgentId)}
                    className="font-mono text-[10px] text-[#36C5DF] hover:underline cursor-pointer"
                  >
                    Inspecter prompt →
                  </button>
                )}
              </div>
              <p className="mt-2 leading-relaxed text-[#F0F3F7]">
                {result.output?.summary ?? result.error}
              </p>
              {result.classification.matchedKeywords.length > 0 && (
                <div className="mt-1.5 font-mono text-[10px] text-[#707d90]">
                  Mots-clés classifieur : {result.classification.matchedKeywords.join(', ')} (confiance{' '}
                  {Math.round(result.classification.confidence * 100)} %)
                </div>
              )}
            </div>
          )}
        </div>
      </SiCard>

      {/* 2. Moniteur des 4 Web Workers Comlink + Monte-Carlo */}
      <SiCard
        className="xl:col-span-5 bg-[#14171f]/90"
        title="4 Web Workers Comlink & Banc Simulation"
        subtitle="Calculs déportés hors thread principal avec fallback transparent"
        action={
          <SiBadge tone="cyan" dot>
            <Cpu className="h-2.5 w-2.5" />4 threads
          </SiBadge>
        }
      >
        <div className="space-y-2.5">
          <div className="divide-y divide-[#a3afbf]/12 overflow-hidden rounded-xl border border-[#a3afbf]/16 bg-[#101318]">
            {workerRows.map((w) => (
              <div key={w.name} className="flex items-center justify-between gap-2 px-3 py-1.5 text-[11px]">
                <div className="min-w-0">
                  <div className="truncate font-mono text-[10.5px] font-semibold text-[#F0F3F7]">
                    {w.name}
                  </div>
                  <div className="truncate text-[10px] text-[#707d90]">{w.role}</div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 font-mono text-[9.5px]">
                  <SiBadge tone={w.native ? 'success' : 'neutral'}>
                    {w.native ? 'Worker' : 'Prêt/FB'}
                  </SiBadge>
                  <span className="text-[#A3AFBF]">{w.jobs} jobs</span>
                  {w.ms !== null && <span className="text-[#36C5DF]">{w.ms}ms</span>}
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[#a3afbf]/16 bg-[#101318] p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#A3AFBF]">
              <span className="inline-flex items-center gap-1 font-semibold text-[#F0F3F7]">
                <Activity className="h-3 w-3 text-[#36C5DF]" />
                Dispersion 4R Monte-Carlo (±IT)
              </span>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1">
                  N=
                  <select
                    value={mcTrials}
                    onChange={(e) => setMcTrials(Number(e.target.value))}
                    className="rounded border border-[#a3afbf]/25 bg-[#181D25] px-1 py-0.5 text-[#F0F3F7]"
                  >
                    <option value={200}>200</option>
                    <option value={500}>500</option>
                    <option value={1500}>1500</option>
                  </select>
                </label>
                <label className="inline-flex items-center gap-1">
                  ±
                  <input
                    type="number"
                    step={0.05}
                    min={0.05}
                    max={5}
                    value={mcTolMm}
                    onChange={(e) => setMcTolMm(Math.max(0.01, Number(e.target.value) || 0.1))}
                    className="w-12 rounded border border-[#a3afbf]/25 bg-[#181D25] px-1 py-0.5 text-[#F0F3F7]"
                  />
                  mm
                </label>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              <SiButton
                size="xs"
                variant="primary"
                loading={mcBusy}
                icon={<Play className="h-3 w-3" />}
                onClick={() => void handleRunMonteCarlo()}
              >
                Lancer Monte-Carlo
              </SiButton>
              <SiButton
                size="xs"
                variant="secondary"
                loading={mcBusy}
                icon={<ShieldCheck className="h-3 w-3" />}
                onClick={() => void handleRunRank()}
              >
                Rang Gauss-Jordan ({project.joints.length}L)
              </SiButton>
            </div>

            {mcReport && (
              <div className="mt-2 grid grid-cols-3 gap-1.5 font-mono text-[9.5px]">
                <div className="rounded-lg border border-[#42C98B]/30 bg-[#42C98B]/8 p-1.5">
                  <div className="text-[#A3AFBF]">Grashof OK</div>
                  <div className="font-bold text-[#42C98B]">{mcReport.grashofPassRatePct}%</div>
                </div>
                <div className="rounded-lg border border-[#36C5DF]/30 bg-[#36C5DF]/8 p-1.5">
                  <div className="text-[#A3AFBF]">μ_min (P05)</div>
                  <div className="font-bold text-[#36C5DF]">{mcReport.minTransmissionP05Deg}°</div>
                </div>
                <div className="rounded-lg border border-[#a3afbf]/20 bg-[#181D25] p-1.5">
                  <div className="text-[#A3AFBF]">
                    {mcReport.executedInWorker ? 'Worker' : 'Local'}
                  </div>
                  <div className="font-bold text-[#F0F3F7]">{mcReport.durationMs} ms</div>
                </div>
              </div>
            )}

            {rankSummary && (
              <div className="mt-1.5 rounded-lg border border-[#36C5DF]/25 bg-[#36C5DF]/8 px-2 py-1 font-mono text-[9.5px] text-[#8fe4f3]">
                {rankSummary}
              </div>
            )}
          </div>
        </div>
      </SiCard>
    </div>
  );
};
