import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Cog,
  Network,
  ImagePlus,
  X,
  Loader2,
  Play,
  Pause,
  Box,
  Compass,
  ArrowRight,
  Download,
  CloudUpload,
  KeyRound,
  Boxes,
  GitFork,
  Layers,
  CheckCircle2,
  FileImage,
  Wand2,
  ShieldCheck,
} from 'lucide-react';
import type { GeminiConfig, MechaProject } from '../types/mecha';
import type { SystemDesignBlueprint } from '../types/systemDesign';
import type { TelemetryEmitter } from '../engine/geminiOrchestrator';
import {
  readImageFile,
  runSparkMission1Mechanical,
  runSparkMission2SystemDesign,
  type SparkMission1Result,
  type SparkMission2Result,
  type UploadedImageInput,
} from '../engine/sparkMultimodalEngine';
import { computeMechanicalAnalysis, JOINT_CATALOG } from '../utils/mechanicalCalc';
import { MiniKinematicPreview } from '../components/kinematics/MiniKinematicPreview';
import { SystemDesignVisualStudio } from '../components/system-design/SystemDesignVisualStudio';
import { SystemDesignLive3D } from '../components/system-design/SystemDesignLive3D';
import {
  computeCapacityMetrics,
  formatCompact,
  formatStorageTb,
  auditSystemDesign,
  generateSystemDesignMarkdown,
  generateSystemDesignMermaid,
} from '../engine/systemDesignEngine';
import {
  exportActToMermaid,
  exportSeqToMermaid,
  exportStmToMermaid,
  exportUcToMermaid,
} from '../sysml/sysmlExtendedTypes';
import { exportUnifiedSysml } from '../sysml/sysmlModelAdapter';
import { slugify } from '../engine/exportEngine';
import { LatticeLoader } from '../components/ui/LatticeLoader';
import { DoomEmblem } from '../components/spark/DoomEmblem';

const MECH_QUICK_CHIPS = [
  { label: '+ Liaison Pivot', snippet: 'Liaison pivot ISO (O, z) 1 DDL entre bâti S0 et manivelle S1' },
  { label: '+ Boucle Fermée', snippet: 'Chaîne fermée γ = 1 avec vérification Grübler 3D (m, h, Ic)' },
  { label: '+ Exigences SysML', snippet: 'Générer REQ, BDD, IBD, PAR (équations couple/vitesse) et STM' },
  { label: '+ Contraintes TIPE', snippet: 'Préciser hypothèses isostatisme, rendement η = 0.92 et cotes en mm' },
] as const;

const SD_QUICK_CHIPS = [
  { label: '+ Kafka Queue', snippet: 'Bus événementiel Apache Kafka RF=3 découplant les workers' },
  { label: '+ Redis Cache', snippet: 'Cache Redis Cluster (hit ratio 90%, TTL 15 min, locks NX)' },
  { label: '+ Multi-Region', snippet: 'Déploiement actif-actif multi-région GeoDNS + CDN Edge' },
  { label: '+ SLA 99.99%', snippet: 'Cible p99 < 120 ms, zéro SPOF, réplication ACID & observabilité OTel' },
] as const;

export type SparkForgeMission = 'mech_sysml' | 'system_design';

interface SiSparkUnifiedForgeProps {
  geminiConfig: GeminiConfig;
  isAuthenticated: boolean;
  initialPrompt?: string;
  onOpenApiModal: () => void;
  onOpenAuthModal: () => void;
  onOpenMechInEditor: (
    project: MechaProject,
    target: 'kinematics' | 'joints' | 'sysml-home' | 'sysml-stm',
    openBuilder?: boolean
  ) => void;
  onOpenSystemDesign: (blueprint: SystemDesignBlueprint, dim: 'flow2d' | 'live3d') => void;
  onSaveToCloud: (project: MechaProject, isSpark: boolean) => Promise<void>;
  onLog: TelemetryEmitter;
  onNotify: (msg: string) => void;
}

