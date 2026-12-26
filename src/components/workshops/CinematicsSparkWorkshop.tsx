import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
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
  Router,
  Camera,
} from 'lucide-react';
import { Workflow as WorkflowIcon } from 'lucide-react';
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
const LazyFreeLlmRouterPanel = React.lazy(() =>
  import('../spark/FreeLlmRouterPanel').then((module) => ({ default: module.FreeLlmRouterPanel }))
);
import {
  DoomSparkBackdrop,
  DOOM_BG_ENABLED_KEY,
  DOOM_BG_STYLE_KEY,
  readStoredDoomBgEnabled,
  readStoredDoomBgIntensity,
  readStoredDoomBgStyle,
  type DoomBackdropPreset,
} from '../spark/DoomSparkBackdrop';
import { isCathedralBackgroundFeatureEnabled } from '../spark/AnimatedBackground';
import { testGeminiConnection, type ApiTestResult } from '../../engine/geminiOrchestrator';
import { PanelRightClose, PanelRightOpen, RefreshCw, SlidersHorizontal, Palette } from 'lucide-react';
import { LiveMultiWorkersDeck } from '../spark/LiveMultiWorkersDeck';
import { TechPlaygroundArena } from '../spark/TechPlaygroundArena';
import { SiSparkHomePanel } from '../../spark/SiSparkHomePanel';
import { SiSparkPromptWorkbench } from '../../spark/SiSparkPromptWorkbench';
import type { SystemDesignBlueprint } from '../../types/systemDesign';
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

export type SparkStudioMode =
  | 'forge'
  | 'analyse'
  | 'sicad'
  | 'ide3d'
  | 'home'
  | 'console'
  | 'agents'
  | 'pyspark'
  | 'ai'
  | 'router'
  | 'live'
  | 'arcade';

// V10 Premium lazy-loaded modules (strictly isolated in src/premium/)
const LazySiCadStudio = React.lazy(() =>
  import('../../premium/si-cad/SiCadStudio').then((m) => ({ default: m.SiCadStudio }))
);
const LazyIdePro3DStudio = React.lazy(() =>
  import('../../premium/ide-pro-3d/IdePro3DStudio').then((m) => ({ default: m.IdePro3DStudio }))
);
const LazyKinematicAnalysisPipeline = React.lazy(() =>
  import('../../spark/KinematicAnalysisPipeline').then((m) => ({ default: m.KinematicAnalysisPipeline }))
);

const SPARK_HISTORY_KEY = 'cinematics_spark_history_v1';

interface CinematicsSparkWorkshopProps {
  activeProject?: MechaProject;
  initialMode?: SparkStudioMode;
  requestedModeToken?: number;
  initialPrompt?: string;
  liveWorkersController?: LiveAndWorkersController;
  isSparkTheme?: boolean;
  onToggleTheme?: () => void;
  geminiConfig: GeminiConfig;
  isAuthenticated: boolean;
  onOpenApiModal: () => void;
  onOpenAuthModal: () => void;
  onOpenInEditor: (
    project: MechaProject,
    target: 'kinematics' | 'joints' | 'sysml-home' | 'sysml-stm',
    openBuilder?: boolean
  ) => void;
  onOpenSystemDesign?: (blueprint: SystemDesignBlueprint, dim: 'flow2d' | 'live3d') => void;
  onOpenAdvancedModeling?: (tab: 'simlab' | 'ide3d') => void;
  onSaveToCloud: (project: MechaProject, isSpark: boolean) => Promise<void>;
  onLog: TelemetryEmitter;
  onNotify: (msg: string) => void;
}

