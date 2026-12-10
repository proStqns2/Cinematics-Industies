import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Youtube,
  ExternalLink,
  Sparkles,
  Download,
  Copy,
  Check,
  Plus,
  Trash2,
  AlertTriangle,
  ShieldCheck,
  CheckCircle2,
  Clock,
  ChevronRight,
  ChevronDown,
  Cpu,
  Database,
  Code2,
  Scale,
  Calculator,
  BookOpen,
  X,
  Upload,
  Loader2,
  Info,
  Sliders,
  Box,
  Layers,
  Network,
} from 'lucide-react';
import type { GeminiConfig, MechaProject } from '../../types/mecha';
import type { TelemetryEmitter } from '../../engine/geminiOrchestrator';
import type {
  SDEndpoint,
  SDScalingCategory,
  SDScalingItem,
  SDTradeoff,
  SystemDesignBlueprint,
} from '../../types/systemDesign';
import {
  COURSE_AUTHOR,
  COURSE_TITLE,
  COURSE_VIDEO_ID,
  COURSE_VIDEO_URL,
  FRAMEWORK_STEPS,
  INTERVIEW_FORMATS,
  PRESET_SPOTIFY,
  SYSTEM_DESIGN_PRESETS,
  VIDEO_CHAPTERS,
  buildIoTDigitalTwinBlueprint,
  cloneBlueprint,
} from '../../data/systemDesignPresets';
import {
  auditSystemDesign,
  computeCapacityMetrics,
  formatBandwidthMbps,
  formatCompact,
  formatStorageTb,
  generateCustomSystemDesign,
  generateSystemDesignMarkdown,
  generateSystemDesignMermaid,
} from '../../engine/systemDesignEngine';
import { SystemDesignCanvas } from '../system-design/SystemDesignCanvas';
import { SystemDesign3DStudio, type Sim3DId } from '../system-design/SystemDesign3DStudio';
import {
  SystemDesignVisualStudio,
  createBlankSystemDesignBlueprint,
} from '../system-design/SystemDesignVisualStudio';
import { SystemDesignLive3D } from '../system-design/SystemDesignLive3D';
import { DatabaseCatalogBar } from '../system-design/DatabaseCatalogBar';
import { EraserAndLangGraphStudio } from '../system-design/EraserAndLangGraphStudio';
import { MathFormula } from '../../utils/mathLatex';
import { WorkspaceCommandHeader } from '../../extensions/design-system/WorkspaceCommandHeader';

const STORAGE_KEY = 'mecha_core_sd_blueprint_v1';

const METHOD_BADGE: Record<SDEndpoint['method'], string> = {
  GET: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
  POST: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  PUT: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  PATCH: 'bg-violet-500/15 text-violet-300 border-violet-500/40',
  DELETE: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
  WS: 'bg-teal-500/20 text-teal-200 border-teal-400/50',
};

const SCALING_CAT_LABEL: Record<SDScalingCategory, string> = {
  spof: 'SPOF & Redondance',
  concurrency: 'Concurrence / Locks',
  sharding: 'Sharding & Cache',
  observability: 'Observabilité',
  security: 'Sécurité / E2EE',
  rollout: 'Feature Flags',
};