function downloadFile(content: string, filename: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const SiSparkUnifiedForge: React.FC<SiSparkUnifiedForgeProps> = ({
  geminiConfig,
  isAuthenticated,
  initialPrompt = '',
  onOpenApiModal,
  onOpenAuthModal,
  onOpenMechInEditor,
  onOpenSystemDesign,
  onSaveToCloud,
  onLog,
  onNotify,
}) => {
  const [mission, setMission] = useState<SparkForgeMission>('mech_sysml');

  // Mission 1 state (Prompt + Image -> Kinematic ISO 3952 + 7 SysML Diagrams + Blueprint HD)
  const [mechPrompt, setMechPrompt] = useState(initialPrompt);
  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      setMechPrompt(initialPrompt);
      setMission('mech_sysml');
    }
  }, [initialPrompt]);
  const [mechImage, setMechImage] = useState<UploadedImageInput | null>(null);
  const [mechTarget, setMechTarget] = useState<'both' | 'iso' | 'sysml'>('both');
  const [genRasterImg, setGenRasterImg] = useState(false);
  const [mechBusy, setMechBusy] = useState(false);
  const [mechError, setMechError] = useState<string | null>(null);
  const [mechResult, setMechResult] = useState<SparkMission1Result | null>(null);
  const [mechPreviewTab, setMechPreviewTab] = useState<'anim' | 'blueprint' | 'sysml'>('anim');
  const [mechSysmlKind, setMechSysmlKind] = useState<'bdd' | 'stm' | 'seq' | 'uc' | 'act'>('stm');
  const [mechView, setMechView] = useState<'xy' | 'iso'>('xy');
  const [mechPlaying, setMechPlaying] = useState(true);
  const [savingCloud, setSavingCloud] = useState(false);
  const mechFileRef = useRef<HTMLInputElement | null>(null);

  // Mission 2 state (Prompt -> System Design 2D & 3D WebGL)
  const [sdPrompt, setSdPrompt] = useState('');
  const [sdImage, setSdImage] = useState<UploadedImageInput | null>(null);
  const [sdBusy, setSdBusy] = useState(false);
  const [sdError, setSdError] = useState<string | null>(null);
  const [sdResult, setSdResult] = useState<SparkMission2Result | null>(null);
  const [sdViewMode, setSdViewMode] = useState<'live3d' | 'flow2d' | 'mermaid'>('live3d');
  const sdFileRef = useRef<HTMLInputElement | null>(null);

  const hasKey = geminiConfig.apiKey.trim().length > 0;

  const handleImagePick = async (
    file: File | undefined,
    setter: (img: UploadedImageInput | null) => void
  ) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Veuillez sélectionner un fichier image (PNG, JPG, WebP).');
      return;
    }
    try {
      const parsed = await readImageFile(file);
      setter(parsed);
      onNotify(`Image « ${file.name} » prête pour l’analyse SI-Spark.`);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'Erreur lecture image');
    }
  };

  const handleRunMission1 = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if ((!mechPrompt.trim() && !mechImage) || mechBusy) return;
    setMechBusy(true);
    setMechError(null);
    try {
      const res = await runSparkMission1Mechanical({
        prompt: mechPrompt,
        image: mechImage,
        options: { level: 'cpge', preferIsostatic: true },
        generateRasterImage: genRasterImg,
        geminiConfig,
        onLog,
      });
      setMechResult(res);
      setMechPreviewTab(mechTarget === 'sysml' ? 'sysml' : genRasterImg ? 'blueprint' : 'anim');
      onNotify(`SI-Spark : « ${res.project.name} » généré (${res.project.joints.length} liaisons + 7 SysML) !`);
    } catch (err) {
      setMechError(err instanceof Error ? err.message : 'Erreur génération SI-Spark');
    } finally {
      setMechBusy(false);
    }
  };

  const handleRunMission2 = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if ((!sdPrompt.trim() && !sdImage) || sdBusy) return;
    setSdBusy(true);
    setSdError(null);
    try {
      const res = await runSparkMission2SystemDesign({
        prompt: sdPrompt,
        image: sdImage,
        geminiConfig,
        onLog,
      });
      setSdResult(res);
      onNotify(`SI-Spark : Architecture « ${res.blueprint.name} » prête en 2D & 3D WebGL !`);
    } catch (err) {
      setSdError(err instanceof Error ? err.message : 'Erreur génération System Design');
    } finally {
      setSdBusy(false);
    }
  };

  const exportBlueprintPng4K = (svgXml: string, name: string) => {
    const url = URL.createObjectURL(new Blob([svgXml], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 2400;
      canvas.height = 1360;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#040b09';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          if (blob) {
            const dl = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = dl;
            a.download = `${slugify(name)}-blueprint-hd.png`;
            a.click();
            URL.revokeObjectURL(dl);
          }
          URL.revokeObjectURL(url);
        }, 'image/png');
      }
    };
    img.src = url;
    onNotify('Plan Blueprint HD (PNG 2400×1360) téléchargé.');
  };

  const mechAnalysis = useMemo(
    () => (mechResult ? computeMechanicalAnalysis(mechResult.project) : null),
    [mechResult]
  );

  const mechMermaidCode = useMemo(() => {
    if (!mechResult) return '';
    if (mechSysmlKind === 'bdd') return exportUnifiedSysml(mechResult.project, 'mermaid');
    if (mechSysmlKind === 'stm') return exportStmToMermaid(mechResult.sysmlExtended.stm);
    if (mechSysmlKind === 'seq') return exportSeqToMermaid(mechResult.sysmlExtended.seq);
    if (mechSysmlKind === 'uc') return exportUcToMermaid(mechResult.sysmlExtended.uc);
    return exportActToMermaid(mechResult.sysmlExtended.act);
  }, [mechResult, mechSysmlKind]);

  const sdMetrics = useMemo(
    () => (sdResult ? computeCapacityMetrics(sdResult.blueprint.capacity) : null),
    [sdResult]
  );

  const activeAiState: 'READY' | 'PROCESSING' | 'COMPLETED' | 'ERROR' =
    mechBusy || sdBusy
      ? 'PROCESSING'
      : (mission === 'mech_sysml' ? mechError : sdError)
        ? 'ERROR'
        : (mission === 'mech_sysml' ? mechResult : sdResult)
          ? 'COMPLETED'
          : 'READY';

  const aiStateStyle = {
    READY: 'border-[#087A50]/70 bg-[#063C2C]/65 text-[#20B879]',
    PROCESSING: 'border-[#A88A50]/80 bg-[#A88A50]/18 text-[#C9AD72]',
    COMPLETED: 'border-[#20B879]/80 bg-[#087A50]/28 text-[#7BF0BE]',
    ERROR: 'border-rose-500/70 bg-rose-950/60 text-rose-300',
  }[activeAiState];

  return (
    <div className="mx-auto max-w-[1140px] space-y-6 pb-12">
      {/* ====================================================================
       * 1. MONUMENTAL FLOATING ORBITAL REACTOR HEADER (No boxed wall — lets
       *    the 100vw×100vh Latveria Sanctum breathe across the entire viewport)
       * ================================================================== */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex flex-col items-center px-3 pb-3 pt-4 text-center sm:px-6 sm:pt-6"
      >
        {/* Orbital Reactor Crest with 4 live micro-telemetry labels */}
        <div className="relative mb-4 flex items-center justify-center">
          {/* Outer rotating emerald/gold energy halo */}
          <div
            aria-hidden="true"
            className="hud-spin-40 pointer-events-none absolute h-36 w-36 rounded-full border border-dashed border-emerald-400/45 shadow-[0_0_54px_rgba(16,185,129,0.28)]"
          />
          <div
            aria-hidden="true"
            className="hud-spin-rev-56 pointer-events-none absolute h-28 w-28 rounded-full border border-[#D4AF37]/55"
            style={{ borderTopColor: '#10B981', borderBottomColor: 'transparent' }}
          />
          {/* Core dual emblem (DoomEmblem + SPARK crest) */}
          <div className="relative flex h-24 w-24 items-center justify-center rounded-full border-2 border-[#D4AF37]/75 bg-gradient-to-br from-[#062f1f]/95 via-[#03120b]/95 to-[#1f1707]/95 p-3 shadow-[0_0_60px_-6px_rgba(16,185,129,0.8),inset_0_1px_0_rgba(255,255,255,0.28)] backdrop-blur-xl">
            <img
              src="/si-spark-crest.svg"
              alt="Emblème SI-Spark"
              className="h-full w-full object-contain drop-shadow-[0_0_16px_rgba(46,229,157,0.85)]"
            />
            <span className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 items-center justify-center rounded-full border border-[#D4AF37]/85 bg-[#03120b] p-0.5 shadow-lg">
              <DoomEmblem size={24} pulse={activeAiState === 'PROCESSING'} />
            </span>
          </div>

          {/* 4 Orbital Real-Time Telemetry Micro-Labels (desktop md+) */}
          <span className="pointer-events-none absolute -left-52 top-1 hidden items-center gap-1.5 rounded-full border border-emerald-400/35 bg-[#03120b]/68 px-3 py-1 font-mono text-[9px] font-semibold tracking-[0.14em] text-emerald-200 backdrop-blur-xl md:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            12 AGENTS IA · LANGGRAPH
          </span>
          <span className="pointer-events-none absolute -right-56 top-1 hidden items-center gap-1.5 rounded-full border border-[#D4AF37]/40 bg-[#03120b]/68 px-3 py-1 font-mono text-[9px] font-semibold tracking-[0.14em] text-amber-200 backdrop-blur-xl md:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-[#D4AF37]" />
            14 PROVIDERS · CASCADE AUTO
          </span>
          <span className="pointer-events-none absolute -left-48 bottom-1 hidden items-center gap-1.5 rounded-full border border-emerald-400/30 bg-[#03120b]/68 px-3 py-1 font-mono text-[9px] font-semibold tracking-[0.14em] text-slate-200 backdrop-blur-xl md:inline-flex">
            {hasKey ? `GEMINI LIVE · ${activeAiState}` : `LOCAL SOLVER · ${activeAiState}`}
          </span>
          <span className="pointer-events-none absolute -right-44 bottom-1 hidden items-center gap-1.5 rounded-full border border-white/15 bg-[#03120b]/68 px-3 py-1 font-mono text-[9px] tabular-nums tracking-[0.14em] text-emerald-300 backdrop-blur-xl md:inline-flex">
            SYSML v2 · ZOD v4 · 0 ms
          </span>
        </div>

        <div className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37]/45 bg-[#03120b]/62 px-4 py-1 font-mono text-[9.5px] font-semibold uppercase tracking-[0.24em] text-amber-200 shadow-[0_8px_28px_rgba(0,0,0,0.45)] backdrop-blur-xl">
          <Sparkles className="h-3 w-3 text-[#D4AF37]" />
          <span>DOOM SANCTUM IA · LATVERIA FORGE</span>
          <span
            className={`h-2 w-2 rounded-full ${
              activeAiState === 'PROCESSING'
                ? 'animate-ping bg-amber-300'
                : activeAiState === 'ERROR'
                  ? 'bg-rose-400'
                  : 'bg-[#10B981] shadow-[0_0_10px_#10B981]'
            }`}
          />
        </div>

        <h1 className="mt-3 font-display text-5xl font-bold tracking-[0.14em] text-white drop-shadow-[0_0_32px_rgba(16,185,129,0.45)] sm:text-6xl lg:text-[68px]">
          SI-
          <span className="bg-gradient-to-r from-[#2ee59d] via-[#D4AF37] to-[#10B981] bg-clip-text text-transparent">
            SPARK
          </span>
        </h1>

        <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-slate-100/92 drop-shadow-[0_2px_14px_rgba(0,0,0,0.85)] sm:text-[15px]">
          Sanctuaire multimodal de synthèse : transformez un{' '}
          <strong className="font-semibold text-white">prompt ou croquis CAO</strong> en schéma{' '}
          <span className="font-semibold text-emerald-300">ISO 3952 (20 liaisons)</span>, suite{' '}
          <span className="font-semibold text-white">SysML v1.6/v2 (8 diagrammes)</span> ou{' '}
          <span className="font-semibold text-amber-300">System Design 2D &amp; 3D WebGL</span>.
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {activeAiState === 'PROCESSING' && (
            <div className="rounded-full border border-emerald-400/55 bg-[#03120b]/82 px-4 py-1.5 text-emerald-200 backdrop-blur-xl">
              <LatticeLoader
                label="Orchestration 12 Agents"
                pattern="ripple"
                grid={3}
                cellSize={4.5}
                fontSize={11}
                color="#2ee59d"
                glow
              />
            </div>
          )}
          <button
            type="button"
            onClick={onOpenApiModal}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 font-mono text-[10.5px] font-semibold shadow-[0_8px_28px_rgba(0,0,0,0.5)] backdrop-blur-xl transition cursor-pointer ${
              hasKey
                ? 'border-emerald-400/60 bg-[#041d14]/72 text-emerald-200 hover:border-emerald-300'
                : 'border-[#D4AF37]/50 bg-[#03120b]/72 text-amber-200 hover:border-[#D4AF37] hover:bg-[#062015]/82'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            {hasKey
              ? `Gemini Live · ${geminiConfig.model} (cascade auto)`
              : 'Moteur Local Actif · Connecter clé Gemini / API Router'}
          </button>

          <span
            className={`doom-mono inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] backdrop-blur-xl ${aiStateStyle}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                activeAiState === 'PROCESSING'
                  ? 'animate-ping bg-amber-300'
                  : activeAiState === 'ERROR'
                    ? 'bg-rose-400'
                    : 'bg-[#20B879]'
              }`}
            />
            {activeAiState}
          </span>
        </div>
      </motion.section>

      {/* ====================================================================
       * 2. TACTICAL MISSION SELECTOR (3D Tilt + Conic Rotating Active Border)
       * ================================================================== */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2" style={{ perspective: '1000px' }}>
        {(
          [
            {
              id: 'mech_sysml' as const,
              num: 'MISSION 01',
              title: 'Schéma Cinématique & SysML',
              desc: 'Prompt ou Photo/Croquis → ISO 3952 animé (20 liaisons) + 8 diagrammes SysML v2 (incl. PAR) + Blueprint HD.',
              Icon: Cog,
            },
            {
              id: 'system_design' as const,
              num: 'MISSION 02',
              title: 'System Design 2D & 3D WebGL',
              desc: 'Prompt d’architecture distribuée → Topologie cloud interactive 2D React Flow + 3D Three.js + QPS/SPOF.',
              Icon: Network,
            },
          ] as const
        ).map(({ id, num, title, desc, Icon }) => {
          const active = mission === id;
          return (
            <motion.button
              key={id}
              type="button"
              whileHover={{ y: -3, rotateX: 2, rotateY: id === 'mech_sysml' ? 2 : -2 }}
              whileTap={{ scale: 0.99 }}
              onClick={() => setMission(id)}
              className={`group relative overflow-hidden rounded-2xl p-[1.5px] text-left transition cursor-pointer ${
                active
                  ? 'shadow-[0_20px_52px_-16px_rgba(16,185,129,0.58)]'
                  : 'border border-white/14 hover:border-emerald-400/45'
              }`}
            >
              {/* Animated conic-gradient energy border on active mission */}
              {active && (
                <div
                  aria-hidden="true"
                  className="doom-conic-ring pointer-events-none absolute -inset-[120%] opacity-90"
                  style={{
                    background:
                      'conic-gradient(from 0deg, #10B981 0deg, #D4AF37 95deg, rgba(16,185,129,0.18) 180deg, #2ee59d 270deg, #10B981 360deg)',
                  }}
                />
              )}
              <div
                className="relative z-10 flex h-full items-start gap-3.5 rounded-[14.5px] p-5"
                style={{
                  background: active ? 'rgba(4, 16, 11, 0.72)' : 'rgba(4, 16, 11, 0.56)',
                  backdropFilter: 'blur(24px)',
                  WebkitBackdropFilter: 'blur(24px)',
                }}
              >
                {/* Luminous hexagonal icon housing */}
                <div
                  className={`doom-hex-badge flex h-12 w-12 shrink-0 items-center justify-center transition ${
                    active
                      ? 'bg-gradient-to-br from-emerald-500/35 to-[#D4AF37]/30 text-emerald-200 shadow-[0_0_24px_rgba(16,185,129,0.55)]'
                      : 'bg-white/8 text-slate-300 group-hover:bg-emerald-500/20 group-hover:text-emerald-200'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-mono flex items-center gap-2 text-[10px] font-bold tracking-[0.22em] text-[#D4AF37]">
                    <span>{num}</span>
                    {active && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/60 bg-emerald-500/25 px-2 py-0.5 text-[8.5px] text-emerald-200">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" />
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <div className="mt-1 font-display text-base font-bold text-white">{title}</div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-200/85">{desc}</p>
                </div>
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* ====================================================================
       * 3. UNIFIED PANORAMIC FORGE COMMAND DOCK (Prompt | Laser | Vision CAD)
       * ================================================================== */}
      <AnimatePresence mode="wait">
        {mission === 'mech_sysml' ? (
          <motion.div
            key="m1"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24 }}
            className="space-y-4"
          >
            <form
              onSubmit={(e) => void handleRunMission1(e)}
              className="relative overflow-hidden rounded-3xl border border-emerald-400/32 p-5 shadow-[0_28px_72px_-18px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(255,255,255,0.12)] sm:p-6"
              style={{
                background: 'rgba(4, 16, 11, 0.64)',
                backdropFilter: 'blur(26px)',
                WebkitBackdropFilter: 'blur(26px)',
              }}
            >
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_1px_340px]">
                {/* Left Side: Engineer Prompt with line numbers, token counter & quick-injection chips */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-emerald-300">
                      01 // Prompt Ingénieur (cotes mm, liaisons, entrées/sorties)
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[9.5px] tabular-nums text-emerald-200/65">
                        ~{Math.max(0, Math.ceil(mechPrompt.trim().length / 4))} tokens · {mechPrompt.length} car.
                      </span>
                      <div className="inline-flex rounded-full border border-emerald-500/30 bg-[#020906]/80 p-0.5 font-mono text-[9.5px]">
                        {(
                          [
                            ['both', 'ISO + SysML'],
                            ['iso', 'ISO 3952'],
                            ['sysml', 'SysML (8)'],
                          ] as const
                        ).map(([k, lbl]) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setMechTarget(k)}
                            className={`rounded-full px-2.5 py-0.5 transition cursor-pointer ${
                              mechTarget === k
                                ? 'bg-emerald-500/35 font-bold text-emerald-100'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Line-numbered translucent prompt deck */}
                  <div className="flex overflow-hidden rounded-2xl border border-emerald-400/30 bg-[#020906]/78 transition focus-within:border-[#D4AF37]/75 focus-within:ring-2 focus-within:ring-emerald-400/20">
                    <div
                      aria-hidden="true"
                      className="select-none border-r border-emerald-500/15 bg-black/25 px-2.5 py-3 text-right font-mono text-[10px] leading-[1.62] tabular-nums text-emerald-400/40"
                    >
                      <div>01</div>
                      <div>02</div>
                      <div>03</div>
                      <div>04</div>
                    </div>
                    <textarea
                      rows={4}
                      value={mechPrompt}
                      onChange={(e) => setMechPrompt(e.target.value)}
                      placeholder="Décrivez librement votre système : solides, liaisons ISO 3952, dimensions (mm), efforts, entrées/sorties, exigences SysML…"
                      className="w-full resize-y bg-transparent px-3.5 py-3 text-sm leading-relaxed text-white placeholder-emerald-200/38 outline-none"
                    />
                  </div>

                  {/* Clickable Quick-Injection Engineering Chips */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {MECH_QUICK_CHIPS.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() =>
                          setMechPrompt((prev) =>
                            prev.trim() ? `${prev.trim()}\n• ${chip.snippet}` : chip.snippet
                          )
                        }
                        className="rounded-full border border-emerald-400/28 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] font-medium text-emerald-200 transition hover:border-[#D4AF37]/70 hover:bg-emerald-500/20 hover:text-white cursor-pointer"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Vertical Emerald Laser Divider */}
                <div
                  aria-hidden="true"
                  className="hidden h-full w-px lg:block"
                  style={{
                    background:
                      'linear-gradient(180deg, transparent 0%, rgba(16,185,129,0.7) 25%, rgba(212,175,55,0.65) 55%, rgba(16,185,129,0.5) 82%, transparent 100%)',
                    boxShadow: '0 0 14px rgba(16,185,129,0.55)',
                  }}
                />

                {/* Right Side: Holographic Vision CAD Scanner */}
                <div className="flex flex-col justify-between gap-2.5">
                  <div className="flex items-center justify-between font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#D4AF37]">
                    <span>02 // Scanner Vision CAO</span>
                    <span className="text-[9px] font-normal text-emerald-300/80">MULTIMODAL</span>
                  </div>
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      void handleImagePick(e.dataTransfer.files?.[0], setMechImage);
                    }}
                    onClick={() => mechFileRef.current?.click()}
                    className={`group relative flex min-h-[144px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border p-3 text-center transition ${
                      mechImage
                        ? 'border-emerald-400/80 bg-emerald-950/35'
                        : 'border-[#D4AF37]/32 bg-[#020906]/70 hover:border-emerald-400/75 hover:bg-[#051a12]/72'
                    }`}
                  >
                    {/* Animated targeting corner brackets */}
                    <span aria-hidden="true" className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 border-l-2 border-t-2 border-emerald-400/75 transition group-hover:scale-110" />
                    <span aria-hidden="true" className="pointer-events-none absolute right-2 top-2 h-3.5 w-3.5 border-r-2 border-t-2 border-[#D4AF37]/75 transition group-hover:scale-110" />
                    <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 h-3.5 w-3.5 border-b-2 border-l-2 border-[#D4AF37]/75 transition group-hover:scale-110" />
                    <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 h-3.5 w-3.5 border-b-2 border-r-2 border-emerald-400/75 transition group-hover:scale-110" />

                    <input
                      ref={mechFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleImagePick(e.target.files?.[0], setMechImage);
                        e.target.value = '';
                      }}
                    />
                    {mechImage ? (
                      <>
                        {/* Animated emerald laser scan bar over preview */}
                        <div className="pointer-events-none absolute inset-x-2 inset-y-2 overflow-hidden rounded-lg">
                          <div className="doom-vision-laser h-0.5 w-full bg-gradient-to-r from-transparent via-[#2ee59d] to-transparent shadow-[0_0_14px_#10B981]" />
                        </div>
                        <img
                          src={mechImage.dataUrl}
                          alt={mechImage.name}
                          className="relative z-10 max-h-24 rounded-lg object-contain shadow-lg"
                        />
                        <div className="relative z-10 mt-1.5 flex items-center gap-1.5 font-mono text-[10px] text-emerald-200">
                          <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                          <span className="max-w-[190px] truncate">{mechImage.name}</span>
                        </div>
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setMechImage(null);
                          }}
                          className="absolute right-2 top-2 z-20 rounded-full bg-black/80 p-1 text-rose-300 hover:bg-rose-500 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <ImagePlus className="h-7 w-7 text-[#D4AF37]/90 transition group-hover:scale-110 group-hover:text-emerald-300" />
                        <span className="mt-2 text-xs font-semibold text-white">
                          Glisser photo / croquis CAO
                        </span>
                        <span className="mt-0.5 font-mono text-[9.5px] text-emerald-200/60">
                          PNG · JPG · WebP → Scan Gemini Vision
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Execution Bar: Stylized Blueprint HD Switch + Dramatic Emerald→Gold CTA */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-emerald-400/20 pt-4">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={genRasterImg}
                    onClick={() => setGenRasterImg((v) => !v)}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 font-mono text-[10.5px] transition cursor-pointer ${
                      genRasterImg
                        ? 'border-[#D4AF37]/75 bg-emerald-500/20 text-amber-100'
                        : 'border-emerald-500/25 bg-[#020906]/70 text-emerald-100/80 hover:border-emerald-400/50'
                    }`}
                  >
                    <span
                      className={`relative inline-flex h-4 w-7 items-center rounded-full transition ${
                        genRasterImg ? 'bg-emerald-400' : 'bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition ${
                          genRasterImg ? 'translate-x-3.5' : 'translate-x-0.5'
                        }`}
                      />
                    </span>
                    <FileImage className="h-3.5 w-3.5 text-[#D4AF37]" />
                    <span>Générer Blueprint HD (Imagen 3 / SVG)</span>
                  </button>
                  <span className="hidden items-center gap-1.5 font-mono text-[10px] text-emerald-200/70 xl:inline-flex">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    Zod v4 · ISO 3952 + 8 SysML (incl. PAR)
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={mechBusy || (!mechPrompt.trim() && !mechImage)}
                  className="hero-cta-primary inline-flex items-center gap-2.5 rounded-2xl border border-[#D4AF37]/70 px-7 py-2.5 font-display text-sm font-black tracking-wide text-[#020d08] shadow-[0_0_38px_-6px_rgba(16,185,129,0.85),0_0_20px_-8px_rgba(212,175,55,0.75)] transition hover:brightness-110 disabled:opacity-45 cursor-pointer"
                  style={{
                    background: 'linear-gradient(100deg, #059669 0%, #10b981 36%, #34d399 62%, #D4AF37 100%)',
                  }}
                >
                  {mechBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      12 Agents en forge…
                    </>
                  ) : (
                    <>
                      <Wand2 className="h-4 w-4" />
                      Forger le schéma {mechImage ? 'depuis l’image' : 'IA'}
                    </>
                  )}
                </button>
              </div>

              {mechBusy && (
                <div className="mt-3 overflow-hidden rounded-full bg-black/50 p-0.5">
                  <div className="h-1.5 w-full animate-pulse rounded-full bg-gradient-to-r from-emerald-500 via-[#D4AF37] to-emerald-400" />
                </div>
              )}

              {mechError && (
                <div className="mt-3 rounded-xl border border-rose-500/45 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
                  {mechError}
                </div>
              )}
            </form>

            {/* Mission 1 Result Panel */}
            {mechResult && mechAnalysis && (
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                className="doom-metal-panel-gold overflow-hidden rounded-xl"
              >
                {/* Header */}
                <div className="doom-brushed-bar flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md border border-amber-300/45 bg-amber-400/15 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase text-amber-200">
                        {mechResult.modelUsed}
                      </span>
                      <span className="rounded-md border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[9.5px] text-emerald-200">
                        N={mechAnalysis.N} · L={mechAnalysis.L} · γ={mechAnalysis.gamma} · m={mechAnalysis.m} · h={mechAnalysis.h}
                      </span>
                    </div>
                    <h3 className="mt-1 font-display text-lg font-bold text-white">
                      {mechResult.project.name}
                    </h3>
                    <p className="text-xs text-emerald-100/75">{mechResult.summary}</p>
                  </div>

                  {/* Preview sub-tabs */}
                  <div className="inline-flex rounded-xl border border-emerald-500/30 bg-[#030b08]/85 p-1 font-mono text-[10.5px]">
                    {(
                      [
                        ['anim', 'Cinématique Animée'],
                        ['blueprint', 'Image Blueprint HD'],
                        ['sysml', '7 Diagrammes SysML'],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setMechPreviewTab(k)}
                        className={`rounded-lg px-3 py-1 font-semibold transition cursor-pointer ${
                          mechPreviewTab === k
                            ? 'bg-emerald-400 text-[#03100a]'
                            : 'text-emerald-200/80 hover:text-white'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Body */}
                <div className="p-5">
                  {mechPreviewTab === 'anim' && (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                      <div className="relative overflow-hidden rounded-2xl border border-emerald-500/30 bg-[#030907] lg:col-span-8">
                        <div className="h-[340px] w-full">
                          <MiniKinematicPreview
                            project={mechResult.project}
                            view={mechView}
                            animate={mechPlaying}
                            className="h-full w-full"
                          />
                        </div>
                        <div className="absolute right-3 top-3 flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setMechPlaying((v) => !v)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-[#051811]/85 px-2.5 py-1 font-mono text-[10px] text-emerald-200"
                          >
                            {mechPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                            {mechPlaying ? 'Pause' : 'Animer'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setMechView((v) => (v === 'xy' ? 'iso' : 'xy'))}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-300/40 bg-[#171205]/85 px-2.5 py-1 font-mono text-[10px] text-amber-200"
                          >
                            {mechView === 'xy' ? <Box className="h-3 w-3" /> : <Compass className="h-3 w-3" />}
                            {mechView === 'xy' ? 'Vue 3D ISO' : 'Vue 2D XY'}
                          </button>
                        </div>
                      </div>
                      <div className="space-y-2.5 lg:col-span-4">
                        <div className="font-mono text-[10px] font-bold uppercase text-amber-300">
                          Liaisons détectées ({mechResult.project.joints.length})
                        </div>
                        <div className="max-h-[280px] space-y-1.5 overflow-y-auto pr-1">
                          {mechResult.project.joints.map((j) => (
                            <div
                              key={j.id}
                              className="flex items-center justify-between rounded-xl border border-emerald-500/20 bg-[#030a07]/85 px-3 py-2 text-xs"
                            >
                              <div>
                                <div className="font-bold text-white">
                                  {j.id} ({j.centerLabel}) · {JOINT_CATALOG[j.type]?.shortLabel ?? j.type}
                                </div>
                                <div className="font-mono text-[10px] text-emerald-300/80">
                                  {j.solid1} ↔ {j.solid2} · axe {j.axis}
                                </div>
                              </div>
                              <span className="rounded bg-amber-400/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
                                {j.ddl} ddl
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {mechPreviewTab === 'blueprint' && (
                    <div className="space-y-3">
                      {mechResult.generatedImageUrl ? (
                        <img
                          src={mechResult.generatedImageUrl}
                          alt="Gemini Imagen Blueprint"
                          className="mx-auto max-h-[420px] rounded-2xl border border-amber-300/45 shadow-2xl"
                        />
                      ) : (
                        <div
                          className="overflow-hidden rounded-2xl border border-emerald-400/40 bg-[#040b09]"
                          dangerouslySetInnerHTML={{ __html: mechResult.blueprintSvg }}
                        />
                      )}
                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            downloadFile(
                              mechResult.blueprintSvg,
                              `${slugify(mechResult.project.name)}-blueprint.svg`,
                              'image/svg+xml'
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Télécharger SVG Vectoriel
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            exportBlueprintPng4K(mechResult.blueprintSvg, mechResult.project.name)
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-300 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-200"
                        >
                          <FileImage className="h-3.5 w-3.5" />
                          Télécharger PNG HD (2400px)
                        </button>
                      </div>
                    </div>
                  )}

                  {mechPreviewTab === 'sysml' && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1">
                          {(
                            [
                              ['bdd', 'REQ/BDD/IBD'],
                              ['stm', 'STM · États'],
                              ['seq', 'SEQ · Séquence'],
                              ['uc', 'UC · Utilisateur'],
                              ['act', 'ACT · Activité'],
                            ] as const
                          ).map(([k, lbl]) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => setMechSysmlKind(k)}
                              className={`rounded-lg border px-2.5 py-1 font-mono text-[10.5px] font-bold transition cursor-pointer ${
                                mechSysmlKind === k
                                  ? 'border-amber-300 bg-amber-400/20 text-amber-100'
                                  : 'border-emerald-500/25 bg-[#030b08] text-emerald-200/75 hover:text-white'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            downloadFile(
                              mechMermaidCode,
                              `${slugify(mechResult.project.name)}-${mechSysmlKind}.mmd`
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 px-2.5 py-1 font-mono text-[10px] text-emerald-200"
                        >
                          <Download className="h-3 w-3" />
                          Exporter .mmd
                        </button>
                      </div>
                      <pre className="max-h-[300px] overflow-auto rounded-2xl border border-emerald-500/30 bg-[#030907] p-4 font-mono text-[11px] leading-relaxed text-emerald-200">
                        {mechMermaidCode}
                      </pre>
                    </div>
                  )}

                  {/* Action Footer */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-500/20 pt-4">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenMechInEditor(mechResult.project, 'kinematics', true)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-black text-[#03100a] hover:bg-emerald-300 cursor-pointer"
                      >
                        <Cog className="h-3.5 w-3.5" />
                        Éditer dans Schéma ISO
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenMechInEditor(mechResult.project, 'sysml-stm', false)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/50 bg-amber-400/15 px-3.5 py-2 text-xs font-bold text-amber-100 hover:bg-amber-400/25 cursor-pointer"
                      >
                        <Boxes className="h-3.5 w-3.5" />
                        Éditer les 7 diagrammes SysML
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenMechInEditor(mechResult.project, 'joints', false)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-[#061c14] px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/50 cursor-pointer"
                      >
                        <GitFork className="h-3.5 w-3.5" />
                        Graphe &amp; Torseurs
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={savingCloud}
                      onClick={async () => {
                        if (!isAuthenticated) {
                          onOpenAuthModal();
                          return;
                        }
                        setSavingCloud(true);
                        try {
                          await onSaveToCloud(mechResult.project, true);
                        } finally {
                          setSavingCloud(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 cursor-pointer"
                    >
                      {savingCloud ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CloudUpload className="h-3.5 w-3.5" />}
                      Sauver Supabase
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </motion.div>
        ) : (
          <motion.div
            key="m2"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.28 }}
            className="mt-5 space-y-5"
          >
            {/* Mission 2 Panoramic Command Dock (Prompt | Laser | Whiteboard Scanner) */}
            <form
              onSubmit={(e) => void handleRunMission2(e)}
              className="relative overflow-hidden rounded-3xl border border-emerald-400/32 p-5 shadow-[0_28px_72px_-18px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(255,255,255,0.12)] sm:p-6"
              style={{
                background: 'rgba(4, 16, 11, 0.64)',
                backdropFilter: 'blur(26px)',
                WebkitBackdropFilter: 'blur(26px)',
              }}
            >
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_1px_340px]">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-emerald-300">
                      01 // Prompt System Design (services, QPS, SQL/NoSQL, IA…)
                    </label>
                    <span className="font-mono text-[9.5px] tabular-nums text-emerald-200/65">
                      ~{Math.max(0, Math.ceil(sdPrompt.trim().length / 4))} tokens
                    </span>
                  </div>
                  <div className="flex overflow-hidden rounded-2xl border border-emerald-400/30 bg-[#020906]/78 transition focus-within:border-[#D4AF37]/75 focus-within:ring-2 focus-within:ring-emerald-400/20">
                    <div
                      aria-hidden="true"
                      className="select-none border-r border-emerald-500/15 bg-black/25 px-2.5 py-3 text-right font-mono text-[10px] leading-[1.62] tabular-nums text-emerald-400/40"
                    >
                      <div>01</div>
                      <div>02</div>
                      <div>03</div>
                      <div>04</div>
                    </div>
                    <textarea
                      rows={4}
                      value={sdPrompt}
                      onChange={(e) => setSdPrompt(e.target.value)}
                      placeholder="Décrivez votre architecture logicielle ou cloud : services, trafic estimé, bases SQL/NoSQL, cache, files de messages, sécurité…"
                      className="w-full resize-y bg-transparent px-3.5 py-3 text-sm leading-relaxed text-white placeholder-emerald-200/38 outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {SD_QUICK_CHIPS.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() =>
                          setSdPrompt((prev) =>
                            prev.trim() ? `${prev.trim()}\n• ${chip.snippet}` : chip.snippet
                          )
                        }
                        className="rounded-full border border-emerald-400/28 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] font-medium text-emerald-200 transition hover:border-[#D4AF37]/70 hover:bg-emerald-500/20 hover:text-white cursor-pointer"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Vertical Emerald Laser Divider */}
                <div
                  aria-hidden="true"
                  className="hidden h-full w-px lg:block"
                  style={{
                    background:
                      'linear-gradient(180deg, transparent 0%, rgba(16,185,129,0.7) 25%, rgba(212,175,55,0.65) 55%, rgba(16,185,129,0.5) 82%, transparent 100%)',
                    boxShadow: '0 0 14px rgba(16,185,129,0.55)',
                  }}
                />

                {/* Optional Whiteboard Scanner */}
                <div className="flex flex-col justify-between gap-2.5">
                  <div className="font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#D4AF37]">
                    02 // Croquis / Tableau Blanc
                  </div>
                  <div
                    onClick={() => sdFileRef.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      void handleImagePick(e.dataTransfer.files?.[0], setSdImage);
                    }}
                    className="group relative flex min-h-[144px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border border-[#D4AF37]/32 bg-[#020906]/70 p-3 text-center transition hover:border-emerald-400/75"
                  >
                    <span aria-hidden="true" className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 border-l-2 border-t-2 border-emerald-400/75" />
                    <span aria-hidden="true" className="pointer-events-none absolute right-2 top-2 h-3.5 w-3.5 border-r-2 border-t-2 border-[#D4AF37]/75" />
                    <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 h-3.5 w-3.5 border-b-2 border-l-2 border-[#D4AF37]/75" />
                    <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 h-3.5 w-3.5 border-b-2 border-r-2 border-emerald-400/75" />
                    <input
                      ref={sdFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleImagePick(e.target.files?.[0], setSdImage);
                        e.target.value = '';
                      }}
                    />
                    {sdImage ? (
                      <>
                        <div className="pointer-events-none absolute inset-x-2 inset-y-2 overflow-hidden rounded-lg">
                          <div className="doom-vision-laser h-0.5 w-full bg-gradient-to-r from-transparent via-[#2ee59d] to-transparent shadow-[0_0_14px_#10B981]" />
                        </div>
                        <img src={sdImage.dataUrl} alt={sdImage.name} className="relative z-10 max-h-24 rounded-lg object-contain" />
                        <span className="relative z-10 mt-1 max-w-[190px] truncate font-mono text-[10px] text-emerald-200">
                          {sdImage.name}
                        </span>
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setSdImage(null);
                          }}
                          className="absolute right-2 top-2 z-20 rounded-full bg-black/80 p-1 text-rose-300"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <ImagePlus className="h-7 w-7 text-[#D4AF37]/90 transition group-hover:scale-110 group-hover:text-emerald-300" />
                        <span className="mt-1.5 text-xs font-semibold text-white">
                          Importer un schéma d’architecture
                        </span>
                        <span className="mt-0.5 font-mono text-[9.5px] text-emerald-200/60">
                          Converti en topologie 2D &amp; 3D WebGL
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-emerald-400/20 pt-4">
                <span className="font-mono text-[10.5px] text-emerald-200/75">
                  Rendu simultané : <strong className="text-white">React Flow 2D</strong> + <strong className="text-emerald-300">Three.js WebGL 3D</strong> + calcul QPS/Stockage/SPOF
                </span>
                <button
                  type="submit"
                  disabled={sdBusy || (!sdPrompt.trim() && !sdImage)}
                  className="hero-cta-primary inline-flex items-center gap-2 rounded-2xl border border-[#D4AF37]/75 px-7 py-2.5 font-display text-sm font-black tracking-wide text-[#020d08] shadow-[0_0_36px_-6px_rgba(212,175,55,0.75)] transition hover:brightness-110 disabled:opacity-45 cursor-pointer"
                  style={{
                    background: 'linear-gradient(100deg, #D4AF37 0%, #34d399 52%, #059669 100%)',
                  }}
                >
                  {sdBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Génération 2D/3D…
                    </>
                  ) : (
                    <>
                      <Network className="h-4 w-4" />
                      Générer System Design (2D &amp; 3D)
                    </>
                  )}
                </button>
              </div>
              {sdError && (
                <div className="mt-3 rounded-xl border border-rose-500/45 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
                  {sdError}
                </div>
              )}
            </form>

            {/* Mission 2 Interactive 2D / 3D Result */}
            {sdResult && sdMetrics && (
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                className="doom-metal-panel-gold overflow-hidden rounded-xl"
              >
                <div className="doom-brushed-bar flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md border border-amber-300/45 bg-amber-400/15 px-2 py-0.5 font-mono text-[9.5px] font-bold text-amber-200">
                        {sdResult.modelUsed}
                      </span>
                      <span className="rounded-md border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[9.5px] text-emerald-200">
                        QPS pic {formatCompact(sdMetrics.peakQps)}/s · Stockage {formatStorageTb(sdMetrics.retentionReplicatedTb)}
                      </span>
                    </div>
                    <h3 className="mt-1 font-display text-lg font-bold text-white">
                      {sdResult.blueprint.name}
                    </h3>
                    <p className="text-xs text-emerald-100/75">{sdResult.summary}</p>
                  </div>

                  <div className="inline-flex rounded-xl border border-emerald-500/30 bg-[#030b08]/85 p-1 font-mono text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => setSdViewMode('live3d')}
                      className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 font-bold transition cursor-pointer ${
                        sdViewMode === 'live3d'
                          ? 'bg-emerald-400 text-[#03100a]'
                          : 'text-emerald-200/80 hover:text-white'
                      }`}
                    >
                      <Box className="h-3.5 w-3.5" />
                      3D WebGL Live
                    </button>
                    <button
                      type="button"
                      onClick={() => setSdViewMode('flow2d')}
                      className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 font-bold transition cursor-pointer ${
                        sdViewMode === 'flow2d'
                          ? 'bg-amber-300 text-[#03100a]'
                          : 'text-emerald-200/80 hover:text-white'
                      }`}
                    >
                      <Layers className="h-3.5 w-3.5" />
                      2D Éditable
                    </button>
                    <button
                      type="button"
                      onClick={() => setSdViewMode('mermaid')}
                      className={`rounded-lg px-3 py-1 font-semibold transition cursor-pointer ${
                        sdViewMode === 'mermaid'
                          ? 'bg-emerald-500/35 text-white'
                          : 'text-emerald-200/80 hover:text-white'
                      }`}
                    >
                      Mermaid
                    </button>
                  </div>
                </div>

                <div className="p-4">
                  {sdViewMode === 'live3d' ? (
                    <SystemDesignLive3D blueprint={sdResult.blueprint} theme="doom" heightClass="h-[480px]" />
                  ) : sdViewMode === 'flow2d' ? (
                    <SystemDesignVisualStudio
                      blueprint={sdResult.blueprint}
                      compact
                      onChangeBlueprint={(updater) =>
                        setSdResult((prev) =>
                          prev ? { ...prev, blueprint: updater(prev.blueprint) } : prev
                        )
                      }
                      onNotify={onNotify}
                    />
                  ) : (
                    <pre className="max-h-[420px] overflow-auto rounded-2xl border border-emerald-500/30 bg-[#030907] p-4 font-mono text-[11px] leading-relaxed text-emerald-200">
                      {generateSystemDesignMermaid(sdResult.blueprint)}
                    </pre>
                  )}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-500/20 pt-3">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenSystemDesign(sdResult.blueprint, 'flow2d')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-black text-[#03100a] hover:bg-emerald-300 cursor-pointer"
                      >
                        Ouvrir dans System Design Studio (2D)
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenSystemDesign(sdResult.blueprint, 'live3d')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/50 bg-amber-400/15 px-3.5 py-2 text-xs font-bold text-amber-100 hover:bg-amber-400/25 cursor-pointer"
                      >
                        <Box className="h-3.5 w-3.5" />
                        Plein écran 3D WebGL
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          downloadFile(
                            generateSystemDesignMarkdown(
                              sdResult.blueprint,
                              sdMetrics,
                              auditSystemDesign(sdResult.blueprint, sdMetrics)
                            ),
                            `${slugify(sdResult.blueprint.name)}-adr.md`
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 px-2.5 py-1.5 font-mono text-[10px] text-emerald-200 hover:bg-emerald-500/15"
                      >
                        <Download className="h-3 w-3" />
                        .md
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadFile(
                            JSON.stringify(sdResult.blueprint, null, 2),
                            `${slugify(sdResult.blueprint.name)}.sysdesign.json`,
                            'application/json'
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 px-2.5 py-1.5 font-mono text-[10px] text-emerald-200 hover:bg-emerald-500/15"
                      >
                        <Download className="h-3 w-3" />
                        .json
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