export const CinematicsSparkWorkshop: React.FC<CinematicsSparkWorkshopProps> = ({
  activeProject,
  initialMode = 'forge',
  requestedModeToken,
  initialPrompt = '',
  liveWorkersController,
  isSparkTheme = false,
  onToggleTheme,
  geminiConfig,
  isAuthenticated,
  onOpenApiModal,
  onOpenAuthModal,
  onOpenInEditor,
  onOpenSystemDesign,
  onOpenAdvancedModeling,
  onSaveToCloud,
  onLog,
  onNotify,
}) => {
  const [studioMode, setStudioMode] = useState<SparkStudioMode>(
    initialMode === 'home' ? 'forge' : initialMode
  );
  const [inspectedAgentId, setInspectedAgentId] = useState<SiSparkAgentId>('orchestre');
  const [doomBgEnabled, setDoomBgEnabled] = useState<boolean>(() => readStoredDoomBgEnabled());
  const [doomBgPreset, setDoomBgPreset] = useState<DoomBackdropPreset>(() => readStoredDoomBgStyle('cathedral'));
  const [doomBgIntensity, setDoomBgIntensity] = useState<number>(() => readStoredDoomBgIntensity());
  const persistDoomBackgroundEnabled = (next: boolean) => {
    setDoomBgEnabled(next);
    try { window.localStorage.setItem(DOOM_BG_ENABLED_KEY, next ? '1' : '0'); } catch { /* private browsing / storage denial */ }
  };
  const persistDoomBackgroundPreset = (next: DoomBackdropPreset) => {
    setDoomBgPreset(next);
    try { window.localStorage.setItem(DOOM_BG_STYLE_KEY, next); } catch { /* private browsing / storage denial */ }
  };
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);
  const [apiPingBusy, setApiPingBusy] = useState(false);
  const [apiPingResult, setApiPingResult] = useState<ApiTestResult | null>(null);
  const [taskHistory, setTaskHistory] = useState<SparkTaskHistoryEntry[]>(() =>
    loadSparkTaskHistory()
  );

  const handleQuickApiPing = async () => {
    if (apiPingBusy) return;
    setApiPingBusy(true);
    try {
      const res = await testGeminiConnection(geminiConfig);
      setApiPingResult(res);
      onLog('COPILOTE', res.ok ? 'success' : 'warn', `[SI-Spark Ping] ${res.message}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur ping Gemini';
      setApiPingResult({ ok: false, latencyMs: 0, resolvedSurface: 'ai-studio', message });
    } finally {
      setApiPingBusy(false);
    }
  };

  useEffect(() => {
    if (requestedModeToken !== undefined && requestedModeToken > 0) {
      setStudioMode(initialMode === 'home' ? 'forge' : initialMode);
    }
  }, [initialMode, requestedModeToken]);
  const [prompt, setPrompt] = useState('');
  // ── Analyse d'image → prompt ISO (POST /api/v1/spark/vision-to-schema) ──
  const [vision, setVision] = useState<{
    status: 'idle' | 'loading' | 'ok' | 'error';
    mode?: string;
    summary?: string;
    note?: string;
    message?: string;
  }>({ status: 'idle' });
  const [dragOver, setDragOver] = useState(false);
  const visionFileRef = useRef<HTMLInputElement>(null);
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

  const handleVisionImage = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setVision({ status: 'error', message: 'Format non supporté — PNG, JPEG ou WebP attendu.' });
      return;
    }
    setVision({ status: 'loading' });
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
        reader.readAsDataURL(file);
      });
      const comma = dataUrl.indexOf(',');
      const res = await fetch('/api/v1/spark/vision-to-schema', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          imageName: file.name,
          mimeType: dataUrl.slice(5, comma),
          imageBase64: dataUrl.slice(comma + 1),
        }),
      });
      if (!res.ok) throw new Error(`Vision HTTP ${res.status}`);
      const data = (await res.json()) as {
        ok?: boolean;
        mode?: string;
        hintPrompt?: string;
        summary?: string;
        note?: string;
        error?: string;
      };
      if (!data.ok) throw new Error(data.error || 'Analyse image impossible.');
      if (data.hintPrompt) setPrompt(data.hintPrompt);
      setVision({ status: 'ok', mode: data.mode, summary: data.summary, note: data.note });
      onLog('CINÉMATIQUE', 'info', `Vision image (${data.mode ?? 'inconnu'}) : ${file.name}`);
      onNotify(
        data.mode === 'gemini-server-vision'
          ? 'Image analysée — prompt ISO enrichi depuis votre schéma.'
          : 'Image reçue — analyse heuristique (GEMINI_API_KEY serveur non configurée).',
      );
    } catch (err) {
      setVision({ status: 'error', message: err instanceof Error ? err.message : 'Échec de l’analyse image.' });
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

  const activeToolMeta: Record<SparkStudioMode, { code: string; label: string; group: string }> = {
    forge: { code: 'M01–02', label: 'Forge Multimodale', group: 'SYNTHÈSE' },
    sicad: { code: 'CAD-3D', label: 'SI-CAD (Premium)', group: 'PREMIUM 3D' },
    ide3d: { code: 'CS-3D', label: 'IDE Pro 3D (C# / Three.js)', group: 'PREMIUM 3D' },
    ai: { code: 'MECA', label: 'Méca-IA Pro', group: 'SYNTHÈSE' },
    agents: { code: 'AGT-12', label: '12 Agents IA', group: 'AGENTS & DATA' },
    pyspark: { code: 'SQL', label: 'PySpark & SQL', group: 'AGENTS & DATA' },
    console: { code: 'EXEC', label: 'Console & Logs', group: 'AGENTS & DATA' },
    analyse: { code: 'ISO', label: 'Analyse 7 Étapes', group: 'SYNTHÈSE' },
    home: { code: 'HUB', label: 'Cockpit Lab', group: 'SYSTÈME' },
    live: { code: 'LIVE', label: 'Live & Workers', group: 'SYSTÈME' },
    arcade: { code: 'TECH', label: 'Labo Tech', group: 'SYSTÈME' },
    router: { code: 'LLM', label: 'API Router (FreeLLM)', group: 'SYSTÈME' },
  };

  const navGroups: Array<{
    title: string;
    items: Array<{
      id: SparkStudioMode;
      label: string;
      shortCode: string;
      badge?: string;
      Icon: React.FC<{ className?: string }>;
      hidden?: boolean;
    }>;
  }> = [
    {
      title: 'SYNTHÈSE',
      items: [
        { id: 'forge', label: 'Forge (2 Missions)', shortCode: 'FRG', Icon: Wand2 },
        { id: 'analyse', label: 'Analyse ISO 7 Étapes', shortCode: 'ISO', Icon: WorkflowIcon },
        { id: 'sicad', label: 'SI-CAD (Premium)', shortCode: 'CAD', badge: 'PRO', Icon: Box },
        { id: 'ide3d', label: 'IDE Pro 3D (C# / Three.js)', shortCode: '3D', badge: 'PRO', Icon: Code2 },
        { id: 'ai', label: 'Méca-IA Pro', shortCode: 'MCA', Icon: Sparkles },
      ],
    },
    {
      title: 'AGENTS & DATA',
      items: [
        { id: 'agents', label: '12 Agents IA', shortCode: 'A12', Icon: Code2 },
        { id: 'pyspark', label: 'PySpark & SQL', shortCode: 'SQL', Icon: Zap },
        {
          id: 'console',
          label: 'Console Tâches',
          shortCode: 'LOG',
          badge: taskHistory.length > 0 ? String(taskHistory.length) : undefined,
          Icon: Terminal,
        },
      ],
    },
    {
      title: 'SYSTÈME',
      items: [
        { id: 'home', label: 'Cockpit Lab', shortCode: 'HUB', Icon: LayoutDashboard },
        {
          id: 'router',
          label: 'API Router',
          shortCode: 'LLM',
          badge: '14',
          Icon: Router,
        },
        {
          id: 'live',
          label: 'Live & Workers',
          shortCode: 'WKR',
          badge: liveWorkersController?.liveState.enabled ? 'ON' : undefined,
          Icon: Radio,
          hidden: !liveWorkersController,
        },
        {
          id: 'arcade',
          label: 'Labo Tech',
          shortCode: 'LAB',
          Icon: Cpu,
          hidden: !liveWorkersController,
        },
      ],
    },
  ];

  const engineStatusLabel = studioMode === 'forge' ? 'FORGE · SAISIE' : busy ? 'PROCESSING' : error ? 'ERROR' : 'ATTENTE';
  const engineStatusCls = busy
    ? 'border-[#A88A50]/70 bg-[#A88A50]/15 text-[#C9AD72]'
    : error
      ? 'border-rose-500/60 bg-rose-950/50 text-rose-300'
      : studioMode === 'forge'
        ? 'border-white/15 bg-white/[.04] text-white/65'
        : 'border-[#087A50]/70 bg-[#063C2C]/65 text-[#20B879]';

  const currentProjectAnalysis = useMemo(
    () => computeMechanicalAnalysis(currentSparkProject),
    [currentSparkProject]
  );

  return (
    <DoomSparkBackdrop
      defaultMode="balanced"
      defaultStyle="cathedral"
      workerLoad={workerLoad}
      workbenchOpen={studioMode !== 'home'}
      enabled={doomBgEnabled}
      onEnabledChange={persistDoomBackgroundEnabled}
      preset={doomBgPreset}
      onPresetChange={persistDoomBackgroundPreset}
      intensityOverride={doomBgIntensity}
      onIntensityChange={setDoomBgIntensity}
      showFloatingDock={false}
    >
      <div className="spark-studio-shell relative flex min-h-[calc(100vh-56px)] flex-col">
        {/* ==================================================================
         * SINGLE FLOATING SMOKED-GLASS PILL NAV BAR (Full-bleed SI-Spark layout)
         * Keeps the full cathedral backdrop visible edge-to-edge
         * ================================================================ */}
        <div className="spark-module-bar sticky top-0 z-20 mx-auto w-full max-w-[1380px] px-3 pt-2.5 sm:px-5 sm:pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-full border border-emerald-400/20 bg-[#03120b]/42 px-3 py-1.5 shadow-[0_12px_40px_-14px_rgba(0,0,0,0.68)] backdrop-blur-2xl">
            {/* Brand Mini Crest + Floating Translucent Module Pills */}
            <div className="hidden shrink-0 items-center gap-2 border-r border-emerald-400/20 pr-2.5 sm:flex">
              <div className="relative flex h-7 w-7 items-center justify-center overflow-hidden rounded-full border border-[#D4AF37]/65 bg-white/95 p-1 shadow-[0_0_18px_-3px_rgba(16,185,129,0.7)]">
                <img src="/images/spark-logo.png" alt="Emblème SI-Spark" className="h-full w-full object-contain" />
              </div>
              <div className="leading-none">
                <div className="font-display text-[11px] font-bold tracking-[0.12em] text-white">
                  SI-<span className="text-[#2ee59d]">SPARK</span>
                </div>
                <div className="font-mono text-[7.5px] uppercase tracking-[0.22em] text-[#D4AF37]">
                  SANCTUM
                </div>
              </div>
            </div>
            <nav
              aria-label="Modules SI-Spark"
              className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5"
            >
              {navGroups
                .flatMap((g) => g.items)
                .filter((it) => !it.hidden && ['forge', 'sicad', 'ide3d'].includes(it.id))
                .map((item) => {
                  const Icon = item.Icon;
                  const active = studioMode === item.id;
                  const displayLabel =
                    item.id === 'forge'
                      ? 'SI-Spark Forge'
                      : item.id === 'agents'
                        ? '12 Agents IA'
                        : item.id === 'router'
                          ? 'API Router'
                          : item.label;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setStudioMode(item.id)}
                      title={item.label}
                      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-[11px] font-semibold backdrop-blur-md transition cursor-pointer ${
                        active
                          ? 'border-[#D4AF37]/75 bg-gradient-to-r from-[#064e3b]/90 via-[#0f766e]/85 to-[#10b981]/80 text-white shadow-[0_0_24px_-6px_rgba(16,185,129,0.85),inset_0_1px_0_rgba(255,255,255,0.28)]'
                          : item.badge === 'PRO'
                            ? 'border-[#D4AF37]/40 bg-[#03120b]/55 text-amber-100 hover:border-[#D4AF37]/80 hover:bg-[#D4AF37]/15 hover:text-white'
                            : 'border-white/10 bg-[#03120b]/42 text-slate-200/90 hover:border-emerald-400/40 hover:bg-emerald-500/12 hover:text-white'
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${
                          active ? 'text-amber-200' : 'text-emerald-300/75'
                        }`}
                      />
                      <span>{displayLabel}</span>
                      {item.badge === 'PRO' && (
                        <span className="rounded-full border border-amber-300/55 bg-amber-400/20 px-1.5 py-[1px] font-mono text-[8px] font-bold tracking-wider text-amber-200">
                          PRO
                        </span>
                      )}
                    </button>
                  );
                })}
            </nav>
            <select
              aria-label="Outils SI-Spark supplémentaires"
              value={studioMode}
              onChange={(event) => setStudioMode(event.target.value as SparkStudioMode)}
              className="max-w-[145px] rounded-xl border border-emerald-300/20 bg-[#03120b]/60 px-2.5 py-2 text-[10px] text-emerald-50 backdrop-blur-xl sm:max-w-[180px]"
            >
              <option value="forge">Forge Prompt → Résultat</option>
              <option value="agents">Atelier Agents IA</option>
              <option value="pyspark">PySpark &amp; SQL</option>
              <option value="console">Console &amp; Historique</option>
              <option value="home">Cockpit Lab</option>
              <option value="router">Routeur IA</option>
              {liveWorkersController && <option value="live">Live &amp; Workers</option>}
              {liveWorkersController && <option value="arcade">Labo Tech</option>}
              <option value="ai">Ancien atelier Méca-IA</option>
            </select>

            {/* Right compact backdrop & external PRO workspace bridge */}
            <div className="flex shrink-0 items-center gap-1.5 pl-1">
              {onOpenAdvancedModeling && (
                <button
                  type="button"
                  onClick={() => onOpenAdvancedModeling('simlab')}
                  aria-label="Ouvrir SI-SimLab"
                  title="Ouvrir SI-SimLab · calcul scientifique"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[#00F0FF]/40 bg-[#04141d]/85 px-2.5 py-1.5 font-mono text-[10px] font-semibold text-[#00F0FF] transition hover:border-[#00F0FF]/80 hover:bg-[#00F0FF]/15 cursor-pointer"
                >
                  <Box className="h-3 w-3" />
                  <span className="hidden sm:inline">SI-SimLab</span>
                </button>
              )}
              <select
                aria-label="Ambiance du fond SI-Spark"
                value={doomBgPreset}
                onChange={(e) => persistDoomBackgroundPreset(e.target.value as DoomBackdropPreset)}
                className="hidden rounded-xl border border-emerald-400/25 bg-[#071511]/90 px-2.5 py-1.5 font-mono text-[10.5px] text-emerald-100 focus:border-emerald-400 focus:outline-none sm:inline-block cursor-pointer"
              >
                <option value="grid">Grille de mesure (sobre)</option>
                {isCathedralBackgroundFeatureEnabled() && <option value="cathedral">Cathédrale (image 4K)</option>}
                <option value="sanctum">Trône Sanctum (Émeraude)</option>
                <option value="inferno">Forge (Bronze)</option>
              </select>

              <button
                type="button"
                onClick={() => {
                  const next = !doomBgEnabled;
                  persistDoomBackgroundEnabled(next);
                  onNotify(`Fond SI-Spark ${next ? 'activé' : 'désactivé'}.`);
                }}
                aria-pressed={doomBgEnabled}
                aria-label={`Fond animé : ${doomBgEnabled ? 'ON' : 'OFF'}`}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 font-mono text-[10px] font-bold tracking-wider transition cursor-pointer ${
                  doomBgEnabled
                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                    : 'border-slate-600 bg-slate-900/80 text-slate-400 hover:text-white'
                }`}
                title="Activer ou suspendre les animations; le thème reste affiché en image statique"
              >
                <Power className="h-3 w-3" />
                <span>Fond animé : {doomBgEnabled ? 'ON' : 'OFF'}</span>
              </button>

              <span
                className={`hidden items-center gap-1 rounded-xl border px-2 py-1.5 font-mono text-[9.5px] font-semibold tracking-wider xl:inline-flex ${engineStatusCls}`}
                title={studioMode === 'forge' ? 'État de l’interface, pas du fournisseur IA. Le statut fournisseur est dans le formulaire.' : 'État du moteur de l’atelier actif.'}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    busy ? 'animate-pulse bg-[#C9AD72]' : error ? 'bg-rose-400' : 'bg-[#20B879]'
                  }`}
                />
                {engineStatusLabel}
              </span>

              {onToggleTheme && isSparkTheme && (
                <button
                  type="button"
                  onClick={onToggleTheme}
                  title="Basculer le thème SI-STUDIO"
                  className="hidden items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2 py-1.5 font-mono text-[10px] text-slate-300 transition hover:border-white/35 hover:text-white 2xl:inline-flex cursor-pointer"
                >
                  <Palette className="h-3 w-3" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setInspectorOpen((v) => !v)}
                title={inspectorOpen ? 'Fermer l’inspecteur' : 'Ouvrir l’inspecteur API & opacité du fond'}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 font-mono text-[10px] font-medium transition cursor-pointer ${
                  inspectorOpen
                    ? 'border-amber-300/60 bg-amber-500/20 text-amber-200'
                    : 'border-white/15 bg-white/5 text-slate-200 hover:border-emerald-400/45 hover:text-white'
                }`}
              >
                {inspectorOpen ? (
                  <PanelRightClose className="h-3.5 w-3.5" />
                ) : (
                  <PanelRightOpen className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* ==================================================================
         * FULL-BLEED CENTERED WORKSPACE CANVAS (Floats gracefully over backdrop)
         * ================================================================ */}
        <div className="relative flex min-h-0 flex-1">
          <div className="min-w-0 flex-1 overflow-x-clip px-3 py-5 sm:px-6 lg:px-8">
            <div className={`mx-auto space-y-5 pb-10 ${studioMode === 'forge' ? 'max-w-[1120px]' : studioMode === 'sicad' || studioMode === 'ide3d' ? 'max-w-[1480px]' : 'max-w-[1340px]'}`}>
              {studioMode !== 'forge' && liveWorkersController && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-400/20 bg-[#06110e]/78 px-3.5 py-2 backdrop-blur-xl">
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
                          title={`${agent.name} — ${agent.role}`}
                          className="group inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/45 px-2 py-1 text-[10px] text-slate-200 transition hover:border-emerald-400/50 hover:text-white cursor-pointer"
                        >
                          <img
                            src={agent.image}
                            alt={agent.name}
                            className={`h-5 w-5 rounded object-cover ${
                              busyW ? 'agent-working-bounce' : ''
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
                    className="doom-mono inline-flex items-center gap-1 rounded border border-[#087A50]/70 bg-[#063C2C]/65 px-2.5 py-1 text-[10px] font-semibold text-[#20B879] transition hover:border-[#20B879] cursor-pointer"
                  >
                    <Play className="h-3 w-3" />
                    Raid Workers
                  </button>
                </div>
              )}

        {studioMode === 'forge' ? (
          <SiSparkPromptWorkbench
            geminiConfig={geminiConfig}
            initialPrompt={initialPrompt}
            onOpenMechInEditor={onOpenInEditor}
            onOpenSystemDesign={(bp, dim) => {
              try {
                window.localStorage.setItem('mecha_core_sd_blueprint_v1', JSON.stringify(bp));
              } catch {
                // Local persistence can be disabled by browser policy.
              }
              onOpenSystemDesign?.(bp, dim);
              window.setTimeout(() => {
                window.dispatchEvent(new CustomEvent('si:load-sd-blueprint', { detail: { blueprint: bp, dim } }));
              }, 120);
            }}
            onLog={onLog}
            onNotify={onNotify}
          />
        ) : studioMode === 'analyse' ? (
          <React.Suspense
            fallback={
              <div className="flex min-h-[320px] items-center justify-center font-mono text-[10px] uppercase tracking-[0.25em] text-emerald-300/70">
                Chargement pipeline ISO…
              </div>
            }
          >
            <LazyKinematicAnalysisPipeline
              project={currentSparkProject}
              analysis={analysis}
              onAnimate={() => {
                setStudioMode('forge');
                setPlaying(true);
                onNotify?.('Simulation lancée dans la Forge.');
              }}
              onNotify={onNotify}
            />
          </React.Suspense>
        ) : studioMode === 'home' ? (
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
        ) : studioMode === 'sicad' ? (
          <Suspense
            fallback={
              <div className="flex h-[420px] items-center justify-center gap-2 rounded-2xl border border-emerald-400/25 bg-[#05110e]/85 font-mono text-xs text-emerald-200 backdrop-blur-xl">
                <Loader2 className="h-4 w-4 animate-spin" /> Chargement du studio SI-CAD 3D…
              </div>
            }
          >
            <LazySiCadStudio
              activeProject={activeProject ?? result}
              geminiConfig={geminiConfig}
              onSyncToStudioProject={(proj, target) =>
                onOpenInEditor(proj, target === 'kinematics' ? 'kinematics' : 'sysml-home')
              }
              onNotify={onNotify}
            />
          </Suspense>
        ) : studioMode === 'ide3d' ? (
          <Suspense
            fallback={
              <div className="flex h-[420px] items-center justify-center gap-2 rounded-2xl border border-cyan-400/25 bg-[#05110e]/85 font-mono text-xs text-cyan-200 backdrop-blur-xl">
                <Loader2 className="h-4 w-4 animate-spin" /> Chargement de l’IDE Pro 3D (C# / Three.js)…
              </div>
            }
          >
            <LazyIdePro3DStudio geminiConfig={geminiConfig} onNotify={onNotify} />
          </Suspense>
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
        ) : studioMode === 'router' ? (
          <Suspense fallback={<div className="flex min-h-40 items-center justify-center gap-2 text-sm text-white/60"><Loader2 className="h-4 w-4 animate-spin" />Chargement du routeur LLM…</div>}>
            <LazyFreeLlmRouterPanel onNotify={onNotify} />
          </Suspense>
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
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/50 bg-white/95 p-2 shadow-[0_0_28px_-4px_rgba(245,158,11,0.55)]">
                <img src="/images/spark-logo.png" alt="Logo SI-Spark" className="h-full w-full object-contain" />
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
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                void handleVisionImage(e.dataTransfer.files?.[0]);
              }}
              className={`relative rounded-2xl border bg-[#050913]/90 p-2 transition focus-within:ring-1 focus-within:ring-amber-400/40 ${
                dragOver ? 'border-amber-400 ring-2 ring-amber-400/40' : 'border-slate-700/90 focus-within:border-amber-400/70'
              }`}
            >
              {dragOver && (
                <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-amber-500/10">
                  <span className="rounded-lg border border-amber-400/60 bg-[#050913]/95 px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-amber-200">
                    Déposez l’image — PNG · JPEG · WebP
                  </span>
                </div>
              )}
              <input
                ref={visionFileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  void handleVisionImage(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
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
                  <button
                    type="button"
                    onClick={() => visionFileRef.current?.click()}
                    disabled={vision.status === 'loading' || busy}
                    title="Analyser une image (schéma, croquis, photo) → prompt ISO"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-100 disabled:opacity-50"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {vision.status === 'loading' ? 'Analyse…' : 'Image'}
                  </button>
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

            {vision.status === 'ok' && (
              <div className="rounded-xl border border-cyan-400/25 bg-cyan-400/[0.06] px-3 py-2 text-[11px] leading-5 text-cyan-50/85">
                <span className="font-mono text-[9.5px] uppercase tracking-wider text-cyan-300">
                  Image · {vision.mode ?? 'vision'}
                  {vision.mode === 'gemini-server-vision' ? '' : ' — repli honnête'}
                </span>
                {vision.summary && <p className="mt-1 line-clamp-3 whitespace-pre-line">{vision.summary}</p>}
                {vision.note && <p className="mt-1 text-amber-200/85">{vision.note}</p>}
              </div>
            )}
            {vision.status === 'error' && (
              <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-100">
                ⚠ {vision.message}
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

          {/* OPTIONAL FLOATING SLIDE-OVER INSPECTOR (API Diagnostics, Telemetry & Ambiance) */}
          {inspectorOpen && (
            <aside
              aria-label="Inspecteur contextuel SI-Spark"
              className="fixed bottom-4 right-4 top-32 z-30 w-80 overflow-y-auto rounded-2xl border border-emerald-400/30 bg-[#06110e]/92 p-4 shadow-[0_24px_64px_rgba(0,0,0,0.85)] backdrop-blur-2xl"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <div className="doom-mono flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-300">
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    Inspecteur SI-Spark
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectorOpen(false)}
                    className="doom-mono rounded border border-[#303943] px-1.5 py-0.5 text-[9px] text-[#68737E] hover:text-white cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                {/* 1. AI Engine & Real Connection Test */}
                <div className="doom-metal-panel rounded-lg p-3 space-y-2">
                  <div className="doom-mono flex items-center justify-between text-[9.5px] font-semibold uppercase tracking-wider text-[#AEB7C0]">
                    <span>Moteur IA Gemini</span>
                    <span className={hasKey ? 'text-[#20B879]' : 'text-[#C9AD72]'}>
                      {hasKey ? 'CLÉ ACTIVE' : 'LOCAL'}
                    </span>
                  </div>
                  <div className="doom-mono rounded border border-[#303943]/80 bg-[#080A0D] px-2 py-1.5 text-[10px] text-[#E6EDF3]">
                    <div>Modèle : <span className="text-[#20B879]">{geminiConfig.model}</span></div>
                    <div className="mt-0.5 text-[9px] text-[#68737E]">
                      Cascade auto : 2.5-flash → 3.5-flash-lite → 2.5-flash-lite → 4-argon
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={onOpenApiModal}
                      className="doom-mono flex-1 rounded border border-[#A88A50]/55 bg-[#191F25] px-2 py-1.5 text-[10px] font-medium text-[#C9AD72] hover:bg-[#232b33] cursor-pointer"
                    >
                      {hasKey ? 'Modifier clé' : 'Ajouter clé'}
                    </button>
                    <button
                      type="button"
                      disabled={apiPingBusy}
                      onClick={() => void handleQuickApiPing()}
                      className="doom-mono inline-flex items-center gap-1 rounded border border-[#087A50]/70 bg-[#063C2C]/60 px-2.5 py-1.5 text-[10px] font-medium text-[#20B879] hover:border-[#20B879] disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className={`h-3 w-3 ${apiPingBusy ? 'animate-spin' : ''}`} />
                      Ping
                    </button>
                  </div>
                  {apiPingResult && (
                    <div
                      className={`doom-mono rounded border px-2 py-1.5 text-[9.5px] leading-snug ${
                        apiPingResult.ok
                          ? 'border-[#087A50]/65 bg-[#063C2C]/40 text-[#20B879]'
                          : 'border-rose-500/45 bg-rose-950/35 text-rose-300'
                      }`}
                    >
                      {apiPingResult.message}
                      {apiPingResult.latencyMs > 0 ? ` (${apiPingResult.latencyMs} ms)` : ''}
                    </div>
                  )}
                </div>

                {/* 2. Honest Active Project Telemetry */}
                <div className="doom-metal-panel rounded-lg p-3 space-y-2">
                  <div className="doom-mono text-[9.5px] font-semibold uppercase tracking-wider text-[#AEB7C0]">
                    Télémétrie Projet Actif
                  </div>
                  <div className="truncate text-xs font-semibold text-white">
                    {currentSparkProject.name}
                  </div>
                  <div className="doom-mono grid grid-cols-2 gap-1.5 text-[10px]">
                    <div className="rounded border border-[#303943]/80 bg-[#080A0D] px-2 py-1.5">
                      <div className="text-[8.5px] text-[#68737E]">SOLIDES</div>
                      <div className="font-semibold text-[#E6EDF3]">{currentSparkProject.solids.length}</div>
                    </div>
                    <div className="rounded border border-[#303943]/80 bg-[#080A0D] px-2 py-1.5">
                      <div className="text-[8.5px] text-[#68737E]">LIAISONS ISO</div>
                      <div className="font-semibold text-[#E6EDF3]">{currentSparkProject.joints.length}</div>
                    </div>
                    <div className="rounded border border-[#303943]/80 bg-[#080A0D] px-2 py-1.5">
                      <div className="text-[8.5px] text-[#68737E]">MOBILITÉ m</div>
                      <div className="font-semibold text-[#20B879]">{currentProjectAnalysis.m}</div>
                    </div>
                    <div className="rounded border border-[#303943]/80 bg-[#080A0D] px-2 py-1.5">
                      <div className="text-[8.5px] text-[#68737E]">HYPERST. h</div>
                      <div className="font-semibold text-[#C9AD72]">{currentProjectAnalysis.h}</div>
                    </div>
                  </div>
                  <div className="doom-mono flex items-center justify-between text-[9.5px] text-[#68737E]">
                    <span>Exigences SysML : {currentSparkProject.requirements.length}</span>
                    <span>Tâches log : {taskHistory.length}</span>
                  </div>
                </div>

                {/* 3. Homogeneity / Atmosphere Controls */}
                <div className="doom-metal-panel rounded-lg p-3 space-y-2.5">
                  <div className="doom-mono flex items-center justify-between text-[9.5px] font-semibold uppercase tracking-wider text-[#AEB7C0]">
                    <span>Fond SI-Spark</span>
                    <button
                      type="button"
                      aria-pressed={doomBgEnabled}
                      aria-label={`Fond animé : ${doomBgEnabled ? 'ON' : 'OFF'}`}
                      onClick={() => persistDoomBackgroundEnabled(!doomBgEnabled)}
                      className={`rounded border px-1.5 py-0.5 text-[8.5px] font-bold cursor-pointer ${
                        doomBgEnabled
                          ? 'border-[#087A50] bg-[#063C2C]/70 text-[#20B879]'
                          : 'border-[#303943] bg-[#191F25] text-[#68737E]'
                      }`}
                    >
                      Fond animé : {doomBgEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <select
                    aria-label="Thème du fond SI-Spark"
                    value={doomBgPreset}
                    onChange={(e) => persistDoomBackgroundPreset(e.target.value as DoomBackdropPreset)}
                    className="doom-mono w-full rounded border border-[#303943] bg-[#080A0D] px-2 py-1.5 text-[10px] text-[#E6EDF3] focus:border-[#20B879] focus:outline-none cursor-pointer"
                  >
                    <option value="grid">Grille de mesure (sobre)</option>
                    {isCathedralBackgroundFeatureEnabled() && <option value="cathedral">Cathédrale (image 4K)</option>}
                    <option value="sanctum">Trône Sanctum (Obsidienne/Émeraude)</option>
                    <option value="inferno">Forge Bronze</option>
                  </select>
                  {doomBgEnabled && (
                    <>
                      <label className="block space-y-1">
                        <div className="doom-mono flex justify-between text-[9px] text-[#68737E]">
                          <span>Opacité ambiante du fond</span>
                          <span className="text-[#AEB7C0]">{doomBgIntensity}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={doomBgIntensity}
                          onChange={(e) => setDoomBgIntensity(Number(e.target.value))}
                          className="h-1 w-full accent-[#20B879] cursor-pointer"
                        />
                      </label>
                    </>
                  )}
                </div>

                {/* 4. Framed Doom Sanctum Portrait Preview */}
                <div className="overflow-hidden rounded-lg border border-[#A88A50]/40 bg-[#080A0D]">
                  <div className="relative h-28 w-full overflow-hidden">
                    <img
                      src={doomBgPreset === 'cathedral' ? '/media/spark-bg/si-spark-throne.v2-720.webp' : doomBgPreset === 'inferno' ? '/doom-spark-bg.jpg' : '/si-spark-doom-background.jpg'}
                      alt="Doom Sanctum"
                      className="h-full w-full object-cover object-[50%_26%]"
                      style={{ filter: 'saturate(0.72) contrast(1.12) brightness(0.78)' }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#080A0D] via-transparent to-[#080A0D]/30" />
                    <div className="doom-mono absolute bottom-1.5 left-2 text-[8.5px] uppercase tracking-[0.18em] text-[#C9AD72]">
                      SANCTUM // LATVERIA LAB
                    </div>
                  </div>
                </div>
              </div>
            </aside>
          )}
        </div>

        {/* ==================================================================
         * SUBTLE TRANSLUCENT BOTTOM STATUS STRIP (Honest Real Telemetry)
         * ================================================================ */}
        <footer className="doom-mono flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#050d0b]/68 px-4 py-1.5 text-[9.5px] text-slate-300/80 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-emerald-100">
              <span className={`h-1.5 w-1.5 rounded-full ${hasKey ? 'bg-[#20B879]' : 'bg-amber-400'}`} />
              {hasKey ? `GEMINI LIVE (${geminiConfig.model})` : 'MOTEUR LOCAL ACTIF · BYOK DISPONIBLE'}
            </span>
            <span>MODULE: {activeToolMeta[studioMode].code}</span>
            <span>PROJET: {currentSparkProject.name}</span>
            <span>
              ISO: {currentSparkProject.solids.length}S / {currentSparkProject.joints.length}L (m={currentProjectAnalysis.m}, h={currentProjectAnalysis.h})
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span>HIST: {history.length + taskHistory.length}</span>
            <span className="text-amber-300/90">SI-STUDIO · SI-Spark · Développement de RYAD YAZIDI</span>
          </div>
        </footer>
      </div>
    </DoomSparkBackdrop>
  );
};
