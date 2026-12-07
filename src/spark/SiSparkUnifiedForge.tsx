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
    <div className="mx-auto max-w-[1120px] space-y-6 pb-12">
      {/* ====================================================================
       * 1. SOVEREIGN DOOM CATHEDRAL HERO & EMBLEM CREST — SI-SPARK
       * ================================================================== */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-3xl border border-amber-300/35 bg-[#04110c]/75 px-5 py-7 text-center shadow-[0_32px_90px_-24px_rgba(0,0,0,0.88)] backdrop-blur-xl sm:px-8 sm:py-9"
      >
        {/* Layered Doom Cathedral Artwork Showcase inside Hero */}
        <img
          src="/doom-spark-cathedral.jpg"
          alt="Doom Sanctum Cathedral"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-50 mix-blend-lighten"
          style={{ filter: 'brightness(1.12) contrast(1.08) saturate(1.14)' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 72% 72% at 50% 35%, rgba(6,32,23,0.34) 0%, rgba(3,11,8,0.86) 82%), linear-gradient(180deg, rgba(4,16,12,0.52) 0%, rgba(4,14,10,0.82) 100%)',
          }}
        />
        {/* Corner Latverian gold precision filigree ticks */}
        <span aria-hidden="true" className="pointer-events-none absolute left-4 top-4 h-5 w-5 border-l-2 border-t-2 border-amber-300/65" />
        <span aria-hidden="true" className="pointer-events-none absolute right-4 top-4 h-5 w-5 border-r-2 border-t-2 border-emerald-400/65" />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-4 left-4 h-5 w-5 border-b-2 border-l-2 border-emerald-400/65" />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-4 right-4 h-5 w-5 border-b-2 border-r-2 border-amber-300/65" />

        <div className="relative z-10 flex flex-col items-center">
          {/* Sovereign Dual Emblem Crest (SI-Spark + Gold Seal) */}
          <div className="mb-4 flex items-center gap-3">
            <div className="hidden h-px w-14 bg-gradient-to-r from-transparent to-amber-300/70 sm:block" />
            <div className="relative flex h-20 w-20 items-center justify-center rounded-2xl border-2 border-amber-300/70 bg-gradient-to-br from-[#0c3f2b] via-[#04140e] to-[#231907] p-2.5 shadow-[0_0_50px_-6px_rgba(32,184,121,0.85),inset_0_1px_0_rgba(255,255,255,0.22)]">
              <img
                src="/spark-logo.png"
                alt="Emblème SI-Spark"
                className="h-full w-full object-contain drop-shadow-[0_0_14px_rgba(46,229,157,0.75)]"
              />
              <span className="absolute -bottom-2 -right-2 flex h-7 w-7 items-center justify-center rounded-lg border border-amber-300/80 bg-[#07110d] p-1 shadow-lg">
                <img src="/brand-logo-gold.png" alt="Sceau Or SI-STUDIO" className="h-full w-full object-contain" />
              </span>
            </div>
            <div className="hidden h-px w-14 bg-gradient-to-l from-transparent to-emerald-400/70 sm:block" />
          </div>

          <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/50 bg-[#04140e]/85 px-4 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-200 shadow-[0_8px_28px_rgba(0,0,0,0.55)] backdrop-blur-xl">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            <span>DOOM SANCTUM IA · LATVERIA FORGE</span>
            <span
              className={`h-2 w-2 rounded-full ${
                activeAiState === 'PROCESSING'
                  ? 'animate-ping bg-amber-300'
                  : activeAiState === 'ERROR'
                    ? 'bg-rose-400'
                    : 'bg-[#20B879] shadow-[0_0_8px_#20B879]'
              }`}
            />
          </div>

          <h1 className="mt-3.5 font-display text-5xl font-bold tracking-[0.06em] text-white drop-shadow-[0_8px_36px_rgba(0,0,0,0.92)] sm:text-6xl lg:text-[66px]">
            SI-
            <span className="bg-gradient-to-r from-[#2ee59d] via-[#fbbf24] to-[#20B879] bg-clip-text text-transparent">
              SPARK
            </span>
          </h1>

          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-100/95 sm:text-[15px]">
            Transformez un{' '}
            <strong className="font-semibold text-white">prompt ou une image</strong> en schéma
            cinématique{' '}
            <span className="font-semibold text-emerald-300">ISO 3952 (20 liaisons)</span>, suite{' '}
            <span className="font-semibold text-white">SysML (7 diagrammes)</span> ou architecture{' '}
            <span className="font-semibold text-amber-300">System Design 2D &amp; 3D WebGL</span>.
          </p>

          {/* Compact Dual Doom Visual Cards */}
          <div className="mt-5 grid w-full max-w-xl grid-cols-2 gap-2.5 text-left font-mono text-[9.5px]">
            <div className="relative overflow-hidden rounded-xl border border-emerald-400/35 bg-[#04140e]/85 p-2.5">
              <img
                src="/doom-spark-bg.jpg"
                alt="Sanctum Emeraude"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30"
              />
              <div className="relative z-10 flex items-center justify-between">
                <span className="font-bold text-emerald-300">12 AGENTS IA</span>
                <span className="text-amber-200">LANGGRAPH</span>
              </div>
              <div className="relative z-10 mt-0.5 text-[9px] text-slate-300">
                Synthèse ISO 3952 &amp; audit SysML
              </div>
            </div>
            <div className="relative overflow-hidden rounded-xl border border-amber-300/35 bg-[#04140e]/85 p-2.5">
              <img
                src="/doom-spark-cathedral.jpg"
                alt="Cathédrale Latveria"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
              />
              <div className="relative z-10 flex items-center justify-between">
                <span className="font-bold text-amber-300">14 PROVIDERS</span>
                <span className="text-emerald-300">FREELLM</span>
              </div>
              <div className="relative z-10 mt-0.5 text-[9px] text-slate-300">
                Cascade Gemini · Groq · Mistral
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {activeAiState === 'PROCESSING' && (
              <div className="rounded-full border border-emerald-400/50 bg-[#041911]/90 px-4 py-1.5 text-emerald-200 backdrop-blur-xl">
                <LatticeLoader
                  label="Synthèse SI-Spark"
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
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 font-mono text-[11px] font-semibold shadow-[0_8px_28px_rgba(0,0,0,0.55)] backdrop-blur-xl transition cursor-pointer ${
                hasKey
                  ? 'border-emerald-400/60 bg-[#052419]/85 text-emerald-200 hover:border-emerald-300'
                  : 'border-amber-300/50 bg-[#05110e]/85 text-amber-200 hover:border-amber-300 hover:bg-[#081a15]/90'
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
        </div>
      </motion.section>

      {/* ====================================================================
       * 2. DUAL CORE MISSION SELECTOR (Smoked Frosted Glass · Emerald · Gold)
       * ================================================================== */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {(
          [
            {
              id: 'mech_sysml' as const,
              num: 'MISSION 01',
              title: 'Schéma Cinématique & SysML',
              desc: 'Prompt ou Photo/Croquis d’un système → ISO 3952 animé (20 liaisons) + 7 diagrammes SysML + Blueprint HD.',
              Icon: Cog,
            },
            {
              id: 'system_design' as const,
              num: 'MISSION 02',
              title: 'System Design 2D & 3D WebGL',
              desc: 'Prompt d’architecture informatique → Topologie cloud interactive 2D React Flow + 3D Three.js.',
              Icon: Network,
            },
          ] as const
        ).map(({ id, num, title, desc, Icon }) => {
          const active = mission === id;
          return (
            <motion.button
              key={id}
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.995 }}
              onClick={() => setMission(id)}
              className={`group relative overflow-hidden rounded-2xl border p-5 text-left backdrop-blur-xl transition cursor-pointer ${
                active
                  ? 'border-amber-300/65 bg-[#061812]/80 shadow-[0_16px_44px_-12px_rgba(32,184,121,0.5)]'
                  : 'border-white/15 bg-[#050e0c]/74 hover:border-emerald-300/45 hover:bg-[#061410]/80'
              }`}
            >
              {active && (
                <motion.div
                  layoutId="spark-mission-bar"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-x-0 top-0 h-[2.5px] bg-gradient-to-r from-[#20B879] via-amber-300 to-[#20B879]"
                />
              )}
              <div className="flex items-start gap-3.5">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition ${
                    active
                      ? 'border-amber-300/55 bg-emerald-500/20 text-emerald-200'
                      : 'border-white/15 bg-black/45 text-slate-300 group-hover:border-emerald-400/40 group-hover:text-emerald-200'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-mono flex items-center gap-2 text-[10px] font-bold tracking-[0.2em] text-amber-300">
                    <span>{num}</span>
                    {active && (
                      <span className="rounded-full border border-emerald-400/55 bg-emerald-500/25 px-2 py-0.5 text-[8.5px] text-emerald-200">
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
       * 3. ACTIVE MISSION WORKSPACE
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
            {/* Prompt + Image Upload Frosted Smoked-Glass Panel */}
            <form
              onSubmit={(e) => void handleRunMission1(e)}
              className="rounded-2xl border border-emerald-400/28 bg-[#05100d]/80 p-5 shadow-[0_20px_54px_-16px_rgba(0,0,0,0.75)] backdrop-blur-xl sm:p-6"
            >
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Text Prompt */}
                <div className="space-y-3 lg:col-span-8">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-emerald-300">
                      1. Décrivez votre mécanisme ou système (cotes mm, liaisons, entrées/sorties)
                    </label>
                    <div className="inline-flex rounded-lg border border-emerald-500/30 bg-[#030a07]/80 p-0.5 font-mono text-[10px]">
                      {(
                        [
                          ['both', 'ISO + 7 SysML'],
                          ['iso', 'ISO 3952'],
                          ['sysml', 'SysML (7 diag.)'],
                        ] as const
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setMechTarget(k)}
                          className={`rounded-md px-2 py-0.5 transition cursor-pointer ${
                            mechTarget === k
                              ? 'bg-emerald-500/30 font-bold text-emerald-100'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    rows={4}
                    value={mechPrompt}
                    onChange={(e) => setMechPrompt(e.target.value)}
                    placeholder="Décrivez librement votre système : solides, liaisons ISO 3952, dimensions (mm), efforts, entrées/sorties, exigences SysML…"
                    className="w-full rounded-2xl border border-emerald-400/30 bg-[#030a07]/80 px-4 py-3 text-sm text-white placeholder-emerald-200/40 outline-none transition focus:border-amber-300/70 focus:ring-2 focus:ring-emerald-400/25"
                  />
                  <p className="font-mono text-[10px] text-emerald-200/60">
                    Mode création directe · Aucun modèle imposé — précisez votre propre mécanisme ou importez une photo/croquis à droite.
                  </p>
                </div>

                {/* Image / Photo Dropzone (Gemini Vision!) */}
                <div className="flex flex-col justify-between gap-3 lg:col-span-4">
                  <div className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-amber-300">
                    2. Ou importez une image du système (Vision)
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
                    className={`relative flex min-h-[126px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed p-3 text-center transition ${
                      mechImage
                        ? 'border-emerald-400/75 bg-emerald-950/40'
                        : 'border-amber-400/35 bg-[#030a07]/70 hover:border-emerald-400/70 hover:bg-[#061811]/70'
                    }`}
                  >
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
                        <img
                          src={mechImage.dataUrl}
                          alt={mechImage.name}
                          className="max-h-24 rounded-lg object-contain shadow-lg"
                        />
                        <div className="mt-1.5 flex items-center gap-1.5 font-mono text-[10px] text-emerald-200">
                          <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                          <span className="max-w-[180px] truncate">{mechImage.name}</span>
                        </div>
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setMechImage(null);
                          }}
                          className="absolute right-2 top-2 rounded-full bg-black/75 p-1 text-rose-300 hover:bg-rose-500 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <ImagePlus className="h-7 w-7 text-amber-300/85" />
                        <span className="mt-1.5 text-xs font-semibold text-white">
                          Glisser une photo / croquis CAD
                        </span>
                        <span className="mt-0.5 font-mono text-[9.5px] text-emerald-200/60">
                          PNG · JPG · WebP → Gemini Vision ISO 3952
                        </span>
                      </>
                    )}
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-emerald-500/25 bg-[#030a07]/65 px-3 py-1.5 text-[11px] text-emerald-100/90">
                    <input
                      type="checkbox"
                      checked={genRasterImg}
                      onChange={(e) => setGenRasterImg(e.target.checked)}
                      className="accent-emerald-400"
                    />
                    <FileImage className="h-3.5 w-3.5 text-amber-300" />
                    <span>Générer aussi une image Blueprint HD (Imagen 3 / SVG)</span>
                  </label>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-emerald-500/20 pt-4">
                <div className="flex items-center gap-2 font-mono text-[10.5px] text-emerald-200/75">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <span>
                    Sortie structurée Zod v4 · Éditable dans <strong className="text-white">Schéma ISO</strong> &amp; <strong className="text-white">SysML (REQ/BDD/IBD/STM/SEQ/UC/ACT)</strong>
                  </span>
                </div>
                <button
                  type="submit"
                  disabled={mechBusy || (!mechPrompt.trim() && !mechImage)}
                  className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 via-teal-300 to-amber-300 px-6 py-2.5 font-display text-sm font-black text-[#03100a] shadow-[0_0_32px_-6px_rgba(16,185,129,0.85)] transition hover:brightness-110 disabled:opacity-45 cursor-pointer"
                >
                  {mechBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Forge IA en cours…
                    </>
                  ) : (
                    <>
                      <Wand2 className="h-4 w-4" />
                      Forger le schéma {mechImage ? 'depuis l’image' : 'IA'}
                    </>
                  )}
                </button>
              </div>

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
            {/* Mission 2 Prompt Card */}
            <form
              onSubmit={(e) => void handleRunMission2(e)}
              className="doom-metal-panel rounded-xl p-5"
            >
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="space-y-3 lg:col-span-8">
                  <label className="block font-mono text-[10.5px] font-bold uppercase tracking-wider text-emerald-300">
                    1. Décrivez votre System Design informatique (services, trafic, IA, base de données, temps réel…)
                  </label>
                  <textarea
                    rows={4}
                    value={sdPrompt}
                    onChange={(e) => setSdPrompt(e.target.value)}
                    placeholder="Décrivez votre architecture logicielle ou cloud : services, trafic estimé, bases SQL/NoSQL, cache, files de messages, sécurité…"
                    className="w-full rounded-2xl border border-emerald-400/30 bg-[#030a07]/80 px-4 py-3 text-sm text-white placeholder-emerald-200/40 outline-none transition focus:border-amber-300/70 focus:ring-2 focus:ring-emerald-400/25"
                  />
                  <p className="font-mono text-[10px] text-emerald-200/60">
                    Génération interactive React Flow 2D + Three.js 3D WebGL + export Eraser DSL / Mermaid / Markdown.
                  </p>
                </div>

                {/* Optional Whiteboard Image */}
                <div className="flex flex-col justify-between gap-2 lg:col-span-4">
                  <div className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-amber-300">
                    2. Croquis / tableau blanc (optionnel)
                  </div>
                  <div
                    onClick={() => sdFileRef.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      void handleImagePick(e.dataTransfer.files?.[0], setSdImage);
                    }}
                    className="relative flex min-h-[135px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-amber-400/35 bg-[#030a07]/70 p-3 text-center transition hover:border-emerald-400/70"
                  >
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
                        <img src={sdImage.dataUrl} alt={sdImage.name} className="max-h-24 rounded-lg object-contain" />
                        <span className="mt-1 max-w-[190px] truncate font-mono text-[10px] text-emerald-200">
                          {sdImage.name}
                        </span>
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setSdImage(null);
                          }}
                          className="absolute right-2 top-2 rounded-full bg-black/75 p-1 text-rose-300"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <ImagePlus className="h-7 w-7 text-amber-300/85" />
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

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-emerald-500/20 pt-4">
                <span className="font-mono text-[10.5px] text-emerald-200/75">
                  Rendu simultané : <strong className="text-white">React Flow 2D</strong> + <strong className="text-emerald-300">Three.js WebGL 3D</strong> + calcul QPS/Stockage/SPOF
                </span>
                <button
                  type="submit"
                  disabled={sdBusy || (!sdPrompt.trim() && !sdImage)}
                  className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-300 via-emerald-300 to-teal-400 px-6 py-2.5 font-display text-sm font-black text-[#03100a] shadow-[0_0_32px_-6px_rgba(245,158,11,0.75)] transition hover:brightness-110 disabled:opacity-45 cursor-pointer"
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
