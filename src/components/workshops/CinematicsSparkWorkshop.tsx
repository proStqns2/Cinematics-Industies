import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  KeyRound,
  Play,
  Pause,
  Loader2,
  ArrowRight,
  GitFork,
  CloudUpload,
  Download,
  History,
  CheckCircle2,
  AlertTriangle,
  Box,
  Compass,
  Trash2,
  Wand2,
  ShieldCheck,
  Zap,
  Radio,
  Cpu,
  LayoutDashboard,
  Code2,
  Power,
  Terminal,
} from 'lucide-react';
import type { GeminiConfig, MechaProject } from '../../types/mecha';
import type { TelemetryEmitter } from '../../engine/geminiOrchestrator';
import {
  SPARK_CURATED_PROMPTS,
  generateSparkMechanism,
  type SparkGenerationOptions,
  type SparkHistoryItem,
} from '../../engine/sparkGenerator';
import { DEMO_GENEVA_DRIVE, cloneProject } from '../../data/demoSystems';
import {
  JOINT_CATALOG,
  buildKinematicTorsorLatex,
  computeMechanicalAnalysis,
} from '../../utils/mechanicalCalc';
import { MiniKinematicPreview } from '../kinematics/MiniKinematicPreview';
import { MathFormula } from '../../utils/mathLatex';
import { exportSvgFromElement, slugify } from '../../engine/exportEngine';
import { PySparkStudio } from '../spark/PySparkStudio';
import {
  DoomSparkBackdrop,
  readStoredDoomBgEnabled,
  readStoredDoomBgStyle,
  type DoomBackdropPreset,
} from '../spark/DoomSparkBackdrop';
import { LiveMultiWorkersDeck } from '../spark/LiveMultiWorkersDeck';
import { TechPlaygroundArena } from '../spark/TechPlaygroundArena';
import { SiSparkHomePanel } from '../../spark/SiSparkHomePanel';
import { AgentCodeInspector } from '../../spark/AgentCodeInspector';
import { SparkStructuredConsole } from '../../spark/SparkStructuredConsole';
import {
  appendSparkTaskEntry,
  clearSparkTaskHistory,
  loadSparkTaskHistory,
  saveSparkTaskHistory,
  SparkTaskHistoryPanel,
  type SparkTaskHistoryEntry,
} from '../../spark/SparkTaskHistoryPanel';
import { computeWorkerClusterMetrics } from '../../live/liveBridge';
import type { SiSparkAgentId } from '../../extensions/schemas/siStudioSchemas';
import { AGENT_MASCOT_SQUAD } from '../../types/liveWorkers';
import type { LiveAndWorkersController } from '../../hooks/useLiveAndWorkers';

export type SparkStudioMode = 'home' | 'console' | 'agents' | 'pyspark' | 'ai' | 'live' | 'arcade';

const SPARK_HISTORY_KEY = 'cinematics_spark_history_v1';

interface CinematicsSparkWorkshopProps {
  activeProject?: MechaProject;
  initialMode?: SparkStudioMode;
  requestedModeToken?: number;
  liveWorkersController?: LiveAndWorkersController;
  isSparkTheme?: boolean;
  onToggleTheme?: () => void;
  geminiConfig: GeminiConfig;
  isAuthenticated: boolean;
  onOpenApiModal: () => void;
  onOpenAuthModal: () => void;
  onOpenInEditor: (project: MechaProject, target: 'kinematics' | 'joints', openBuilder?: boolean) => void;
  onSaveToCloud: (project: MechaProject, isSpark: boolean) => Promise<void>;
  onLog: TelemetryEmitter;
  onNotify: (msg: string) => void;
}