interface SystemDesignWorkshopProps {
  project: MechaProject;
  geminiConfig: GeminiConfig;
  onLog?: TelemetryEmitter;
  onToast?: (message: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
  onOpenGeminiModal?: () => void;
}

function downloadBlob(content: string | Blob, filename: string, mime = 'text/plain;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function formatTimer(totalSeconds: number): string {
  const abs = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(abs / 60);
  const s = abs % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const SystemDesignWorkshop: React.FC<SystemDesignWorkshopProps> = ({
  project,
  geminiConfig,
  onLog,
  onToast,
  onOpenGeminiModal,
}) => {
  const [blueprint, setBlueprint] = useState<SystemDesignBlueprint>(() => {
    try {
      if (typeof window !== 'undefined') {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as SystemDesignBlueprint;
          if (parsed && Array.isArray(parsed.nodes) && parsed.capacity) {
            return parsed;
          }
        }
      }
    } catch {
      // ignore invalid storage
    }
    return cloneBlueprint(PRESET_SPOTIFY);
  });

  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4 | 5>(2);
  const [canvasDim, setCanvasDim] = useState<'flow2d' | 'live3d' | '2d' | '3d' | 'eraser'>('flow2d');
  const [activeSim3D, setActiveSim3D] = useState<Sim3DId>('sim1');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Sync automatically if SI-SPARK sends a newly generated System Design blueprint
  useEffect(() => {
    const onExternalBlueprint = (ev: Event) => {
      const detail = (ev as CustomEvent<{ blueprint: SystemDesignBlueprint; dim?: 'flow2d' | 'live3d' }>).detail;
      if (detail?.blueprint?.nodes) {
        setBlueprint(detail.blueprint);
        setActiveStep(2);
        if (detail.dim) setCanvasDim(detail.dim);
        setSelectedNodeId(null);
      }
    };
    window.addEventListener('si:load-sd-blueprint', onExternalBlueprint);
    return () => window.removeEventListener('si:load-sd-blueprint', onExternalBlueprint);
  }, []);

  // Interview Timer (45 / 60 min from video framework)
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  // YouTube Course Drawer
  const [videoOpen, setVideoOpen] = useState(false);
  const [videoStartSec, setVideoStartSec] = useState<number>(PRESET_SPOTIFY.videoStartSec);
  const [videoFilter, setVideoFilter] = useState<'all' | 'framework' | 'spotify' | 'booking' | 'whatsapp'>('all');

  // AI Custom System Generator Modal
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  // Export Menu & Clipboard feedback
  const [exportOpen, setExportOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedEndpointId, setExpandedEndpointId] = useState<string | null>(null);

  // Inline quick-add states
  const [newFuncReq, setNewFuncReq] = useState('');
  const [newOutScope, setNewOutScope] = useState('');
  const [newExtension, setNewExtension] = useState('');
  const [newEpMethod, setNewEpMethod] = useState<SDEndpoint['method']>('GET');
  const [newEpPath, setNewEpPath] = useState('');
  const [newEpSummary, setNewEpSummary] = useState('');
  const [newEpIdemp, setNewEpIdemp] = useState(true);
  const [showMermaidPreview, setShowMermaidPreview] = useState(false);
  const [newTradeTopic, setNewTradeTopic] = useState('');
  const [newTradeChosen, setNewTradeChosen] = useState('');
  const [newTradeRejected, setNewTradeRejected] = useState('');
  const [newTradeSacrificed, setNewTradeSacrificed] = useState('');
  const [newScaleTitle, setNewScaleTitle] = useState('');
  const [newScaleMitigation, setNewScaleMitigation] = useState('');
  const [newScaleCat, setNewScaleCat] = useState<SDScalingCategory>('spof');

  const canvasSvgRef = useRef<SVGSVGElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  // Persist blueprint edits quietly
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(blueprint));
    } catch {
      // ignore quota
    }
  }, [blueprint]);

  // Interview timer tick
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const metrics = useMemo(() => computeCapacityMetrics(blueprint.capacity), [blueprint.capacity]);
  const audit = useMemo(
    () => auditSystemDesign(blueprint, metrics, elapsedSec > 0 ? elapsedSec / 60 : undefined),
    [blueprint, metrics, elapsedSec]
  );

  const budgetTotalSec = blueprint.interviewDurationMin * 60;
  const remainingSec = Math.max(0, budgetTotalSec - elapsedSec);
  const timerPct = Math.min(100, (elapsedSec / budgetTotalSec) * 100);

  const jumpToVideo = (sec: number, openDrawer = true) => {
    setVideoStartSec(sec);
    if (openDrawer) setVideoOpen(true);
  };

  const loadPreset = (preset: SystemDesignBlueprint) => {
    setBlueprint(cloneBlueprint(preset));
    setSelectedNodeId(null);
    setVideoStartSec(preset.videoStartSec);
    onToast?.(`Modèle chargé : ${preset.name}`, 'info');
    onLog?.('SYSML', 'info', `System Design chargé : ${preset.name}`);
  };

  const loadIoTBridge = () => {
    const bp = buildIoTDigitalTwinBlueprint(project);
    setBlueprint(bp);
    setSelectedNodeId(null);
    onToast?.(`Pont IoT / Cloud généré depuis « ${project.name} » !`, 'success');
    onLog?.('LABO', 'success', `Jumeau Numérique System Design dérivé de ${project.name}`);
  };

  const handleAutoFixSpofs = () => {
    const spofSet = new Set(audit.spofNodeIds);
    setBlueprint((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (spofSet.has(n.id) ? { ...n, replicas: Math.max(2, n.replicas) } : n)),
    }));
    onToast?.(`${audit.spofNodeIds.length} SPOF corrigé(s) → redondance Multi-AZ (×2 min).`, 'success');
  };

  const handleGenerateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim() || aiBusy) return;
    setAiBusy(true);
    try {
      const { blueprint: generated, mode } = await generateCustomSystemDesign(aiPrompt, geminiConfig, onLog);
      setBlueprint(generated);
      setActiveStep(2);
      setAiModalOpen(false);
      setAiPrompt('');
      onToast?.(
        mode === 'gemini'
          ? `Système « ${generated.name} » généré par Gemini !`
          : `Gabarit « ${generated.name} » généré en mode local (ajoutez une clé Gemini pour un design IA sur-mesure).`,
        mode === 'gemini' ? 'success' : 'info'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur génération IA';
      onToast?.(msg, 'error');
    } finally {
      setAiBusy(false);
    }
  };

  const copyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      onToast?.(`${label} copié dans le presse-papiers`, 'success');
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      onToast?.('Copie refusée par le navigateur', 'warning');
    }
  };

  const exportSvg = () => {
    const svg = canvasSvgRef.current;
    if (!svg) {
      setActiveStep(2);
      onToast?.('Ouvrez l’étape 2 (Architecture HLD) pour exporter le SVG.', 'warning');
      return;
    }
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const serialized = new XMLSerializer().serializeToString(clone);
    downloadBlob(serialized, `${blueprint.id}-hld.svg`, 'image/svg+xml;charset=utf-8');
    setExportOpen(false);
    onToast?.('Schéma HLD exporté en SVG HD.', 'success');
  };

  const exportPng4k = () => {
    const svg = canvasSvgRef.current;
    if (!svg) {
      setActiveStep(2);
      onToast?.('Ouvrez l’étape 2 (Architecture HLD) pour exporter le PNG 4K.', 'warning');
      return;
    }
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', '3270');
    clone.setAttribute('height', '1404');
    const serialized = new XMLSerializer().serializeToString(clone);
    const svgUrl = URL.createObjectURL(new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 3270;
      canvas.height = 1404;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#060a12';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          if (blob) downloadBlob(blob, `${blueprint.id}-hld-4k.png`, 'image/png');
          URL.revokeObjectURL(svgUrl);
        }, 'image/png');
      }
    };
    img.src = svgUrl;
    setExportOpen(false);
    onToast?.('Export PNG 4K généré.', 'success');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as SystemDesignBlueprint;
        if (!parsed.nodes || !parsed.capacity) throw new Error('Format JSON invalide');
        setBlueprint(parsed);
        onToast?.(`Blueprint importé : ${parsed.name}`, 'success');
      } catch {
        onToast?.('Fichier .sysdesign.json invalide', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const filteredChapters = useMemo(() => {
    if (videoFilter === 'all') return VIDEO_CHAPTERS;
    return VIDEO_CHAPTERS.filter((c) => c.section === videoFilter);
  }, [videoFilter]);

  const mermaidCode = useMemo(() => generateSystemDesignMermaid(blueprint), [blueprint]);

  return (
    <div className="sd-architecture-command-center mx-auto w-full max-w-[1800px] space-y-4 pb-8">
      <WorkspaceCommandHeader
        kind="architecture"
        Icon={Network}
        index="03"
        eyebrow="SYSTEMS DESIGN · ARCHITECTURE REVIEW"
        title={blueprint.name}
        description={`${blueprint.domainTag} · Architecture, interfaces, dépendances et capacité système`}
        status={audit.status === 'IN SYNC' ? 'ARCHITECTURE IN SYNC' : 'REVIEW REQUIRED'}
        metrics={[
          { label: 'Composants', value: blueprint.nodes.length },
          { label: 'Relations', value: blueprint.edges.length + blueprint.flows.length },
          { label: 'Audit', value: `${audit.overallScore}/100` },
        ]}
      >
        <button
          type="button"
          onClick={() => setActiveStep(5)}
          className="eng-action eng-action--architecture-secondary"
        >
          <ShieldCheck aria-hidden="true" /> Examiner l’architecture
        </button>
        <button
          type="button"
          onClick={() => {
            setBlueprint(createBlankSystemDesignBlueprint('Nouvelle architecture'));
            setCanvasDim('flow2d');
            setActiveStep(2);
            setSelectedNodeId(null);
            onToast?.('Nouveau canvas d’architecture prêt.', 'info');
          }}
          className="eng-action eng-action--architecture-quiet"
        >
          <Plus aria-hidden="true" /> Nouveau
        </button>
        <button
          type="button"
          onClick={() => setAiModalOpen(true)}
          className="eng-action eng-action--architecture-primary"
        >
          <Sparkles aria-hidden="true" /> Générer
        </button>
      </WorkspaceCommandHeader>
      {/* ====================================================================
       * TOP HUD STUDIO BAR — Presets, Interview Timer, Score Pill & Video
       * ================================================================== */}
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/75 p-3.5 backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Title + Preset switcher */}
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                ATELIER 06 · SYSTEM DESIGN
              </span>
              <span className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                {blueprint.domainTag}
              </span>
              <button
                type="button"
                onClick={() => jumpToVideo(blueprint.videoStartSec)}
                className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] text-rose-300 transition hover:bg-rose-500/20"
                title="Ouvrir le passage correspondant du cours freeCodeCamp"
              >
                <Youtube className="h-3 w-3" />
                {blueprint.sourceLabel}
              </button>
            </div>
            <h1 className="truncate text-lg font-bold tracking-tight text-white sm:text-xl">
              {blueprint.name}
            </h1>
          </div>

          {/* Right Controls: Timer, Senior Score, Video Drawer, AI Gen, Export */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Interview Timer (45/60 min pacing from course) */}
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/80 px-2.5 py-1.5">
              <Clock className={`h-3.5 w-3.5 ${timerRunning ? 'text-cyan-400' : 'text-slate-400'}`} />
              <span className="font-mono text-xs font-bold text-white" title="Temps restant (entretien simulé)">
                {formatTimer(remainingSec)}
              </span>
              <button
                type="button"
                onClick={() =>
                  setBlueprint((p) => ({
                    ...p,
                    interviewDurationMin: p.interviewDurationMin === 60 ? 45 : 60,
                  }))
                }
                className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 hover:bg-slate-700"
                title="Basculer budget 45 / 60 min"
              >
                /{blueprint.interviewDurationMin}m
              </button>
              <button
                type="button"
                onClick={() => setTimerRunning((v) => !v)}
                className="rounded p-1 text-cyan-300 hover:bg-slate-800"
                title={timerRunning ? 'Mettre en pause' : 'Démarrer le chrono d’entretien'}
              >
                {timerRunning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              </button>
              {elapsedSec > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setElapsedSec(0);
                  }}
                  className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  title="Réinitialiser le chrono"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* Live Senior Score Pill */}
            <button
              type="button"
              onClick={() => setActiveStep(5)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[11px] font-bold transition ${
                audit.status === 'IN SYNC'
                  ? 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/50'
                  : 'border-amber-500/45 bg-amber-950/60 text-amber-300 hover:bg-amber-900/50'
              }`}
              title="Score global basé sur les 5 dimensions senior du cours"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  audit.status === 'IN SYNC' ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-amber-400'
                }`}
              />
              {audit.overallScore}/100 · {audit.level}
            </button>

            {/* 2D HLD / 3D WebGL Option Toggle */}
            <div className="inline-flex items-center rounded-xl border border-cyan-500/35 bg-slate-950/80 p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setCanvasDim('2d')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition ${
                  canvasDim === '2d'
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                2D
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveStep(2);
                  setCanvasDim('3d');
                  if (blueprint.id === 'sd-web-foundations') setActiveSim3D('sim4');
                  else if (blueprint.id === 'sd-data-warehouse') setActiveSim3D('sim5');
                }}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition ${
                  canvasDim === '3d'
                    ? 'bg-gradient-to-r from-[#00F5D4] to-sky-400 font-bold text-slate-950 shadow-[0_0_16px_-3px_rgba(0,245,212,0.6)]'
                    : 'text-slate-300 hover:text-[#00F5D4]'
                }`}
                title="Ouvrir les 5 simulations interactives WebGL 3D (Three.js)"
              >
                <Box className="h-3.5 w-3.5" />
                3D
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveStep(2);
                  setCanvasDim('eraser');
                }}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 transition cursor-pointer ${
                  canvasDim === 'eraser'
                    ? 'bg-emerald-500/25 font-bold text-emerald-200'
                    : 'text-slate-300 hover:text-emerald-300'
                }`}
                title="Ouvrir Eraser Studio (Document | Both | Canvas) & LangGraph StateGraph"
              >
                DSL
              </button>
            </div>

            {/* Video Course Toggle */}
            <button
              type="button"
              onClick={() => setVideoOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                videoOpen
                  ? 'border-rose-400/60 bg-rose-500/20 text-rose-200'
                  : 'border-slate-700 bg-slate-800/80 text-slate-200 hover:border-rose-400/50 hover:text-white'
              }`}
            >
              <Youtube className="h-3.5 w-3.5 text-rose-400" />
              Cours Vidéo
            </button>

            {/* Generate Custom System */}
            <button
              type="button"
              onClick={() => setAiModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/45 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Nouveau système
            </button>

            {/* Export Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setExportOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:text-white"
              >
                <Download className="h-3.5 w-3.5" />
                Exporter
                <ChevronDown className="h-3 w-3 opacity-70" />
              </button>
              {exportOpen && (
                <div
                  className="absolute right-0 z-40 mt-1.5 w-56 rounded-xl border border-slate-700 bg-slate-900 p-1.5 shadow-2xl"
                  onMouseLeave={() => setExportOpen(false)}
                >
                  <button
                    type="button"
                    onClick={exportSvg}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
                  >
                    <span>Schéma HLD (SVG HD)</span>
                    <span className="font-mono text-[10px] text-cyan-400">.svg</span>
                  </button>
                  <button
                    type="button"
                    onClick={exportPng4k}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
                  >
                    <span>Schéma HLD (PNG 4K)</span>
                    <span className="font-mono text-[10px] text-cyan-400">.png</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadBlob(mermaidCode, `${blueprint.id}.mmd`);
                      setExportOpen(false);
                      onToast?.('Code Mermaid exporté (.mmd).', 'success');
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
                  >
                    <span>Diagramme Mermaid + ERD</span>
                    <span className="font-mono text-[10px] text-violet-400">.mmd</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadBlob(generateSystemDesignMarkdown(blueprint, metrics, audit), `${blueprint.id}-adr.md`, 'text/markdown;charset=utf-8');
                      setExportOpen(false);
                      onToast?.('Dossier ADR Markdown exporté.', 'success');
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
                  >
                    <span>Dossier complet ADR</span>
                    <span className="font-mono text-[10px] text-emerald-400">.md</span>
                  </button>
                  <div className="my-1 border-t border-slate-800" />
                  <button
                    type="button"
                    onClick={() => {
                      downloadBlob(JSON.stringify(blueprint, null, 2), `${blueprint.id}.sysdesign.json`, 'application/json');
                      setExportOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
                  >
                    <span>Sauvegarde Blueprint</span>
                    <span className="font-mono text-[10px] text-amber-400">.json</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      importInputRef.current?.click();
                      setExportOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-slate-300 hover:bg-slate-800"
                  >
                    <Upload className="h-3.5 w-3.5 text-slate-400" />
                    Importer .sysdesign.json
                  </button>
                </div>
              )}
              <input
                ref={importInputRef}
                type="file"
                accept=".json"
                onChange={handleImportJson}
                className="hidden"
              />
            </div>
          </div>
        </div>

        {/* Preset Strip: 3 Video Case Studies + IoT Bridge + Blank Starter */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2.5">
          <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-slate-500">
            Études du cours :
          </span>
          {SYSTEM_DESIGN_PRESETS.map((p) => {
            const active = blueprint.id === p.id;
            const shortName =
              p.id === 'sd-spotify'
                ? '1. Spotify (Audio)'
                : p.id === 'sd-booking'
                  ? '2. Booking.com (Hôtels)'
                  : p.id === 'sd-whatsapp'
                    ? '3. WhatsApp (E2EE)'
                    : p.id === 'sd-web-foundations'
                      ? '4. Web Scalable ★'
                      : p.id === 'sd-data-warehouse'
                        ? '5. Data Warehouse ★'
                        : 'Vierge (4 Blocs)';
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  loadPreset(p);
                  if (p.id === 'sd-web-foundations') setActiveSim3D('sim4');
                  else if (p.id === 'sd-data-warehouse') setActiveSim3D('sim5');
                }}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'border-cyan-400/70 bg-cyan-500/15 text-cyan-200 shadow-sm'
                    : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-600 hover:text-slate-100'
                }`}
              >
                {shortName}
              </button>
            );
          })}
          <button
            type="button"
            onClick={loadIoTBridge}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
              blueprint.id.startsWith('sd-iot-')
                ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200'
                : 'border-emerald-500/30 bg-emerald-950/30 text-emerald-300/90 hover:border-emerald-400/60 hover:bg-emerald-500/15'
            }`}
            title="Dérive une architecture cloud / jumeau numérique à partir du système mécanique actuellement ouvert"
          >
            <Cpu className="h-3.5 w-3.5" />
            Pont IoT · {project.name.length > 20 ? `${project.name.slice(0, 19)}…` : project.name}
          </button>
        </div>

        {/* Thin Timer Progress Bar (visible when running or started) */}
        {elapsedSec > 0 && (
          <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full transition-all duration-500 ${
                timerPct > 90 ? 'bg-rose-500' : timerPct > 70 ? 'bg-amber-400' : 'bg-cyan-400'
              }`}
              style={{ width: `${timerPct}%` }}
            />
          </div>
        )}
      </div>

      {/* ====================================================================
       * 5-STEP FRAMEWORK STEPPER (Hayk Simonyan / freeCodeCamp 0:09:14)
       * ================================================================== */}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
        {FRAMEWORK_STEPS.map((st) => {
          const isActive = activeStep === st.step;
          const stepIssues = audit.findings.filter((f) => f.step === st.step && f.severity === 'error').length;
          return (
            <button
              key={st.step}
              type="button"
              onClick={() => setActiveStep(st.step)}
              className={`group flex flex-col items-start rounded-xl border px-3 py-2 text-left transition ${
                isActive
                  ? 'border-cyan-400/70 bg-gradient-to-br from-cyan-500/15 to-slate-900/90 text-white shadow-lg shadow-cyan-950/30'
                  : 'border-slate-800 bg-slate-900/50 text-slate-400 hover:border-slate-700 hover:text-slate-200'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-1">
                <span className={`font-mono text-[10px] font-bold ${isActive ? 'text-cyan-300' : 'text-slate-500'}`}>
                  ÉTAPE 0{st.step}
                </span>
                <div className="flex items-center gap-1">
                  {stepIssues > 0 && (
                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500/25 px-1 font-mono text-[9px] font-bold text-rose-300">
                      {stepIssues}
                    </span>
                  )}
                  <span className="font-mono text-[9px] text-slate-500">{st.budgetLabel}</span>
                </div>
              </div>
              <span className="mt-0.5 text-xs font-semibold">{st.short}</span>
            </button>
          );
        })}
      </div>

      {/* ====================================================================
       * MAIN CONTENT + OPTIONAL DOCKED YOUTUBE COURSE DRAWER
       * ================================================================== */}
      <div className={`grid grid-cols-1 gap-4 ${videoOpen ? '2xl:grid-cols-12' : ''}`}>
        <div className={videoOpen ? '2xl:col-span-8' : ''}>
          {/* ----------------------------------------------------------------
           * STEP 1 — CLARIFY REQUIREMENTS & CAPACITY MATH (5–10 min)
           * -------------------------------------------------------------- */}
          {activeStep === 1 && (
            <div className="space-y-4">
              {/* Prompt & Users */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-white">1. Clarifier le problème & fixer le périmètre</h2>
                    <p className="text-xs text-slate-400">
                      Règle d’or du cours : ne jamais dessiner l’architecture sans valider cas d’usage, hors-scope et cibles NFR.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => jumpToVideo(554)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 font-mono text-[10px] text-rose-300 hover:bg-rose-500/20"
                  >
                    <Youtube className="h-3 w-3" /> 0:09:14 · Voir cours
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  <label className="space-y-1">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Énoncé / Objectif système</span>
                    <textarea
                      rows={2}
                      value={blueprint.prompt}
                      onChange={(e) => setBlueprint((p) => ({ ...p, prompt: e.target.value }))}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-slate-100 outline-none focus:border-cyan-400"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Utilisateurs & plateformes cibles</span>
                    <textarea
                      rows={2}
                      value={blueprint.usersAndPlatforms}
                      onChange={(e) => setBlueprint((p) => ({ ...p, usersAndPlatforms: e.target.value }))}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-slate-100 outline-none focus:border-cyan-400"
                    />
                  </label>
                </div>
              </div>

              {/* Functional + Out-of-Scope + Non-Functional */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Functional */}
                <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                      Exigences Fonctionnelles ({blueprint.functionalReqs.length})
                    </h3>
                  </div>
                  <div className="space-y-1.5">
                    {blueprint.functionalReqs.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-2.5 py-2 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={r.done}
                          onChange={() =>
                            setBlueprint((p) => ({
                              ...p,
                              functionalReqs: p.functionalReqs.map((x) =>
                                x.id === r.id ? { ...x, done: !x.done } : x
                              ),
                            }))
                          }
                          className="mt-0.5 accent-cyan-400"
                        />
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-bold text-cyan-300">
                          {r.priority}
                        </span>
                        <span className={`flex-1 leading-relaxed ${r.done ? 'text-slate-200' : 'text-slate-400'}`}>
                          {r.text}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setBlueprint((p) => ({
                              ...p,
                              functionalReqs: p.functionalReqs.filter((x) => x.id !== r.id),
                            }))
                          }
                          className="text-slate-600 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newFuncReq.trim()) return;
                      setBlueprint((p) => ({
                        ...p,
                        functionalReqs: [
                          ...p.functionalReqs,
                          { id: `FR-${p.functionalReqs.length + 1}`, text: newFuncReq.trim(), priority: 'P1', done: true },
                        ],
                      }));
                      setNewFuncReq('');
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      value={newFuncReq}
                      onChange={(e) => setNewFuncReq(e.target.value)}
                      placeholder="Ajouter une exigence fonctionnelle…"
                      className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-cyan-500/20 px-2.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </form>
                </div>

                {/* Out of Scope */}
                <div className="space-y-3 rounded-2xl border border-amber-500/25 bg-slate-900/70 p-4 lg:col-span-3">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                      Hors-Scope Explicite
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-400">Signal fort d’un ingénieur senior.</p>
                  </div>
                  <div className="space-y-1.5">
                    {blueprint.outOfScope.map((item, idx) => (
                      <div
                        key={idx}
                        className="flex items-start justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-2.5 py-2 text-xs text-slate-300"
                      >
                        <span>✕ {item}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setBlueprint((p) => ({
                              ...p,
                              outOfScope: p.outOfScope.filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-slate-600 hover:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newOutScope.trim()) return;
                      setBlueprint((p) => ({ ...p, outOfScope: [...p.outOfScope, newOutScope.trim()] }));
                      setNewOutScope('');
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      value={newOutScope}
                      onChange={(e) => setNewOutScope(e.target.value)}
                      placeholder="Exclure un sujet…"
                      className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-amber-500/20 px-2.5 py-1.5 text-xs text-amber-200 hover:bg-amber-500/30"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </form>
                </div>

                {/* Non-Functional Targets + Checkpoint */}
                <div className="space-y-2.5 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-violet-300">
                    Cibles Non-Fonctionnelles (NFR)
                  </h3>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="space-y-1">
                      <span className="text-[10px] text-slate-400">Disponibilité SLA</span>
                      <input
                        value={blueprint.nonFunctional.availabilitySla}
                        onChange={(e) =>
                          setBlueprint((p) => ({ ...p, nonFunctional: { ...p.nonFunctional, availabilitySla: e.target.value } }))
                        }
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-slate-400">Latence p99 (ms)</span>
                      <input
                        type="number"
                        value={blueprint.nonFunctional.latencyP99Ms}
                        onChange={(e) =>
                          setBlueprint((p) => ({
                            ...p,
                            nonFunctional: { ...p.nonFunctional, latencyP99Ms: Math.max(1, Number(e.target.value) || 100) },
                          }))
                        }
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-xs text-cyan-200 outline-none"
                      />
                    </label>
                  </div>
                  <label className="block space-y-1 text-xs">
                    <span className="text-[10px] text-slate-400">Modèle de cohérence</span>
                    <input
                      value={blueprint.nonFunctional.consistencyModel}
                      onChange={(e) =>
                        setBlueprint((p) => ({ ...p, nonFunctional: { ...p.nonFunctional, consistencyModel: e.target.value } }))
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200 outline-none"
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="text-[10px] text-slate-400">Style d’architecture</span>
                    <select
                      value={blueprint.nonFunctional.architectureStyle}
                      onChange={(e) =>
                        setBlueprint((p) => ({
                          ...p,
                          nonFunctional: {
                            ...p.nonFunctional,
                            architectureStyle: e.target.value as SystemDesignBlueprint['nonFunctional']['architectureStyle'],
                          },
                        }))
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none"
                    >
                      <option value="Monolithe Modulaire">Monolithe Modulaire</option>
                      <option value="Microservices Pragmatiques">Microservices Pragmatiques (BDD partagée ACID)</option>
                      <option value="Microservices Complets">Microservices Complets</option>
                      <option value="Event-Driven">Event-Driven (Asynchrone / Streaming)</option>
                    </select>
                  </label>

                  {/* Interviewer Check-in Box */}
                  <button
                    type="button"
                    onClick={() =>
                      setBlueprint((p) => ({
                        ...p,
                        nonFunctional: {
                          ...p.nonFunctional,
                          checkpointValidated: !p.nonFunctional.checkpointValidated,
                        },
                      }))
                    }
                    className={`mt-1 flex w-full items-start gap-2 rounded-xl border p-2.5 text-left text-[11px] transition ${
                      blueprint.nonFunctional.checkpointValidated
                        ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200'
                        : 'border-slate-700 bg-slate-950/70 text-slate-400 hover:border-cyan-400/50'
                    }`}
                  >
                    <CheckCircle2
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        blueprint.nonFunctional.checkpointValidated ? 'text-emerald-400' : 'text-slate-600'
                      }`}
                    />
                    <div>
                      <div className="font-semibold">Check-in Interviewer</div>
                      <p className="mt-0.5 opacity-90">{blueprint.nonFunctional.checkpointQuestion}</p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Back-of-the-Envelope Capacity Calculator */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Calculator className="h-4 w-4 text-cyan-400" />
                    <h3 className="text-sm font-bold text-white">
                      Calculateur de Capacité (Back-of-the-Envelope)
                    </h3>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-1 text-[11px] text-cyan-200">
                    <MathFormula latex={String.raw`\text{QPS}_{\text{pic}} = \frac{\text{DAU} \times a}{86\,400} \times k_{\text{pic}}`} />
                  </div>
                </div>

                {/* Live KPI Row */}
                <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                  {[
                    { label: 'QPS Moyen', val: `${formatCompact(metrics.avgQps)}/s`, sub: `${formatCompact(metrics.readQps)} R · ${formatCompact(metrics.writeQps)} W`, color: 'text-cyan-300' },
                    { label: `QPS Pic (×${blueprint.capacity.peakMultiplier})`, val: `${formatCompact(metrics.peakQps)}/s`, sub: `Origin DB: ${formatCompact(metrics.originReadQps)} R/s`, color: 'text-amber-300' },
                    { label: 'Stockage / Jour', val: formatStorageTb(metrics.totalDailyStorageTb), sub: `Meta ${metrics.dailyMetadataGb.toFixed(1)} Go`, color: 'text-emerald-300' },
                    { label: `Total ${blueprint.capacity.retentionYears}a (×${blueprint.capacity.replicationFactor})`, val: formatStorageTb(metrics.retentionReplicatedTb), sub: `Brut ${formatStorageTb(metrics.retentionRawTb)}`, color: 'text-violet-300' },
                    { label: 'Débit Réseau Out', val: formatBandwidthMbps(metrics.egressMbps), sub: `In ${formatBandwidthMbps(metrics.ingressMbps)}`, color: 'text-sky-300' },
                    { label: 'Cluster Estimé', val: `${metrics.estimatedApiServers} API`, sub: `${metrics.estimatedDbShards} shards · ~${metrics.cacheRamGb.toFixed(0)} Go RAM`, color: 'text-rose-300' },
                  ].map((kpi) => (
                    <div key={kpi.label} className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                      <div className="font-mono text-[9px] uppercase tracking-wider text-slate-400">{kpi.label}</div>
                      <div className={`mt-1 font-mono text-base font-extrabold ${kpi.color}`}>{kpi.val}</div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-slate-500">{kpi.sub}</div>
                    </div>
                  ))}
                </div>

                {/* Parameter Inputs */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {[
                    { key: 'dau', label: 'DAU (actifs/j)', step: 100_000, min: 1000 },
                    { key: 'actionsPerUserPerDay', label: 'Actions / user / j', step: 5, min: 1 },
                    { key: 'readToWriteRatio', label: 'Ratio Read : Write', step: 1, min: 0.1 },
                    { key: 'peakMultiplier', label: 'Facteur Pic (×)', step: 0.5, min: 1 },
                    { key: 'avgPayloadKb', label: 'Payload moyen (Ko)', step: 1, min: 0.2 },
                    { key: 'cacheHitRatioPct', label: 'Cache Hit (%)', step: 5, min: 0 },
                    { key: 'mediaWritePct', label: '% écritures média', step: 0.5, min: 0 },
                    { key: 'avgMediaMb', label: 'Taille média (Mo)', step: 1, min: 0 },
                    { key: 'retentionYears', label: 'Rétention (ans)', step: 0.1, min: 0.1 },
                    { key: 'replicationFactor', label: 'Réplication (×)', step: 1, min: 1 },
                    { key: 'hotSetPct', label: 'Hot Set Cache (%)', step: 5, min: 5 },
                    { key: 'qpsPerServer', label: 'QPS / serveur API', step: 250, min: 100 },
                  ].map((field) => (
                    <label key={field.key} className="space-y-1">
                      <span className="flex items-center gap-1 text-[10px] text-slate-400">
                        <Sliders className="h-2.5 w-2.5 text-slate-500" />
                        {field.label}
                      </span>
                      <input
                        type="number"
                        step={field.step}
                        min={field.min}
                        value={blueprint.capacity[field.key as keyof typeof blueprint.capacity]}
                        onChange={(e) =>
                          setBlueprint((p) => ({
                            ...p,
                            capacity: {
                              ...p.capacity,
                              [field.key]: Number(e.target.value) || 0,
                            },
                          }))
                        }
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-cyan-400"
                      />
                    </label>
                  ))}
                </div>

                {/* Auto-derived architectural alerts */}
                {metrics.alerts.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    {metrics.alerts.map((al, i) => (
                      <div
                        key={i}
                        className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs ${
                          al.severity === 'critical'
                            ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                            : al.severity === 'warn'
                              ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                              : 'border-cyan-500/30 bg-cyan-500/10 text-cyan-200'
                        }`}
                      >
                        <Info className="h-3.5 w-3.5 shrink-0" />
                        <span>{al.message}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ----------------------------------------------------------------
           * STEP 2 — HIGH-LEVEL ARCHITECTURE CANVAS (15–20 min)
           * -------------------------------------------------------------- */}
          {activeStep === 2 && (
            <div className="space-y-3">
              {/* Compact live metrics strip right above the canvas */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2">
                  <span className="font-mono text-[10px] text-slate-400">QPS PIC</span>
                  <span className="font-mono text-xs font-bold text-amber-300">{formatCompact(metrics.peakQps)}/s</span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2">
                  <span className="font-mono text-[10px] text-slate-400">STOCKAGE ({blueprint.capacity.retentionYears}a)</span>
                  <span className="font-mono text-xs font-bold text-violet-300">{formatStorageTb(metrics.retentionReplicatedTb)}</span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2">
                  <span className="font-mono text-[10px] text-slate-400">COMPOSANTS</span>
                  <span className="font-mono text-xs font-bold text-cyan-300">
                    {blueprint.nodes.length} blocs · {blueprint.edges.length} flux
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2">
                  <span className="font-mono text-[10px] text-slate-400">SLA / p99</span>
                  <span className="font-mono text-xs font-bold text-emerald-300">≤ {blueprint.nonFunctional.latencyP99Ms} ms</span>
                </div>
              </div>

              {/* V8 10-Database Selector Catalog (5 SQL + 5 NoSQL — image-9.png) */}
              <DatabaseCatalogBar
                existingNodeCount={blueprint.nodes.length}
                onInsertNode={(node, engine) => {
                  setBlueprint((prev) => ({
                    ...prev,
                    nodes: [...prev.nodes, node],
                  }));
                  setSelectedNodeId(node.id);
                  onToast?.(
                    `Base de données « ${engine.name} » (${engine.family}/${engine.capMode}) ajoutée au canvas 2D & 3D !`,
                    'info'
                  );
                }}
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-800 bg-slate-950/80 p-1 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setCanvasDim('flow2d')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                      canvasDim === 'flow2d'
                        ? 'bg-gradient-to-r from-[#00F5D4]/25 to-cyan-500/20 text-white ring-1 ring-[#00F5D4]/60'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5 text-[#00F5D4]" />
                    Studio Créatif 2D (24 blocs)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCanvasDim('live3d')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                      canvasDim === 'live3d'
                        ? 'bg-gradient-to-r from-emerald-400 to-cyan-400 font-bold text-slate-950 shadow-[0_0_20px_-4px_rgba(16,185,129,0.65)]'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-emerald-300'
                    }`}
                  >
                    <Box className="h-3.5 w-3.5" />
                    VOTRE Modèle en 3D WebGL
                  </button>
                  <button
                    type="button"
                    onClick={() => setCanvasDim('2d')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] transition ${
                      canvasDim === '2d'
                        ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/40'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Canvas SVG / Export 4K
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCanvasDim('3d');
                      if (blueprint.id === 'sd-web-foundations') setActiveSim3D('sim4');
                      else if (blueprint.id === 'sd-data-warehouse') setActiveSim3D('sim5');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] transition ${
                      canvasDim === '3d'
                        ? 'bg-violet-500/25 text-violet-200 ring-1 ring-violet-400/50'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    5 Scènes Réf. 3D
                  </button>
                  <button
                    type="button"
                    onClick={() => setCanvasDim('eraser')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] transition cursor-pointer ${
                      canvasDim === 'eraser'
                        ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50 font-bold'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-emerald-200'
                    }`}
                  >
                    Eraser DSL · LangGraph
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setBlueprint(createBlankSystemDesignBlueprint('Mon Architecture'));
                      setCanvasDim('flow2d');
                      setSelectedNodeId(null);
                      onToast?.('Nouveau canvas System Design vierge prêt !', 'info');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-500/12 px-2.5 py-1.5 font-mono text-[10.5px] font-bold text-amber-200 hover:bg-amber-500/25"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Canvas vierge
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1.5 font-mono text-[10.5px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Générer par prompt IA
                  </button>
                </div>
              </div>

              {canvasDim === 'eraser' ? (
                <EraserAndLangGraphStudio
                  blueprint={blueprint}
                  onApplyBlueprintPatch={(updater) => setBlueprint(updater)}
                  onNotify={(msg) => onToast?.(msg, 'info')}
                />
              ) : canvasDim === 'flow2d' ? (
                <SystemDesignVisualStudio
                  blueprint={blueprint}
                  spofNodeIds={audit.spofNodeIds}
                  onChangeBlueprint={setBlueprint}
                  onNotify={(msg) => onToast?.(msg, 'info')}
                />
              ) : canvasDim === 'live3d' ? (
                <SystemDesignLive3D blueprint={blueprint} theme="studio" heightClass="h-[600px]" />
              ) : canvasDim === '3d' ? (
                <SystemDesign3DStudio
                  activeSim={activeSim3D}
                  blueprint={blueprint}
                  onChangeSim={setActiveSim3D}
                  onBackTo2D={() => setCanvasDim('flow2d')}
                  onOpenLinkedPreset={(pid) => {
                    const target = SYSTEM_DESIGN_PRESETS.find((x) => x.id === pid);
                    if (target) loadPreset(target);
                    setCanvasDim('flow2d');
                  }}
                />
              ) : (
                <SystemDesignCanvas
                  svgRef={canvasSvgRef}
                  nodes={blueprint.nodes}
                  edges={blueprint.edges}
                  flows={blueprint.flows}
                  spofNodeIds={audit.spofNodeIds}
                  selectedNodeId={selectedNodeId}
                  onSelectNodeId={setSelectedNodeId}
                  onChangeNodes={(nodes) => setBlueprint((p) => ({ ...p, nodes }))}
                  onChangeEdges={(edges) => setBlueprint((p) => ({ ...p, edges }))}
                  onAutoFixSpofs={handleAutoFixSpofs}
                />
              )}

              {/* Quick note strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-900/50 px-3.5 py-2 text-xs text-slate-300">
                <span>
                  <strong className="text-cyan-300">Note du cours :</strong> {blueprint.notes}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveStep(3)}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-700"
                >
                  Étape suivante : API & Data <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* ----------------------------------------------------------------
           * STEP 3 — API CONTRACTS & DATA MODEL (15–20 min)
           * -------------------------------------------------------------- */}
          {activeStep === 3 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                {/* REST / WS Endpoints */}
                <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 xl:col-span-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Code2 className="h-4 w-4 text-cyan-400" />
                      <h2 className="text-sm font-bold text-white">
                        Contrats API ({blueprint.endpoints.length})
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => jumpToVideo(blueprint.id === 'sd-booking' ? 4262 : blueprint.id === 'sd-whatsapp' ? 7624 : 2123)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] text-rose-300 hover:bg-rose-500/20"
                    >
                      <Youtube className="h-3 w-3" /> API & Idempotence
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {blueprint.endpoints.map((ep) => {
                      const isOpen = expandedEndpointId === ep.id;
                      const hasSample = Boolean(ep.requestSample || ep.responseSample);
                      return (
                        <div
                          key={ep.id}
                          className="rounded-xl border border-slate-800 bg-slate-950/75 transition hover:border-slate-700"
                        >
                          <div
                            className={`flex flex-wrap items-center gap-2 px-3 py-2 text-xs ${hasSample ? 'cursor-pointer' : ''}`}
                            onClick={() => hasSample && setExpandedEndpointId(isOpen ? null : ep.id)}
                          >
                            <span
                              className={`inline-flex w-14 shrink-0 justify-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${METHOD_BADGE[ep.method]}`}
                            >
                              {ep.method}
                            </span>
                            <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-100">
                              {ep.path}
                            </code>
                            {ep.idempotent && (
                              <span
                                className="rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] text-emerald-300"
                                title="Sûr en cas de retry réseau"
                              >
                                IDEMP
                              </span>
                            )}
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] text-slate-400">
                              {ep.auth}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setBlueprint((p) => ({
                                  ...p,
                                  endpoints: p.endpoints.filter((x) => x.id !== ep.id),
                                }));
                              }}
                              className="text-slate-600 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/60 px-3 py-1.5 text-[11px] text-slate-400">
                            <span>{ep.summary}</span>
                            <div className="flex items-center gap-2 font-mono text-[9px] text-slate-500">
                              {ep.pagination && <span>page: {ep.pagination}</span>}
                              {ep.rateLimit && <span>limit: {ep.rateLimit}</span>}
                            </div>
                          </div>
                          {isOpen && hasSample && (
                            <div className="space-y-1.5 border-t border-slate-800 bg-[#05080f] p-2.5 font-mono text-[10px]">
                              {ep.requestSample && (
                                <pre className="overflow-x-auto text-amber-200">{ep.requestSample}</pre>
                              )}
                              {ep.responseSample && (
                                <pre className="overflow-x-auto text-cyan-200">{ep.responseSample}</pre>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Quick Add Endpoint */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newEpPath.trim()) return;
                      setBlueprint((p) => ({
                        ...p,
                        endpoints: [
                          ...p.endpoints,
                          {
                            id: `ep-${Date.now().toString(36)}`,
                            method: newEpMethod,
                            path: newEpPath.trim(),
                            summary: newEpSummary.trim() || 'Nouvel endpoint',
                            auth: 'JWT',
                            idempotent: newEpIdemp,
                          },
                        ],
                      }));
                      setNewEpPath('');
                      setNewEpSummary('');
                    }}
                    className="space-y-2 rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-2.5"
                  >
                    <div className="flex gap-1.5">
                      <select
                        value={newEpMethod}
                        onChange={(e) => setNewEpMethod(e.target.value as SDEndpoint['method'])}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-white"
                      >
                        {(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'WS'] as SDEndpoint['method'][]).map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                      <input
                        value={newEpPath}
                        onChange={(e) => setNewEpPath(e.target.value)}
                        placeholder="/api/v1/..."
                        className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-xs text-white outline-none focus:border-cyan-400"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={newEpSummary}
                        onChange={(e) => setNewEpSummary(e.target.value)}
                        placeholder="Description courte…"
                        className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 outline-none focus:border-cyan-400"
                      />
                      <label className="inline-flex items-center gap-1 text-[11px] text-slate-300">
                        <input
                          type="checkbox"
                          checked={newEpIdemp}
                          onChange={(e) => setNewEpIdemp(e.target.checked)}
                          className="accent-emerald-400"
                        />
                        Idempotent
                      </label>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 px-2.5 py-1 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
                      >
                        <Plus className="h-3.5 w-3.5" /> Ajouter
                      </button>
                    </div>
                  </form>
                </div>

                {/* Data Schema & Storage Engines */}
                <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 xl:col-span-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Database className="h-4 w-4 text-violet-400" />
                      <h2 className="text-sm font-bold text-white">
                        Modèle de Données & Stockage ({blueprint.tables.length})
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowMermaidPreview((v) => !v)}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 font-mono text-[10px] text-slate-200 hover:border-violet-400/60"
                    >
                      {showMermaidPreview ? 'Vue Tables' : 'Code Mermaid / ERD'}
                    </button>
                  </div>

                  {showMermaidPreview ? (
                    <div className="space-y-2">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => copyText('mmd', mermaidCode, 'Mermaid + ERD')}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-cyan-300 hover:bg-slate-700"
                        >
                          {copiedId === 'mmd' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          Copier Mermaid
                        </button>
                      </div>
                      <pre className="max-h-[460px] overflow-auto rounded-xl border border-slate-800 bg-[#05080f] p-3 font-mono text-[11px] leading-relaxed text-cyan-200">
                        {mermaidCode}
                      </pre>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {blueprint.tables.map((t) => (
                        <div key={t.id} className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/75">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/80 px-3 py-2">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold text-white">{t.name}</span>
                              <span className="rounded bg-violet-500/15 px-1.5 py-0.5 font-mono text-[9px] text-violet-300">
                                {t.engine}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 font-mono text-[9px]">
                              <span
                                className={`rounded px-1.5 py-0.5 ${
                                  t.consistency.startsWith('Strong')
                                    ? 'bg-blue-500/15 text-blue-300'
                                    : 'bg-amber-500/15 text-amber-300'
                                }`}
                              >
                                {t.consistency}
                              </span>
                              <span className="text-slate-500">~{t.estRowBytes >= 1024 ? `${(t.estRowBytes / 1024).toFixed(0)} Ko` : `${t.estRowBytes} B`}/row</span>
                            </div>
                          </div>

                          <div className="divide-y divide-slate-800/50 px-3 py-1">
                            {t.columns.map((c) => (
                              <div key={c.name} className="flex items-center gap-2 py-1 text-[11px]">
                                <span className="w-8 shrink-0 font-mono text-[9px] font-bold">
                                  {c.key === 'PK' && <span className="text-amber-300">PK</span>}
                                  {c.key === 'FK' && <span className="text-cyan-300">FK</span>}
                                  {c.key === 'UK' && <span className="text-emerald-300">UK</span>}
                                  {c.key === 'IDX' && <span className="text-violet-300">IDX</span>}
                                </span>
                                <code className="font-mono text-slate-100">{c.name}</code>
                                <code className="font-mono text-[10px] text-slate-400">{c.type}</code>
                                {c.note && <span className="ml-auto truncate text-[10px] text-slate-500">{c.note}</span>}
                              </div>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 bg-slate-950 px-3 py-1.5 font-mono text-[10px] text-slate-400">
                            <span>Partition/Shard : <strong className="text-amber-200">{t.partitionKey}</strong></span>
                            <span className="truncate">Index : {t.indexes.join(' · ')}</span>
                          </div>
                          {t.concurrencyNote && (
                            <div className="border-t border-amber-500/20 bg-amber-950/20 px-3 py-1.5 text-[11px] text-amber-200">
                              ⚡ Concurrence : {t.concurrencyNote}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ----------------------------------------------------------------
           * STEP 4 — SCALABILITY, BOTTLENECKS & SPOF AUDIT (5–10 min)
           * -------------------------------------------------------------- */}
          {activeStep === 4 && (
            <div className="space-y-4">
              {/* Live Automated Auditor findings */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {audit.spofNodeIds.length > 0 ? (
                      <AlertTriangle className="h-4 w-4 text-rose-400" />
                    ) : (
                      <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    )}
                    <h2 className="text-sm font-bold text-white">
                      Audit Automatique (Canvas + Capacités + Bonnes Pratiques)
                    </h2>
                  </div>
                  {audit.spofNodeIds.length > 0 && (
                    <button
                      type="button"
                      onClick={handleAutoFixSpofs}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Corriger les {audit.spofNodeIds.length} SPOF (×2 réplicas)
                    </button>
                  )}
                </div>

                {audit.findings.length === 0 ? (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                    ✓ Aucun SPOF ni anomalie critique détectée sur le schéma et les paramètres actuels.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    {audit.findings.map((f) => (
                      <div
                        key={f.id}
                        className={`flex flex-col justify-between gap-2 rounded-xl border p-3 text-xs ${
                          f.severity === 'error'
                            ? 'border-rose-500/40 bg-rose-950/25 text-rose-100'
                            : f.severity === 'warning'
                              ? 'border-amber-500/35 bg-amber-950/20 text-amber-100'
                              : 'border-cyan-500/25 bg-cyan-950/15 text-cyan-100'
                        }`}
                      >
                        <div>
                          <div className="font-semibold">{f.title}</div>
                          <p className="mt-0.5 text-[11px] opacity-85">{f.detail}</p>
                        </div>
                        <div className="flex items-center justify-between text-[10px]">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveStep(f.step);
                              if (f.nodeId) setSelectedNodeId(f.nodeId);
                            }}
                            className="underline decoration-dotted hover:text-white"
                          >
                            Aller à l’étape 0{f.step} →
                          </button>
                          {f.videoSec !== undefined && (
                            <button
                              type="button"
                              onClick={() => jumpToVideo(f.videoSec!)}
                              className="inline-flex items-center gap-1 font-mono text-rose-300 hover:underline"
                            >
                              <Youtube className="h-3 w-3" /> {formatTimer(f.videoSec)}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Scaling & Resilience Checklist */}
              <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">
                    Plan de Scalabilité, Concurrence & Observabilité (
                    {blueprint.scalingItems.filter((s) => s.mitigated).length}/{blueprint.scalingItems.length} mitigés)
                  </h3>
                </div>

                <div className="space-y-2">
                  {blueprint.scalingItems.map((item) => (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-3 text-xs transition ${
                        item.mitigated
                          ? 'border-emerald-500/30 bg-slate-950/60'
                          : 'border-amber-500/35 bg-slate-950/90'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <label className="flex cursor-pointer items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={item.mitigated}
                            onChange={() =>
                              setBlueprint((p) => ({
                                ...p,
                                scalingItems: p.scalingItems.map((s) =>
                                  s.id === item.id ? { ...s, mitigated: !s.mitigated } : s
                                ),
                              }))
                            }
                            className="mt-0.5 accent-emerald-400"
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-white">{item.title}</span>
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] text-slate-300">
                                {SCALING_CAT_LABEL[item.category]}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                                  item.severity === 'critical'
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : item.severity === 'high'
                                      ? 'bg-amber-500/20 text-amber-300'
                                      : 'bg-cyan-500/15 text-cyan-300'
                                }`}
                              >
                                {item.severity}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-slate-400">
                              <strong className="text-slate-300">Risque :</strong> {item.symptom}
                            </p>
                            <p className="mt-0.5 text-[11px] text-emerald-300/90">
                              <strong>Mitigation :</strong> {item.mitigation}
                            </p>
                          </div>
                        </label>
                        <div className="flex items-center gap-1.5">
                          {item.videoSec !== undefined && (
                            <button
                              type="button"
                              onClick={() => jumpToVideo(item.videoSec!)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 font-mono text-[10px] text-rose-300 hover:bg-rose-500/20"
                            >
                              <Youtube className="h-3 w-3" /> Cours
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setBlueprint((p) => ({
                                ...p,
                                scalingItems: p.scalingItems.filter((s) => s.id !== item.id),
                              }))
                            }
                            className="rounded p-1 text-slate-600 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Add custom scaling item */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newScaleTitle.trim()) return;
                    const item: SDScalingItem = {
                      id: `sc-${Date.now().toString(36)}`,
                      category: newScaleCat,
                      title: newScaleTitle.trim(),
                      symptom: 'Goulot identifié lors de la revue.',
                      mitigation: newScaleMitigation.trim() || 'À détailler.',
                      severity: 'high',
                      mitigated: false,
                    };
                    setBlueprint((p) => ({ ...p, scalingItems: [...p.scalingItems, item] }));
                    setNewScaleTitle('');
                    setNewScaleMitigation('');
                  }}
                  className="grid grid-cols-1 gap-2 rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-2.5 sm:grid-cols-12"
                >
                  <select
                    value={newScaleCat}
                    onChange={(e) => setNewScaleCat(e.target.value as SDScalingCategory)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white sm:col-span-3"
                  >
                    {(Object.keys(SCALING_CAT_LABEL) as SDScalingCategory[]).map((k) => (
                      <option key={k} value={k}>{SCALING_CAT_LABEL[k]}</option>
                    ))}
                  </select>
                  <input
                    value={newScaleTitle}
                    onChange={(e) => setNewScaleTitle(e.target.value)}
                    placeholder="Goulot / risque…"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400 sm:col-span-4"
                  />
                  <input
                    value={newScaleMitigation}
                    onChange={(e) => setNewScaleMitigation(e.target.value)}
                    placeholder="Mitigation proposée…"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400 sm:col-span-4"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center rounded-lg bg-cyan-500/20 px-2 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30 sm:col-span-1"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* ----------------------------------------------------------------
           * STEP 5 — TRADE-OFFS, 10× EXTENSIONS & 5-DIMENSION SENIOR SCORECARD
           * -------------------------------------------------------------- */}
          {activeStep === 5 && (
            <div className="space-y-4">
              {/* 5 Senior Evaluation Dimensions from Video (0:02:16) */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-4 lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-white">
                        Grille d’Évaluation Senior (5 dimensions du cours)
                      </h2>
                      <p className="text-[11px] text-slate-400">
                        Calculée en direct à partir de votre modélisation (exigences, HLD, API, SPOF & trade-offs).
                      </p>
                    </div>
                    <span className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-1 font-mono text-sm font-extrabold text-cyan-200">
                      {audit.overallScore} / 100
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {audit.dimensions.map((d) => (
                      <div key={d.key} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-200">{d.label}</span>
                          <span className="font-mono text-[11px] font-bold text-cyan-300">{d.score}%</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              d.score >= 80
                                ? 'bg-gradient-to-r from-emerald-500 to-cyan-400'
                                : d.score >= 60
                                  ? 'bg-gradient-to-r from-amber-500 to-yellow-300'
                                  : 'bg-gradient-to-r from-rose-500 to-orange-400'
                            }`}
                            style={{ width: `${d.score}%` }}
                          />
                        </div>
                        <p className="text-[10px] text-slate-500">{d.hint}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 4 Interview Formats + Red Flags */}
                <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-violet-300">
                      4 Formats d’Entretien (0:02:16)
                    </h3>
                    <button
                      type="button"
                      onClick={() => jumpToVideo(136)}
                      className="font-mono text-[10px] text-rose-300 hover:underline"
                    >
                      Voir ↗
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
                    {INTERVIEW_FORMATS.map((f) => (
                      <div key={f.title} className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-white">{f.title}</span>
                          <span className="rounded bg-violet-500/15 px-1.5 py-0.5 font-mono text-[9px] text-violet-300">
                            {f.tag}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-400">{f.desc}</p>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-2.5 text-[11px] text-rose-200">
                    <strong className="font-semibold">3 Red Flags majeurs du cours :</strong>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-rose-200/90">
                      <li>Dessiner l’architecture sans clarifier les exigences ni le hors-scope</li>
                      <li>Rester silencieux ou monologuer sans point de validation (check-in)</li>
                      <li>Choisir une BDD/tech sans nommer l’alternative rejetée ni le compromis</li>
                    </ul>
                  </div>
                </div>
              </div>

              {/* Trade-offs Matrix */}
              <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Scale className="h-4 w-4 text-amber-400" />
                    <h3 className="text-sm font-bold text-white">
                      Matrice des Trade-offs ({blueprint.tradeoffs.length})
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => jumpToVideo(1104)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] text-rose-300"
                  >
                    <Youtube className="h-3 w-3" /> 0:18:24 · Trade-offs
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                  {blueprint.tradeoffs.map((t) => (
                    <div key={t.id} className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-white">{t.topic}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setBlueprint((p) => ({
                              ...p,
                              tradeoffs: p.tradeoffs.filter((x) => x.id !== t.id),
                            }))
                          }
                          className="text-slate-600 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px]">
                        <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-emerald-200">
                          ✓ {t.chosen}
                        </span>
                        <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-400 line-through">
                          {t.rejected}
                        </span>
                      </div>
                      <p className="mt-2 text-[11px] text-slate-300">
                        <strong className="text-cyan-300">Pourquoi :</strong> {t.rationale}
                      </p>
                      <p className="mt-1 text-[11px] text-amber-200/90">
                        <strong>Compromis assumé :</strong> {t.sacrificed}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Add Trade-off */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newTradeTopic.trim() || !newTradeChosen.trim()) return;
                    const tr: SDTradeoff = {
                      id: `tr-${Date.now().toString(36)}`,
                      topic: newTradeTopic.trim(),
                      chosen: newTradeChosen.trim(),
                      rejected: newTradeRejected.trim() || 'Alternative standard',
                      rationale: 'Meilleure adéquation avec les NFR et la charge estimée.',
                      sacrificed: newTradeSacrificed.trim() || 'Complexité opérationnelle supplémentaire.',
                    };
                    setBlueprint((p) => ({ ...p, tradeoffs: [...p.tradeoffs, tr] }));
                    setNewTradeTopic('');
                    setNewTradeChosen('');
                    setNewTradeRejected('');
                    setNewTradeSacrificed('');
                  }}
                  className="grid grid-cols-1 gap-2 rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-2.5 sm:grid-cols-12"
                >
                  <input
                    value={newTradeTopic}
                    onChange={(e) => setNewTradeTopic(e.target.value)}
                    placeholder="Sujet (ex. Protocole, BDD…)"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none sm:col-span-3"
                  />
                  <input
                    value={newTradeChosen}
                    onChange={(e) => setNewTradeChosen(e.target.value)}
                    placeholder="Option choisie"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-emerald-200 outline-none sm:col-span-3"
                  />
                  <input
                    value={newTradeRejected}
                    onChange={(e) => setNewTradeRejected(e.target.value)}
                    placeholder="Alternative rejetée"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 outline-none sm:col-span-2"
                  />
                  <input
                    value={newTradeSacrificed}
                    onChange={(e) => setNewTradeSacrificed(e.target.value)}
                    placeholder="Ce qui est sacrifié…"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-amber-200 outline-none sm:col-span-3"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center rounded-lg bg-amber-500/20 px-2 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/30 sm:col-span-1"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </form>
              </div>

              {/* 10x Extensions */}
              <div className="space-y-2.5 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                  Extensions & Évolutions ×10 (si plus de temps)
                </h3>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {blueprint.extensions10x.map((ext, i) => (
                    <div
                      key={i}
                      className="flex items-start justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-200"
                    >
                      <span>↗ {ext}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setBlueprint((p) => ({
                            ...p,
                            extensions10x: p.extensions10x.filter((_, idx) => idx !== i),
                          }))
                        }
                        className="text-slate-600 hover:text-rose-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newExtension.trim()) return;
                    setBlueprint((p) => ({ ...p, extensions10x: [...p.extensions10x, newExtension.trim()] }));
                    setNewExtension('');
                  }}
                  className="flex gap-2"
                >
                  <input
                    value={newExtension}
                    onChange={(e) => setNewExtension(e.target.value)}
                    placeholder="Ajouter une piste d’évolution ×10 (multi-région, CDC, QUIC…)"
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-cyan-500/20 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
                  >
                    Ajouter
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>

        {/* ==================================================================
         * DOCKABLE YOUTUBE COURSE COMPANION DRAWER (https://youtu.be/soTfFFIQQ8U)
         * ================================================================ */}
        {videoOpen && (
          <aside className="2xl:col-span-4">
            <div className="sticky top-4 space-y-3 rounded-2xl border border-rose-500/30 bg-slate-900/95 p-3.5 shadow-2xl">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-rose-300">
                    <BookOpen className="h-3 w-3" />
                    Cours Vidéo de Référence
                  </div>
                  <div className="mt-0.5 truncate text-xs font-semibold text-white">{COURSE_TITLE}</div>
                  <div className="text-[10px] text-slate-400">{COURSE_AUTHOR}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setVideoOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Embedded Player with start timestamp */}
              <div className="overflow-hidden rounded-xl border border-slate-800 bg-black">
                <div className="aspect-video w-full">
                  <iframe
                    key={videoStartSec}
                    src={`https://www.youtube-nocookie.com/embed/${COURSE_VIDEO_ID}?start=${videoStartSec}&rel=0`}
                    title={COURSE_TITLE}
                    className="h-full w-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>Position demandée : <strong className="font-mono text-rose-300">{formatTimer(videoStartSec)}</strong></span>
                <a
                  href={`${COURSE_VIDEO_URL}&t=${videoStartSec}s`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                >
                  Ouvrir sur YouTube <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              {/* Section Filters */}
              <div className="flex flex-wrap gap-1">
                {([
                  ['all', `Tous (${VIDEO_CHAPTERS.length})`],
                  ['framework', 'Framework'],
                  ['spotify', 'Spotify'],
                  ['booking', 'Booking'],
                  ['whatsapp', 'WhatsApp'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setVideoFilter(key)}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-medium transition ${
                      videoFilter === key
                        ? 'bg-rose-500/25 text-rose-200 ring-1 ring-rose-400/50'
                        : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Clickable Chapter Timeline */}
              <div className="max-h-[340px] space-y-1 overflow-y-auto pr-1">
                {filteredChapters.map((ch) => {
                  const isCurrent = ch.sec === videoStartSec;
                  return (
                    <button
                      key={ch.sec}
                      type="button"
                      onClick={() => {
                        setVideoStartSec(ch.sec);
                        if (ch.stepHint) setActiveStep(ch.stepHint);
                      }}
                      className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition ${
                        isCurrent
                          ? 'border-rose-400/60 bg-rose-500/15 text-white'
                          : 'border-slate-800/70 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:bg-slate-800/70'
                      }`}
                    >
                      <span className="shrink-0 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[9px] text-rose-300">
                        {ch.time}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{ch.title}</span>
                      {ch.stepHint && (
                        <span className="shrink-0 font-mono text-[9px] text-slate-500">E0{ch.stepHint}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* ====================================================================
       * AI / LOCAL CUSTOM SYSTEM DESIGN GENERATOR MODAL
       * ================================================================== */}
      {aiModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => !aiBusy && setAiModalOpen(false)}
        >
          <div
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                  {geminiConfig.apiKey.trim() ? `Gemini · ${geminiConfig.model}` : 'Mode Local Instantané (hors-ligne)'}
                </span>
                <h3 className="mt-0.5 text-base font-bold text-white">Modéliser un nouveau système</h3>
              </div>
              <button
                type="button"
                onClick={() => !aiBusy && setAiModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleGenerateCustom} className="space-y-3">
              <textarea
                rows={3}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Ex. : Plateforme de streaming vidéo type YouTube, système de VTC temps réel type Uber, passerelle de paiement Stripe, raccourcisseur d’URL…"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-white outline-none focus:border-cyan-400"
                autoFocus
              />

              <div className="flex flex-wrap gap-1.5">
                {[
                  'Streaming vidéo type YouTube',
                  'VTC temps réel type Uber',
                  'Passerelle de paiement type Stripe',
                  'Raccourcisseur d’URL haute dispo',
                ].map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    onClick={() => setAiPrompt(idea)}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-300 hover:border-cyan-400/50 hover:text-white"
                  >
                    {idea}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                {!geminiConfig.apiKey.trim() && onOpenGeminiModal ? (
                  <button
                    type="button"
                    onClick={() => {
                      setAiModalOpen(false);
                      onOpenGeminiModal();
                    }}
                    className="text-[11px] text-cyan-300 underline decoration-dotted hover:text-cyan-200"
                  >
                    Configurer clé Gemini pour IA complète →
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-500">
                    Suivra automatiquement les 5 étapes du cours.
                  </span>
                )}

                <button
                  type="submit"
                  disabled={!aiPrompt.trim() || aiBusy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
                >
                  {aiBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  {aiBusy ? 'Génération…' : 'Générer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