export const CinematicsSparkWorkshop: React.FC<CinematicsSparkWorkshopProps> = ({
  activeProject,
  initialMode = 'home',
  requestedModeToken,
  liveWorkersController,
  isSparkTheme = false,
  onToggleTheme,
  geminiConfig,
  isAuthenticated,
  onOpenApiModal,
  onOpenAuthModal,
  onOpenInEditor,
  onSaveToCloud,
  onLog,
  onNotify,
}) => {
  const [studioMode, setStudioMode] = useState<SparkStudioMode>(initialMode);
  const [inspectedAgentId, setInspectedAgentId] = useState<SiSparkAgentId>('orchestre');
  const [doomBgEnabled, setDoomBgEnabled] = useState<boolean>(() => readStoredDoomBgEnabled());
  const [doomBgPreset, setDoomBgPreset] = useState<DoomBackdropPreset>(() => readStoredDoomBgStyle());
  const [taskHistory, setTaskHistory] = useState<SparkTaskHistoryEntry[]>(() =>
    loadSparkTaskHistory()
  );

  useEffect(() => {
    if (requestedModeToken !== undefined && requestedModeToken > 0) {
      setStudioMode(initialMode);
    }
  }, [initialMode, requestedModeToken]);
  const [prompt, setPrompt] = useState('');
  const [options, setOptions] = useState<SparkGenerationOptions>({
    level: 'cpge',
    preferIsostatic: true,
  });
  const [busy, setBusy] = useState(false);
  const [savingCloud, setSavingCloud] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [history, setHistory] = useState<SparkHistoryItem[]>(() => {
    try {
      if (typeof window !== 'undefined') {
        const raw = window.localStorage.getItem(SPARK_HISTORY_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as SparkHistoryItem[];
          if (Array.isArray(parsed)) return parsed;
        }
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [result, setResult] = useState<MechaProject>(() =>
    history[0]?.project ? cloneProject(history[0].project) : cloneProject(DEMO_GENEVA_DRIVE)
  );
  const [resultMeta, setResultMeta] = useState<{ mode: 'gemini' | 'local' | 'showcase'; model: string }>(() =>
    history[0]
      ? { mode: history[0].mode, model: history[0].modelUsed }
      : { mode: 'showcase', model: 'Exemple vedette · Croix de Malte' }
  );

  // Live preview controls
  const [playing, setPlaying] = useState(true);
  const [view, setView] = useState<'xy' | 'iso'>('xy');
  const [manualVal, setManualVal] = useState<number>(result.kinematics.inputParam.defaultValue);
  const [selectedJointId, setSelectedJointId] = useState<string | null>(result.joints[0]?.id ?? null);
  const [showHistory, setShowHistory] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    setManualVal(result.kinematics.inputParam.defaultValue);
    setSelectedJointId(result.joints[0]?.id ?? null);
  }, [result.id]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SPARK_HISTORY_KEY, JSON.stringify(history.slice(0, 14)));
    } catch {
      // ignore quota
    }
  }, [history]);

  const analysis = useMemo(() => computeMechanicalAnalysis(result), [result]);
  const hasKey = geminiConfig.apiKey.trim().length > 0;

  const handleGenerate = async (overridePrompt?: string) => {
    const q = (overridePrompt ?? prompt).trim();
    if (!q || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await generateSparkMechanism(q, geminiConfig, options, onLog);
      setResult(res.project);
      setResultMeta({ mode: res.mode, model: res.modelUsed });
      setPlaying(true);
      const item: SparkHistoryItem = {
        id: res.project.id,
        prompt: q,
        createdAt: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        mode: res.mode,
        modelUsed: res.modelUsed,
        project: res.project,
      };
      setHistory((prev) => [item, ...prev.slice(0, 13)]);
      onNotify(
        res.mode === 'gemini'
          ? `Spark IA : « ${res.project.name} » généré avec schéma ISO & graphe des liaisons !`
          : `Spark Instantané : « ${res.project.name} » synthétisé (ajoutez une clé Gemini pour IA illimitée).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la génération Spark.';
      setError(msg);
      onLog('CINÉMATIQUE', 'error', `Spark échec : ${msg}`);
    } finally {
      setBusy(false);
    }
  };

  const handleCloudSave = async () => {
    if (!isAuthenticated) {
      onOpenAuthModal();
      return;
    }
    setSavingCloud(true);
    try {
      await onSaveToCloud(result, true);
    } finally {
      setSavingCloud(false);
    }
  };

  // Compute circular node positions for the embedded interactive Joint Graph ("Schéma des liaisons")
  const graphLayout = useMemo(() => {
    const W = 480;
    const H = 290;
    const cx = W / 2;
    const cy = H / 2;
    const rx = Math.min(170, 95 + result.solids.length * 14);
    const ry = Math.min(98, 65 + result.solids.length * 7);
    const map = new Map<string, { x: number; y: number }>();
    const n = Math.max(1, result.solids.length);
    result.solids.forEach((s, idx) => {
      const ang = -Math.PI / 2 + (idx / n) * Math.PI * 2;
      map.set(s.id, { x: cx + rx * Math.cos(ang), y: cy + ry * Math.sin(ang) });
    });
    return { W, H, map };
  }, [result.solids]);

  const selectedJoint =
    (selectedJointId ? result.joints.find((j) => j.id === selectedJointId) : null) ??
    result.joints[0] ??
    null;

  const workerLoad = liveWorkersController
    ? computeWorkerClusterMetrics(liveWorkersController.workerStates).loadRatio
    : 0;

  const currentSparkProject = activeProject ?? result;

  return (
    <DoomSparkBackdrop
      defaultMode="balanced"
      workerLoad={workerLoad}
      enabled={doomBgEnabled}
      onEnabledChange={setDoomBgEnabled}
      preset={doomBgPreset}
      onPresetChange={setDoomBgPreset}
    >
    <div className="min-h-full px-4 py-6 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-[1520px] space-y-6 pb-14">
        {/* ==================================================================
         * UNIFIED ARTISTIC SI-SPARK HEADER (DOOM ON/OFF + 10 AI Agents + PySpark)
         * ================================================================ */}
        <div className="relative overflow-hidden rounded-3xl border border-amber-400/35 bg-gradient-to-r from-[#0e090a]/90 via-[#08151b]/88 to-[#060b14]/90 p-4 sm:p-5 shadow-[0_0_56px_-14px_rgba(255,107,43,0.38)] backdrop-blur-xl">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2.5px] bg-gradient-to-r from-orange-500 via-amber-400 to-[#00F5D4]" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3.5">
              <img
                src="/spark-logo.png"
                alt="SI-SPARK Studio"
                className="spark-logo-img h-9 w-auto object-contain sm:h-11"
              />
              <div className="hidden h-8 w-px bg-amber-400/30 sm:block" />
              <div>
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-amber-300">
                  <span className="font-black text-white">SI-SPARK</span>
                  <span className="text-slate-600">•</span>
                  <span className="text-emerald-300">10 Agents IA &amp; PySpark 3.5+</span>
                  <span className="text-slate-600">•</span>
                  <span className="text-[#00F5D4]">Développement de RYAD YAZIDI</span>
                </div>
                <p className="mt-0.5 text-xs text-slate-200/90">
                  Home SI-SPARK, console structurée Zod, historique persistant, 10 agents IA, PySpark, 3 Workers Comlink &amp; Yjs Live.
                </p>
              </div>
            </div>

            {/* Bouton persistant Fond DOOM : ON / OFF directement dans l'en-tête SI-SPARK */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = !doomBgEnabled;
                  setDoomBgEnabled(next);
                  try {
                    window.localStorage.setItem('si_spark_doom_bg_enabled_v1', next ? '1' : '0');
                  } catch {
                    // ignore
                  }
                  onNotify(`Fond DOOM ${next ? 'activé' : 'désactivé'} (préférence mémorisée).`);
                }}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 py-1.5 font-mono text-[10.5px] font-bold transition cursor-pointer ${
                  doomBgEnabled
                    ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                    : 'border-slate-700 bg-slate-900/85 text-slate-300 hover:border-amber-400/40 hover:text-white'
                }`}
              >
                <Power className="h-3.5 w-3.5" />
                Fond DOOM : {doomBgEnabled ? 'ON' : 'OFF'}
              </button>
              {doomBgEnabled && (
                <select
                  value={doomBgPreset}
                  onChange={(e) => {
                    const next = e.target.value as DoomBackdropPreset;
                    setDoomBgPreset(next);
                    try {
                      window.localStorage.setItem('si_spark_doom_bg_style_v1', next);
                    } catch {
                      // ignore
                    }
                  }}
                  aria-label="Style du fond DOOM"
                  className="rounded-xl border border-amber-400/35 bg-slate-950/90 px-2 py-1.5 font-mono text-[10px] font-semibold text-amber-200 focus:border-amber-400 focus:outline-none cursor-pointer"
                >
                  <option value="cathedral">Cathédrale DOOM</option>
                  <option value="sanctum">Sanctum Émeraude</option>
                  <option value="inferno">Inferno Braise</option>
                </select>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-2xl border border-amber-400/30 bg-slate-950/85 p-1">
              <button
                type="button"
                onClick={() => setStudioMode('home')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  studioMode === 'home'
                    ? 'bg-gradient-to-r from-orange-500 to-amber-400 text-slate-950 shadow-[0_0_20px_-4px_rgba(255,107,43,0.75)]'
                    : 'text-amber-200 hover:text-white'
                }`}
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                Accueil SPARK
              </button>
              <button
                type="button"
                onClick={() => setStudioMode('console')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  studioMode === 'console'
                    ? 'bg-gradient-to-r from-orange-400 via-amber-300 to-emerald-300 text-slate-950 shadow-[0_0_20px_-4px_rgba(245,158,11,0.65)]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Terminal className="h-3.5 w-3.5" />
                Console &amp; Historique ({taskHistory.length})
              </button>
              <button
                type="button"
                onClick={() => setStudioMode('agents')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  studioMode === 'agents'
                    ? 'bg-gradient-to-r from-amber-400 to-[#00F5D4] text-slate-950 shadow-[0_0_20px_-4px_rgba(251,191,36,0.65)]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                Agents IA (10)
              </button>
              <button
                type="button"
                onClick={() => setStudioMode('pyspark')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  studioMode === 'pyspark'
                    ? 'bg-gradient-to-r from-[#00F5D4] to-sky-400 text-slate-950 shadow-[0_0_20px_-4px_rgba(0,245,212,0.7)]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                PySpark
              </button>
              <button
                type="button"
                onClick={() => setStudioMode('ai')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  studioMode === 'ai'
                    ? 'bg-gradient-to-r from-amber-400 via-orange-400 to-rose-400 text-slate-950 shadow-[0_0_20px_-4px_rgba(251,191,36,0.6)]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Méca-IA
              </button>
              {liveWorkersController && (
                <>
                  <button
                    type="button"
                    onClick={() => setStudioMode('live')}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                      studioMode === 'live'
                        ? 'bg-gradient-to-r from-emerald-400 to-[#00F5D4] text-slate-950 shadow-[0_0_20px_-4px_rgba(52,245,132,0.7)]'
                        : 'text-emerald-200/90 hover:text-white'
                    }`}
                  >
                    <Radio
                      className={`h-3.5 w-3.5 ${
                        liveWorkersController.liveState.enabled ? 'animate-pulse' : ''
                      }`}
                    />
                    Live &amp; Workers
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudioMode('arcade')}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                      studioMode === 'arcade'
                        ? 'bg-gradient-to-r from-violet-400 via-fuchsia-400 to-amber-300 text-slate-950 shadow-[0_0_20px_-4px_rgba(167,139,250,0.65)]'
                        : 'text-violet-200/90 hover:text-white'
                    }`}
                  >
                    <Cpu className="h-3.5 w-3.5" />
                    Labo Tech
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Cute 8 Pixel-Art AI Agent Mascots Live Mini-Strip */}
          {liveWorkersController && (
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-400/20 pt-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {AGENT_MASCOT_SQUAD.map((agent) => {
                  const busyW =
                    Boolean(agent.workerId) &&
                    liveWorkersController.workerStates[agent.workerId!].status === 'running';
                  return (
                    <button
                      key={agent.id}
                      type="button"
                      onClick={() => setStudioMode('live')}
                      title={`${agent.name} — ${agent.role} (${agent.techStack.join(', ')})`}
                      className="group inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#06121d]/85 px-1.5 py-1 text-[10px] text-slate-200 transition hover:-translate-y-0.5 hover:border-emerald-400/70 hover:text-white"
                    >
                      <img
                        src={agent.image}
                        alt={agent.name}
                        className={`h-6 w-6 rounded-md object-cover ${
                          busyW ? 'agent-working-bounce' : 'group-hover:scale-110 transition'
                        }`}
                      />
                      <span className="hidden font-medium xl:inline">{agent.name}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  setStudioMode('live');
                  void liveWorkersController.runFullWorkerRaid();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1 font-mono text-[10px] font-bold text-emerald-200 transition hover:bg-emerald-500/25"
              >
                <Play className="h-3 w-3" />
                Raid 3 Workers
                {liveWorkersController.liveState.enabled && (
                  <span className="ml-1 rounded-full bg-emerald-400 px-1.5 py-0.2 text-[8px] text-slate-950">
                    LIVE · {liveWorkersController.liveState.peers.length}
                  </span>
                )}
              </button>
            </div>
          )}
        </div>

        {studioMode === 'home' ? (
          <div className="space-y-6">
            <SiSparkHomePanel
              project={currentSparkProject}
              geminiConfig={geminiConfig}
              controller={liveWorkersController}
              isSparkTheme={isSparkTheme}
              onToggleTheme={onToggleTheme}
              onNavigateTab={(t) => setStudioMode(t)}
              onInspectAgent={(aid) => {
                setInspectedAgentId(aid);
                setStudioMode('agents');
              }}
              onNotify={onNotify}
            />
            <SparkStructuredConsole
              project={currentSparkProject}
              geminiConfig={geminiConfig}
              onRecordResult={(rec) => {
                setTaskHistory((prev) =>
                  appendSparkTaskEntry(prev, {
                    projectId: currentSparkProject.id,
                    projectName: currentSparkProject.name,
                    agentId: rec.agentId,
                    prompt: rec.prompt,
                    zodValid: rec.zodValid,
                    output: rec.output,
                    pipelineLabel: rec.pipelineLabel,
                  })
                );
                liveWorkersController?.pushLiveLog(
                  'gemini',
                  `[Console SPARK] ${rec.output.agentName} (${rec.output.mode}) · ${rec.output.durationMs} ms`,
                  rec.agentId
                );
              }}
              onInspectAgent={(aid) => {
                setInspectedAgentId(aid);
                setStudioMode('agents');
              }}
              onNotify={onNotify}
            />
          </div>
        ) : studioMode === 'console' ? (
          <div className="space-y-6">
            <SparkStructuredConsole
              project={currentSparkProject}
              geminiConfig={geminiConfig}
              onRecordResult={(rec) => {
                setTaskHistory((prev) =>
                  appendSparkTaskEntry(prev, {
                    projectId: currentSparkProject.id,
                    projectName: currentSparkProject.name,
                    agentId: rec.agentId,
                    prompt: rec.prompt,
                    zodValid: rec.zodValid,
                    output: rec.output,
                    pipelineLabel: rec.pipelineLabel,
                  })
                );
              }}
              onInspectAgent={(aid) => {
                setInspectedAgentId(aid);
                setStudioMode('agents');
              }}
              onNotify={onNotify}
            />
            <SparkTaskHistoryPanel
              entries={taskHistory}
              onClear={() => setTaskHistory(clearSparkTaskHistory())}
              onDeleteEntry={(id) =>
                setTaskHistory((prev) => {
                  const next = prev.filter((e) => e.id !== id);
                  saveSparkTaskHistory(next);
                  return next;
                })
              }
              onRerunEntry={(entry) => {
                setInspectedAgentId(entry.agentId);
                setStudioMode('agents');
                onNotify(`Ouverture de ${entry.output.agentName} dans l’inspecteur.`);
              }}
              onNotify={onNotify}
            />
          </div>
        ) : studioMode === 'agents' ? (
          <AgentCodeInspector
            project={currentSparkProject}
            geminiConfig={geminiConfig}
            initialAgentId={inspectedAgentId}
            onAgentExecuted={(out) => {
              setTaskHistory((prev) =>
                appendSparkTaskEntry(prev, {
                  projectId: currentSparkProject.id,
                  projectName: currentSparkProject.name,
                  agentId: out.agentId,
                  prompt: `[Inspecteur] ${out.agentName}`,
                  zodValid: true,
                  output: out,
                })
              );
              liveWorkersController?.pushLiveLog(
                'gemini',
                `[Inspecteur] ${out.agentName} (${out.mode}) terminé en ${out.durationMs} ms`,
                'orchestre'
              );
            }}
            onOpenApiModal={onOpenApiModal}
            onNotify={onNotify}
          />
        ) : studioMode === 'pyspark' ? (
          <PySparkStudio
            activeProject={activeProject ?? result}
            onNotify={onNotify}
          />
        ) : studioMode === 'live' && liveWorkersController ? (
          <LiveMultiWorkersDeck
            project={activeProject ?? result}
            controller={liveWorkersController}
            onNotify={onNotify}
          />
        ) : studioMode === 'arcade' && liveWorkersController ? (
          <TechPlaygroundArena
            project={activeProject ?? result}
            geminiConfig={geminiConfig}
            controller={liveWorkersController}
            onOpenApiModal={onOpenApiModal}
            onNotify={onNotify}
          />
        ) : (
        <>
        {/* ==================================================================
         * PREMIUM HERO COMPOSER (Spark Méca-IA)
         * ================================================================ */}
        <section className="spark-card-glow relative overflow-hidden rounded-3xl p-5 sm:p-8 shadow-2xl">
          {/* Subtle top gold/crimson/cyan light edge */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-amber-400 via-rose-500 to-[#00F5D4]" />

          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/50 bg-black/70 p-2 shadow-[0_0_28px_-4px_rgba(245,158,11,0.55)]">
                <img src="/brand-logo-gold.png" alt="Spark Logo" className="h-full w-full object-contain" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-200 ring-1 ring-amber-400/45">
                    <Sparkles className="h-3 w-3" />
                    PAGE PREMIUM
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    TEXT-TO-KINEMATICS · ISO 3952 + GRAPHE DES LIAISONS
                  </span>
                </div>
                <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Cinematics <span className="bg-gradient-to-r from-amber-300 via-rose-400 to-[#00F5D4] bg-clip-text text-transparent">Spark</span>
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenApiModal}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-mono text-[11px] font-semibold transition ${
                  hasKey
                    ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                    : 'border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                {hasKey ? `Clé Gemini active · ${geminiConfig.model}` : 'Connecter ma clé API Gemini'}
              </button>
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-200 hover:border-amber-400/45"
              >
                <History className="h-3.5 w-3.5 text-amber-300" />
                Historique ({history.length})
              </button>
            </div>
          </div>

          {/* Prompt Input Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleGenerate();
            }}
            className="mt-6 space-y-3"
          >
            <div className="relative rounded-2xl border border-slate-700/90 bg-[#050913]/90 p-2 focus-within:border-amber-400/70 focus-within:ring-1 focus-within:ring-amber-400/40">
              <textarea
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void handleGenerate();
                  }
                }}
                placeholder="Décrivez le système mécanique à concevoir… Ex. : « Pompe à piston haute pression isostatique », « Table d’indexation Croix de Malte 4 positions », « Robot SCARA 3 axes vertical », « Suspension quadrilatère Grashof »…"
                className="w-full resize-none bg-transparent px-3 py-2 text-sm text-white placeholder-slate-500 outline-none sm:text-[15px]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 px-2 pt-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[11px]">
                    {([
                      ['cpge', 'CPGE / SI'],
                      ['bureau_etudes', 'Bureau d’Études'],
                      ['spatial_3d', 'Spatial 3D'],
                    ] as const).map(([lvl, label]) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setOptions((o) => ({ ...o, level: lvl }))}
                        className={`rounded-md px-2.5 py-1 font-medium transition ${
                          options.level === lvl
                            ? 'bg-amber-500/25 text-amber-200'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300">
                    <input
                      type="checkbox"
                      checked={options.preferIsostatic}
                      onChange={(e) => setOptions((o) => ({ ...o, preferIsostatic: e.target.checked }))}
                      className="accent-[#00F5D4]"
                    />
                    Viser isostatisme (h = 0)
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={!prompt.trim() || busy}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-orange-400 to-[#00F5D4] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-slate-950 shadow-[0_0_28px_-4px_rgba(245,158,11,0.6)] transition hover:brightness-110 disabled:opacity-45 sm:text-sm"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Wand2 className="h-4 w-4" />
                  )}
                  {busy ? 'Synthèse en cours…' : 'Générer le système'}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-xs text-rose-200">
                ⚠ {error}
              </div>
            )}

            {/* Curated 1-click Inspiration Chips */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                Prompts rapides :
              </span>
              {SPARK_CURATED_PROMPTS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setPrompt(chip.prompt);
                    void handleGenerate(chip.prompt);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/75 px-2.5 py-1.5 text-[11px] text-slate-300 transition hover:border-amber-400/55 hover:bg-amber-500/10 hover:text-white disabled:opacity-50"
                >
                  <span className="font-medium">{chip.label}</span>
                  <span className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[9px] text-amber-300">
                    {chip.tag}
                  </span>
                </button>
              ))}
            </div>
          </form>

          {/* Expandable Generation History */}
          {showHistory && (
            <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-950/90 p-3">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-mono text-[10px] uppercase tracking-wider text-amber-300">
                  Historique récent Spark ({history.length})
                </span>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setHistory([])}
                    className="inline-flex items-center gap-1 text-[10px] text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" /> Vider
                  </button>
                )}
              </div>
              {history.length === 0 ? (
                <p className="py-3 text-center text-xs text-slate-500">
                  Aucune génération enregistrée pour l’instant. Lancez un prompt ci-dessus !
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {history.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => {
                        setResult(cloneProject(h.project));
                        setResultMeta({ mode: h.mode, model: h.modelUsed });
                        setShowHistory(false);
                      }}
                      className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5 text-left transition hover:border-amber-400/50"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                        <span className={h.mode === 'gemini' ? 'text-emerald-300' : 'text-amber-300'}>
                          {h.mode === 'gemini' ? 'GEMINI IA' : 'LOCAL'}
                        </span>
                        <span className="text-slate-500">{h.createdAt}</span>
                      </div>
                      <div className="mt-0.5 truncate text-xs font-bold text-white">{h.project.name}</div>
                      <div className="mt-0.5 truncate text-[10px] text-slate-400">{h.prompt}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* ==================================================================
         * RESULT HEADER + PRIMARY ACTIONS
         * ================================================================ */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
              <span
                className={`rounded-md border px-2 py-0.5 font-bold ${
                  resultMeta.mode === 'gemini'
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : resultMeta.mode === 'local'
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                      : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                }`}
              >
                {resultMeta.model}
              </span>
              <span className="text-slate-400">
                N = {analysis.N} solides · L = {analysis.L} liaisons · γ = {analysis.gamma} · Iᶜ = {analysis.Ic} · m = {analysis.m}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold ${
                  analysis.h === 0
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-amber-500/15 text-amber-300'
                }`}
              >
                {analysis.h === 0 ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                h = {analysis.h} (h_plan = {analysis.hPlanar})
              </span>
            </div>
            <h2 className="mt-1 truncate font-display text-xl font-bold text-white">{result.name}</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenInEditor(cloneProject(result), 'kinematics', true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#00F5D4] px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-cyan-300"
            >
              Ouvrir dans l’Éditeur ISO
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onOpenInEditor(cloneProject(result), 'joints')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:border-cyan-400/50"
            >
              <GitFork className="h-3.5 w-3.5 text-[#00F5D4]" />
              Atelier Liaisons
            </button>
            <button
              type="button"
              disabled={savingCloud}
              onClick={() => void handleCloudSave()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
            >
              {savingCloud ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CloudUpload className="h-3.5 w-3.5" />}
              {isAuthenticated ? 'Sauver Supabase' : 'Connexion Cloud'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (svgRef.current) {
                  exportSvgFromElement(svgRef.current, `${slugify(result.name)}-spark.svg`);
                  onNotify('Schéma Spark exporté en SVG HD.');
                }
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-300 hover:text-white"
              title="Exporter le schéma cinématique en SVG"
            >
              <Download className="h-3.5 w-3.5" />
              SVG
            </button>
          </div>
        </div>

        {/* ==================================================================
         * DUAL LIVE SPLIT: SCHÉMA CINÉMATIQUE ANIMÉ + SCHÉMA DES LIAISONS
         * ================================================================ */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* LEFT 7 COLS: LIVE ANIMATED KINEMATIC SCHEMA */}
          <div className="flex flex-col overflow-hidden rounded-3xl border border-slate-800 bg-[#060b14] shadow-2xl xl:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/70 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#00F5D4]" />
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-white">
                  1 · Schéma Cinématique ISO 3952 Animé
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setView('xy')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-mono text-[10px] font-bold ${
                    view === 'xy' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Compass className="h-3 w-3" /> 2D XY
                </button>
                <button
                  type="button"
                  onClick={() => setView('iso')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-mono text-[10px] font-bold ${
                    view === 'iso' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Box className="h-3 w-3" /> 3D ISO
                </button>
              </div>
            </div>

            <div className="aspect-[16/10] w-full bg-[#050912]">
              <MiniKinematicPreview
                svgRef={svgRef}
                project={result}
                width={760}
                height={475}
                animate={playing}
                controlledVal={playing ? undefined : manualVal}
                view={view}
                showLabels
                showVectors
                showTrajectories
              />
            </div>

            {/* Playback & Slider Footer */}
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-800 bg-slate-950/90 px-4 py-2.5">
              <button
                type="button"
                onClick={() => setPlaying((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#00F5D4]/45 bg-[#00F5D4]/15 px-3 py-1.5 font-mono text-[11px] font-bold text-[#00F5D4] hover:bg-[#00F5D4]/25"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {playing ? 'PAUSE' : 'ANIMER'}
              </button>
              <span className="font-mono text-[11px] text-slate-400">
                {result.kinematics.inputParam.label}
              </span>
              <input
                type="range"
                min={result.kinematics.inputParam.min}
                max={result.kinematics.inputParam.max}
                step={result.kinematics.inputParam.step}
                value={manualVal}
                onChange={(e) => {
                  setPlaying(false);
                  setManualVal(Number(e.target.value));
                }}
                className="min-w-[120px] flex-1 accent-[#00F5D4]"
              />
              <span className="w-16 text-right font-mono text-xs font-bold text-white">
                {manualVal.toFixed(0)} {result.kinematics.inputParam.unit}
              </span>
            </div>
          </div>

          {/* RIGHT 5 COLS: LIVE GRAPHE / SCHÉMA DES LIAISONS + TORSEUR */}
          <div className="flex flex-col overflow-hidden rounded-3xl border border-slate-800 bg-[#060b14] shadow-2xl xl:col-span-5">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/70 px-4 py-2.5">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
                2 · Schéma / Graphe des Liaisons
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                {analysis.chainType.replace(/_/g, ' ')}
              </span>
            </div>

            <div className="bg-[#050912] p-2">
              <svg viewBox={`0 0 ${graphLayout.W} ${graphLayout.H}`} className="h-auto w-full select-none">
                <defs>
                  <pattern id="spk-g" width="20" height="20" patternUnits="userSpaceOnUse">
                    <circle cx="1" cy="1" r="0.6" fill="rgba(148,163,184,0.16)" />
                  </pattern>
                </defs>
                <rect width={graphLayout.W} height={graphLayout.H} fill="url(#spk-g)" />

                {/* Edges (Joints L_j) */}
                {result.joints.map((j, idx) => {
                  const p1 = graphLayout.map.get(j.solid1);
                  const p2 = graphLayout.map.get(j.solid2);
                  if (!p1 || !p2) return null;
                  const samePair = result.joints.filter(
                    (o) =>
                      (o.solid1 === j.solid1 && o.solid2 === j.solid2) ||
                      (o.solid1 === j.solid2 && o.solid2 === j.solid1)
                  );
                  const pairIdx = samePair.findIndex((o) => o.id === j.id);
                  const bend = (pairIdx - (samePair.length - 1) / 2) * 34;
                  const mx = (p1.x + p2.x) / 2;
                  const my = (p1.y + p2.y) / 2;
                  const dx = p2.x - p1.x;
                  const dy = p2.y - p1.y;
                  const len = Math.max(1, Math.hypot(dx, dy));
                  const cx = mx - (dy / len) * bend;
                  const cy = my + (dx / len) * bend;
                  const selected = selectedJoint?.id === j.id;
                  const meta = JOINT_CATALOG[j.type];

                  return (
                    <g
                      key={j.id || idx}
                      className="cursor-pointer"
                      onClick={() => setSelectedJointId(j.id)}
                    >
                      <path
                        d={`M ${p1.x} ${p1.y} Q ${cx} ${cy} ${p2.x} ${p2.y}`}
                        fill="none"
                        stroke={selected ? '#F59E0B' : '#00F5D4'}
                        strokeWidth={selected ? 3 : 1.7}
                        strokeOpacity={selected ? 1 : 0.65}
                      />
                      <g transform={`translate(${(p1.x + 2 * cx + p2.x) / 4}, ${(p1.y + 2 * cy + p2.y) / 4})`}>
                        <rect
                          x={-44}
                          y={-11}
                          width={88}
                          height={22}
                          rx={6}
                          fill={selected ? '#291c05' : '#0b1222'}
                          stroke={selected ? '#F59E0B' : '#334155'}
                          strokeWidth={selected ? 1.4 : 0.8}
                        />
                        <text
                          textAnchor="middle"
                          y={-1}
                          fontSize="7.5"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                          fill={selected ? '#FCD34D' : '#00F5D4'}
                        >
                          {j.id} · {j.centerLabel} ({j.axis})
                        </text>
                        <text
                          textAnchor="middle"
                          y={8}
                          fontSize="6.6"
                          fill="#cbd5e1"
                        >
                          {meta.label.slice(0, 14)}
                        </text>
                      </g>
                    </g>
                  );
                })}

                {/* Nodes (Solids S_i) */}
                {result.solids.map((s) => {
                  const pt = graphLayout.map.get(s.id);
                  if (!pt) return null;
                  return (
                    <g key={s.id} transform={`translate(${pt.x}, ${pt.y})`}>
                      <circle
                        r={26}
                        fill="#0a1120"
                        stroke={s.color}
                        strokeWidth={s.isGround ? 3 : 2.2}
                        strokeDasharray={s.isGround ? '4 2' : undefined}
                      />
                      <text
                        textAnchor="middle"
                        y={-1}
                        fontSize="12"
                        fontWeight="800"
                        fontFamily="Space Grotesk, sans-serif"
                        fill={s.color}
                      >
                        {s.id}
                      </text>
                      <text textAnchor="middle" y={11} fontSize="6.6" fill="#cbd5e1">
                        {s.isGround ? 'BÂTI' : s.name.slice(0, 9)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Selected Joint Torsor & Formula Card */}
            {selectedJoint && (
              <div className="flex-1 space-y-2.5 border-t border-slate-800 bg-slate-900/50 p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-[11px] font-bold text-amber-300">
                      {selectedJoint.id} · {JOINT_CATALOG[selectedJoint.type].label}
                    </span>
                    <div className="text-[11px] text-slate-400">
                      {selectedJoint.solid1} ↔ {selectedJoint.solid2} · Centre {selectedJoint.centerLabel}, axe {selectedJoint.axis}
                    </div>
                  </div>
                  <span className="rounded-lg bg-cyan-500/15 px-2 py-1 font-mono text-[10px] font-bold text-[#00F5D4]">
                    {selectedJoint.ddl} DDL
                  </span>
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/90 px-3 py-2 text-center text-[11px] text-cyan-200">
                  <MathFormula latex={buildKinematicTorsorLatex(selectedJoint)} />
                </div>
                <p className="text-[11px] text-slate-400">
                  <strong className="text-slate-200">Condition géométrique :</strong> {selectedJoint.geometricCondition}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* ==================================================================
         * EQUIVALENCE CLASSES & SYSML REQUIREMENTS SUMMARY
         * ================================================================ */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 lg:col-span-7">
            <h3 className="mb-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[#00F5D4]">
              Classes d’équivalence cinématique ({result.solids.length})
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {result.solids.map((s) => (
                <div
                  key={s.id}
                  className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 text-xs"
                >
                  <span
                    className="mt-0.5 inline-flex h-6 w-7 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold text-slate-950"
                    style={{ backgroundColor: s.color }}
                  >
                    {s.id}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-white">{s.name}</div>
                    <div className="truncate text-[10px] text-slate-400">{s.role}</div>
                    {s.material && (
                      <div className="mt-0.5 font-mono text-[9px] text-slate-500">{s.material}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 lg:col-span-5">
            <div className="mb-3 flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Synthèse Mobilité &amp; Exigences SysML
            </div>
            <p className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs leading-relaxed text-slate-300">
              {analysis.pedagogicalSummary}
            </p>
            <div className="mt-2.5 space-y-1.5">
              {result.requirements.slice(0, 3).map((r) => (
                <div key={r.id} className="flex items-start gap-2 rounded-lg border border-slate-800/70 bg-slate-950/50 px-2.5 py-1.5 text-[11px]">
                  <span className="font-mono font-bold text-cyan-300">{r.id}</span>
                  <span className="flex-1 text-slate-300">{r.title} — <span className="text-slate-400">{r.criterion}</span></span>
                </div>
              ))}
            </div>
          </div>
        </div>
        </>
        )}
      </div>
    </div>
    </DoomSparkBackdrop>
  );
};
