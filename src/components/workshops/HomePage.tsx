import React, { useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import {
  ArrowRight,
  Sparkles,
  Cog,
  GitFork,
  Boxes,
  Network,
  Users,
  PenTool,
  Cloud,
  UploadCloud,
  CheckCircle2,
  ShieldCheck,
  FilePlus2,
  Zap,
  Wand2,
  Database,
  Workflow,
  Terminal,
  Bot,
  MessageSquareCode,
  Compass,
  Sliders,
  Layers,
  Server,
  FileDown,
  Keyboard,
  Box,
  Code2,
  Cpu,
} from 'lucide-react';
import type { JointType, MechaProject, WorkshopId } from '../../types/mecha';
import { JOINT_CATALOG } from '../../utils/mechanicalCalc';
import { Iso3952Symbol } from '../../engine/iso3952Symbols';
import { NeuralMeshCanvas } from '../ui/NeuralMeshCanvas';
import { BentoSpotlightCard } from '../ui/BentoSpotlightCard';
import {
  DEFAULT_WIZARD_PARAMS,
  buildMechanismFromWizard,
  type WizardArchetype,
} from '../../engine/customMechanismSolver';
import type { BackendHealthSnapshot } from '../TopNavHeader';
import type { SparkStudioMode } from './CinematicsSparkWorkshop';

const FEATURED_JOINTS: JointType[] = [
  'pivot',
  'glissiere',
  'helicoidale',
  'pivot_glissant',
  'rotule',
  'rotule_doigt',
  'appui_plan',
  'lineaire_annulaire',
  'lineaire_rectiligne',
  'ponctuelle',
  'engrenage',
  'encastrement',
  'courroie_poulie',
  'chaine_pignon',
  'came_galet',
  'cremaillere',
  'cardan',
  'ressort',
  'amortisseur',
  'verin',
];

const WORKFLOW_STEPS = [
  {
    num: '01',
    title: 'Ouvrir un espace vierge',
    desc: 'Lancez une feuille ISO 3952 libre, un projet SysML, une topologie System Design ou un prompt SI-Spark.',
    badge: 'CRÉATION LIBRE',
    accent: 'from-[#00F5D4] to-sky-400',
    border: 'border-cyan-400/25 hover:border-cyan-400/55',
    Icon: FilePlus2,
  },
  {
    num: '02',
    title: 'Modéliser & co-concevoir avec l’IA',
    desc: 'Placez vos 20 liaisons (palette Ctrl+K), dessinez les 7 diagrammes SysML ou pilotez les 12 Agents & Copilot.',
    badge: 'ÉDITEUR + IA',
    accent: 'from-[#20B879] to-emerald-300',
    border: 'border-emerald-400/25 hover:border-emerald-400/55',
    Icon: PenTool,
  },
  {
    num: '03',
    title: 'Calculer, auditer & exporter',
    desc: 'Vérifiez mobilité m, hyperstaticité h, torseurs, traçabilité SysML, puis exportez en SVG, JSON, XMI, Markdown ou Cloud.',
    badge: 'LIVRABLES PRO',
    accent: 'from-amber-400 to-orange-300',
    border: 'border-amber-400/25 hover:border-amber-400/55',
    Icon: ShieldCheck,
  },
] as const;

const STUDIO_PILLARS: Array<{
  id: string;
  tag: string;
  title: string;
  desc: string;
  styleNote: string;
  cta: string;
  accentHex: string;
  badgeCls: string;
  btnCls: string;
  metrics: string[];
  Icon: React.FC<{ className?: string }>;
  action: 'blank-iso' | 'spark' | 'sysml' | 'system-design';
}> = [
  {
    id: 'iso',
    tag: 'DRAFTING 2D / 3D',
    title: 'Cinématique ISO 3952',
    desc: 'Feuille de dessin technique vierge inspirée de schema-cinematique.com. Tracez vos solides, posez vos 20 liaisons normalisées et animez la cinématique.',
    styleNote: 'Grille millimétrée · Raccourcis 1-9, E, G, K, Ctrl+K',
    cta: 'Créer un schéma vierge',
    accentHex: '#00F5D4',
    badgeCls: 'border-cyan-400/35 bg-cyan-500/12 text-cyan-200',
    btnCls:
      'border-cyan-400/55 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25 hover:border-cyan-300',
    metrics: ['20 Liaisons', 'Torseurs', 'Grübler m / h'],
    Icon: Cog,
    action: 'blank-iso',
  },
  {
    id: 'spark',
    tag: 'FORGE IA MULTIMODALE',
    title: 'SI-Spark Studio',
    desc: 'Décrivez un mécanisme, importez une photo/croquis ou un cahier des charges pour générer un schéma ISO 3952, 7 diagrammes SysML ou un System Design 2D/3D.',
    styleNote: 'SI-CAD 3D · IDE Pro 3D (C#) · 12 Agents IA · 14 Providers LLM',
    cta: 'Ouvrir SI-Spark',
    accentHex: '#20B879',
    badgeCls: 'border-emerald-400/40 bg-emerald-500/14 text-emerald-200',
    btnCls:
      'border-emerald-400/60 bg-gradient-to-r from-[#0e6b4a] to-[#179668] text-white hover:brightness-110',
    metrics: ['SI-CAD 3D (PRO)', 'IDE Pro 3D (C#)', '14 API Providers'],
    Icon: Sparkles,
    action: 'spark',
  },
  {
    id: 'sysml',
    tag: 'SYSTEMS ENGINEERING',
    title: 'SysML Studio + Copilot',
    desc: 'Conception système guidée en 8 étapes avec Copilot Gemini sécurisé (validation Zod & approbation explicite). Mode Wireframe & Atrium Béton (bricelab.dev).',
    styleNote: 'REQ · BDD · IBD · STM · SEQ · UC · ACT',
    cta: 'Lancer SysML Studio',
    accentHex: '#34D399',
    badgeCls: 'border-teal-400/35 bg-teal-500/12 text-teal-200',
    btnCls:
      'border-teal-400/55 bg-teal-500/15 text-teal-100 hover:bg-teal-500/25 hover:border-teal-300',
    metrics: ['7 Diagrammes', 'Matrice Traça.', '8 Étapes IA'],
    Icon: Boxes,
    action: 'sysml',
  },
  {
    id: 'sd',
    tag: 'ARCHITECTURE CLOUD',
    title: 'System Design 2D & 3D',
    desc: 'Composez vos topologies microservices en React Flow 2D et Three.js 3D WebGL, catalogue de 10 bases de données SQL/NoSQL, éditeur Eraser DSL et LangGraph.',
    styleNote: 'Document | Both | Canvas · 10 SGBD · Export Mermaid',
    cta: 'Concevoir une architecture',
    accentHex: '#38BDF8',
    badgeCls: 'border-sky-400/35 bg-sky-500/12 text-sky-200',
    btnCls:
      'border-sky-400/55 bg-sky-500/15 text-sky-100 hover:bg-sky-500/25 hover:border-sky-300',
    metrics: ['2D + 3D WebGL', '10 Bases DB', 'Eraser + LangGraph'],
    Icon: Network,
    action: 'system-design',
  },
];

const ARCHETYPE_OPTIONS: Array<{
  id: WizardArchetype;
  label: string;
  desc: string;
  formula: string;
}> = [
  { id: 'arm_2r', label: 'Bras articulé 2R', desc: '2 pivots planaires en série', formula: 'm = 2' },
  { id: 'arm_3r', label: 'Bras robot 3R', desc: '3 pivots + effecteur', formula: 'm = 3' },
  { id: 'motor_slider', label: 'Moteur-Coulisseau', desc: 'Rotation → Translation', formula: 'L₁ / L₂' },
  { id: 'custom_4r', label: '4 Barres plan', desc: 'Quadri-articulé fermé', formula: 'Grashof' },
  { id: 'screw_nut', label: 'Vérin Vis-Écrou', desc: 'Liaison hélicoïdale', formula: 'x = p·θ/2π' },
  { id: 'gear_pair', label: 'Train d’engrenages', desc: 'Réducteur 2 axes', formula: 'r = -Z₁/Z₂' },
];

const TOOLBOX_SHORTCUTS: Array<{
  label: string;
  sub: string;
  badge: string;
  Icon: React.FC<{ className?: string }>;
  kind: 'workshop' | 'spark-mode' | 'console' | 'copilot';
  target: string;
}> = [
  {
    label: '20 Liaisons & Torseurs',
    sub: 'Repères, degrés de liberté & formules LaTeX',
    badge: 'ISO 3952',
    Icon: GitFork,
    kind: 'workshop',
    target: 'joints',
  },
  {
    label: 'SI-CAD (CAO 3D Pro)',
    sub: 'Three.js PBR, STEP/CadQuery, Cytoscape, IA Copilot',
    badge: 'PREMIUM',
    Icon: Box,
    kind: 'spark-mode',
    target: 'sicad',
  },
  {
    label: 'IDE Pro 3D (C# / Three.js)',
    sub: 'Monaco multi-fichiers, AST C#, GLSL, Effect',
    badge: 'PREMIUM',
    Icon: Code2,
    kind: 'spark-mode',
    target: 'ide3d',
  },
  {
    label: 'Ingestion Média / OCR',
    sub: 'Photo, PDF, croquis ou vidéo vers schéma',
    badge: 'VISION',
    Icon: UploadCloud,
    kind: 'workshop',
    target: 'ingestion',
  },
  {
    label: '12 Agents IA Spécialisés',
    sub: 'Inspecteur & exécution locale / LLM live',
    badge: 'AGENTS',
    Icon: Bot,
    kind: 'spark-mode',
    target: 'agents',
  },
  {
    label: 'API Router (14 Providers)',
    sub: 'Gemini, Groq, OpenRouter, Mistral, Ollama…',
    badge: 'GATEWAY',
    Icon: Server,
    kind: 'spark-mode',
    target: 'router',
  },
  {
    label: 'Muse CLI & Antigravity IDE',
    sub: 'Console interactive, commandes API & logs',
    badge: 'TERMINAL',
    Icon: Terminal,
    kind: 'console',
    target: 'console',
  },
  {
    label: 'Copilot IA & Audit QC',
    sub: 'Corrections assistées & contre-expertise',
    badge: 'AGENT 4',
    Icon: MessageSquareCode,
    kind: 'copilot',
    target: 'copilot',
  },
  {
    label: 'Multi-Work Cloud',
    sub: 'Sync temps réel Yjs CRDT + Supabase',
    badge: 'LIVE',
    Icon: Users,
    kind: 'workshop',
    target: 'workspace',
  },
  {
    label: 'Dossier & Exports',
    sub: 'Rapport ingénieur SVG, JSON, XMI, Python',
    badge: 'EXPORT',
    Icon: FileDown,
    kind: 'workshop',
    target: 'export',
  },
];

interface HomePageProps {
  isAuthenticated: boolean;
  userDisplayName: string | null;
  hasGeminiKey: boolean;
  openTabCount: number;
  backendHealth?: BackendHealthSnapshot;
  onNavigate: (w: WorkshopId) => void;
  onOpenProject: (project: MechaProject, openBuilder?: boolean) => void;
  onStartBlankBuilder: (preselectJoint?: JointType) => void;
  onOpenAuthModal: () => void;
  onOpenConsole?: () => void;
  onOpenCopilot?: () => void;
  onOpenSparkMode?: (mode: SparkStudioMode) => void;
  onOpenArduinoStudio?: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  isAuthenticated,
  userDisplayName,
  hasGeminiKey,
  openTabCount,
  backendHealth,
  onNavigate,
  onOpenProject,
  onStartBlankBuilder,
  onOpenAuthModal,
  onOpenConsole,
  onOpenCopilot,
  onOpenSparkMode,
  onOpenArduinoStudio,
}) => {
  const [hoveredJoint, setHoveredJoint] = useState<JointType>('pivot');
  const [quickArchetype, setQuickArchetype] = useState<WizardArchetype>('arm_2r');
  const [quickName, setQuickName] = useState('Mon Mécanisme');
  const [quickL1, setQuickL1] = useState(65);
  const [quickL2, setQuickL2] = useState(95);
  const [quickL3, setQuickL3] = useState(85);

  // Interactive smooth 3D mouse parallax + live HUD X/Y/Z telemetry for the Iron Man Spatial Hero
  const heroRef = useRef<HTMLElement>(null);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const smoothX = useSpring(rawX, { stiffness: 68, damping: 20, mass: 0.5 });
  const smoothY = useSpring(rawY, { stiffness: 68, damping: 20, mass: 0.5 });
  const bgX = useTransform(smoothX, [-1, 1], [16, -16]);
  const bgY = useTransform(smoothY, [-1, 1], [10, -10]);
  const bgRotateY = useTransform(smoothX, [-1, 1], [-3.2, 3.2]);
  const bgRotateX = useTransform(smoothY, [-1, 1], [2.4, -2.4]);
  const hudX = useTransform(smoothX, [-1, 1], [-10, 10]);
  const hudY = useTransform(smoothY, [-1, 1], [-7, 7]);
  const [cursorHud, setCursorHud] = useState<{ x: number; y: number; z: number }>({
    x: 142.0,
    y: 68.4,
    z: 12.6,
  });

  const handleHeroMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const rect = heroRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    rawX.set(nx);
    rawY.set(ny);
    setCursorHud({
      x: Number((142 + nx * 84).toFixed(1)),
      y: Number((68.4 - ny * 48).toFixed(1)),
      z: Number((12.6 + Math.hypot(nx, ny) * 18.5).toFixed(1)),
    });
  };

  const handleHeroMouseLeave = () => {
    rawX.set(0);
    rawY.set(0);
    setCursorHud({ x: 142.0, y: 68.4, z: 12.6 });
  };

  const activeJointMeta = JOINT_CATALOG[hoveredJoint];

  const handlePillarAction = (action: 'blank-iso' | 'spark' | 'sysml' | 'system-design') => {
    if (action === 'blank-iso') {
      onStartBlankBuilder();
    } else if (action === 'spark') {
      if (onOpenSparkMode) onOpenSparkMode('forge');
      else onNavigate('spark');
    } else if (action === 'sysml') {
      onNavigate('sysml-home');
    } else {
      onNavigate('system-design');
    }
  };

  const handleCreateCustomParametric = (e: React.FormEvent) => {
    e.preventDefault();
    const safeName = quickName.trim() || 'Mon Mécanisme';
    const created = buildMechanismFromWizard({
      ...DEFAULT_WIZARD_PARAMS,
      name: safeName,
      archetype: quickArchetype,
      l1: quickL1,
      l2: quickL2,
      l3: quickL3,
    });
    onOpenProject(created, true);
  };

  const apiOnline = backendHealth?.status === 'online';
  const totalProviders = backendHealth?.totalProviders ?? 14;
  const configuredProviders = backendHealth?.configuredProviders ?? 0;

  return (
    <div className="min-h-full bg-[#030508] text-slate-100">
      {/* ====================================================================
       * 1. IRON MAN SPATIAL HUD HERO + 60 FPS INTERACTIVE NEURAL MESH (V13)
       *    (Double alpha edge-dissolve · Volumetric cyan optic halo · 3D tilt ·
       *     Optic reticle 40s · CAD leader telemetry · 8s vertical laser scan)
       * ================================================================== */}
      <section
        ref={heroRef}
        onMouseMove={handleHeroMouseMove}
        onMouseLeave={handleHeroMouseLeave}
        className="relative flex min-h-[calc(100vh-3.5rem)] w-full items-center overflow-hidden border-b border-white/[0.08] bg-[#04080C]"
        style={{ perspective: '1200px' }}
      >
        {/* Deep obsidian radial atmosphere underneath armor */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 82% 68% at 73% 44%, rgba(10,20,42,0.96) 0%, #04080C 72%)',
          }}
        />

        {/* 3D Cursor-Reactive Parallax Iron Man Artwork with Double Alpha Edge-Dissolve */}
        <motion.div
          style={{
            x: bgX,
            y: bgY,
            rotateX: bgRotateX,
            rotateY: bgRotateY,
            transformStyle: 'preserve-3d',
            maskImage:
              'radial-gradient(ellipse 76% 86% at 75% 48%, rgba(0,0,0,1) 42%, rgba(0,0,0,0.68) 70%, transparent 100%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 76% 86% at 75% 48%, rgba(0,0,0,1) 42%, rgba(0,0,0,0.68) 70%, transparent 100%)',
          }}
          className="pointer-events-none absolute -inset-6 select-none will-change-transform"
          aria-hidden="true"
        >
          <motion.img
            src="/hero-bg.jpg"
            alt="SI-STUDIO Iron Man Engineering Hero"
            initial={{ scale: 1.06, opacity: 0.8 }}
            animate={{ scale: 1.03, opacity: 1 }}
            transition={{ duration: 0.95, ease: [0.22, 1, 0.36, 1] }}
            className="h-full w-full object-cover object-[78%_center] sm:object-[72%_center]"
            style={{
              filter: 'brightness(1.22) contrast(1.08) saturate(1.14)',
              maskImage:
                'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.18) 28%, rgba(0,0,0,0.88) 54%, rgba(0,0,0,1) 100%)',
              WebkitMaskImage:
                'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.18) 28%, rgba(0,0,0,0.88) 54%, rgba(0,0,0,1) 100%)',
            }}
          />
        </motion.div>

        {/* Horizontal edge-dissolve overlay (#04080C 0% -> transparent 55%) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, #04080C 0%, rgba(4,8,12,0.88) 28%, rgba(4,8,12,0.40) 46%, transparent 56%, rgba(4,8,12,0.16) 100%)',
          }}
        />
        {/* Vertical dissolve into navbar & lower bands */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(4,8,12,0.48) 0%, transparent 16%, transparent 74%, #030508 100%)',
          }}
        />

        {/* Synchronized Volumetric Cyan & Amber Optic Halo (mix-blend-mode: screen) */}
        <motion.div
          aria-hidden="true"
          style={{ x: hudX, y: hudY }}
          className="pointer-events-none absolute inset-0 z-[1] mix-blend-screen"
        >
          <div
            className="absolute right-[18%] top-[24%] h-[340px] w-[340px] rounded-full blur-[68px]"
            style={{
              background:
                'radial-gradient(circle, rgba(0,240,255,0.46) 0%, rgba(0,240,255,0.14) 38%, rgba(245,158,11,0.10) 64%, transparent 78%)',
            }}
          />
          <div
            className="absolute right-[9%] top-[44%] h-[280px] w-[280px] rounded-full blur-[86px]"
            style={{
              background:
                'radial-gradient(circle, rgba(245,158,11,0.22) 0%, rgba(0,240,255,0.08) 52%, transparent 76%)',
            }}
          />
        </motion.div>

        {/* Interactive 60 FPS HTML5 Canvas Neural Network extending to armor anchor points */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[2]"
          style={{
            maskImage:
              'linear-gradient(100deg, rgba(0,0,0,0.98) 0%, rgba(0,0,0,0.88) 48%, rgba(0,0,0,0.42) 78%, rgba(0,0,0,0.20) 100%)',
            WebkitMaskImage:
              'linear-gradient(100deg, rgba(0,0,0,0.98) 0%, rgba(0,0,0,0.88) 48%, rgba(0,0,0,0.42) 78%, rgba(0,0,0,0.20) 100%)',
          }}
        >
          <NeuralMeshCanvas
            density={1.0}
            cutRadius={142}
            primaryHex="#00F0FF"
            secondaryHex="#7000FF"
            opacity={0.86}
          />
        </div>

        {/* 8-Second Vertical Cyan Armor Laser Scan + Polygonal Wireframe Reveal (Right Half) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-[3] hidden w-[54%] overflow-hidden lg:block"
          style={{
            maskImage:
              'radial-gradient(ellipse 72% 78% at 58% 48%, rgba(0,0,0,1) 30%, transparent 82%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 72% 78% at 58% 48%, rgba(0,0,0,1) 30%, transparent 82%)',
          }}
        >
          <div
            className="hud-wireframe-reveal absolute inset-0"
            style={{
              backgroundImage:
                'linear-gradient(30deg, rgba(0,240,255,0.16) 1px, transparent 1px), linear-gradient(150deg, rgba(0,240,255,0.14) 1px, transparent 1px), linear-gradient(90deg, rgba(245,158,11,0.08) 1px, transparent 1px)',
              backgroundSize: '42px 42px',
            }}
          />
          <div
            className="hud-armor-laser absolute inset-x-0 top-0 h-20"
            style={{
              background:
                'linear-gradient(180deg, transparent 0%, rgba(0,240,255,0.08) 58%, rgba(0,240,255,0.58) 96%, rgba(255,255,255,0.95) 100%)',
              boxShadow: '0 4px 26px rgba(0,240,255,0.65)',
            }}
          />
        </div>

        {/* Ultra-fine Stark / ISO 3952 HUD Telemetry & Optic Reticle SVG Layer */}
        <motion.svg
          aria-hidden="true"
          style={{ x: hudX, y: hudY }}
          viewBox="0 0 1440 800"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 z-[4] hidden h-full w-full lg:block"
        >
          {/* Kinematic mesh-to-armor luminous bridge lines */}
          <g stroke="#00F0FF" strokeOpacity="0.28" strokeWidth="0.9" fill="none">
            <path d="M 650 310 L 820 285 L 985 335" strokeDasharray="4 6" />
            <path d="M 680 465 L 845 450 L 1010 410" strokeDasharray="3 5" />
            <path d="M 615 560 L 795 535 L 960 515" strokeOpacity="0.18" />
          </g>
          {[
            [650, 310],
            [820, 285],
            [985, 335],
            [845, 450],
            [1010, 410],
            [960, 515],
          ].map(([cx, cy], idx) => (
            <g key={idx}>
              <circle cx={cx} cy={cy} r="3" fill="#00F0FF" fillOpacity="0.85" />
              <circle cx={cx} cy={cy} r="7" fill="none" stroke="#00F0FF" strokeOpacity="0.32" strokeWidth="0.8" />
            </g>
          ))}

          {/* Concentric graduated optic reticle (centered near right-side cyan visor) */}
          <g transform="translate(1045, 332)">
            <g className="hud-spin-40">
              <circle r="76" fill="none" stroke="#00F0FF" strokeOpacity="0.32" strokeWidth="0.9" strokeDasharray="12 6 3 6" />
              <circle r="58" fill="none" stroke="#F59E0B" strokeOpacity="0.28" strokeWidth="0.75" strokeDasharray="24 14" />
              <line x1="-88" y1="0" x2="-68" y2="0" stroke="#00F0FF" strokeOpacity="0.65" strokeWidth="1" />
              <line x1="68" y1="0" x2="88" y2="0" stroke="#00F0FF" strokeOpacity="0.65" strokeWidth="1" />
              <line x1="0" y1="-88" x2="0" y2="-68" stroke="#00F0FF" strokeOpacity="0.65" strokeWidth="1" />
              <line x1="0" y1="68" x2="0" y2="88" stroke="#00F0FF" strokeOpacity="0.65" strokeWidth="1" />
            </g>
            <g className="hud-spin-rev-56">
              <circle r="102" fill="none" stroke="#00F0FF" strokeOpacity="0.16" strokeWidth="0.7" strokeDasharray="2 10" />
            </g>
            <circle r="3.2" fill="#00F0FF" fillOpacity="0.9" />
          </g>

          {/* CAD Dimension Leader Callouts */}
          <g fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" fontSize="9.5" letterSpacing="1.8">
            {/* Upper right leader */}
            <path d="M 1112 276 L 1168 220 L 1368 220" fill="none" stroke="#00F0FF" strokeOpacity="0.52" strokeWidth="0.9" />
            <circle cx="1112" cy="276" r="2.5" fill="#00F0FF" />
            <text x="1174" y="212" fill="#7DD3FC">ISO 3952 // KINEMATIC CORE</text>
            <text x="1174" y="234" fill="#94A3B8" fontSize="8.5">OPTIC LOCK · SYSML v2 SYNC</text>

            {/* Mid-right dynamic X/Y/Z cursor leader */}
            <path d="M 1126 392 L 1188 430 L 1378 430" fill="none" stroke="#F59E0B" strokeOpacity="0.52" strokeWidth="0.9" />
            <circle cx="1126" cy="392" r="2.5" fill="#F59E0B" />
            <text x="1194" y="422" fill="#FCD34D">DOF: 6 · TORSOR SYNC</text>
            <text x="1194" y="445" fill="#CBD5E1" fontSize="8.5">
              {`X:${cursorHud.x.toFixed(1)}  Y:${cursorHud.y.toFixed(1)}  Z:${cursorHud.z.toFixed(1)} mm`}
            </text>
          </g>
        </motion.svg>

        {/* Ambient left violet-cyan depth accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-[-6%] top-[10%] h-[420px] w-[420px] rounded-full blur-[120px]"
          style={{
            background:
              'radial-gradient(circle, rgba(112,0,255,0.16) 0%, rgba(0,240,255,0.08) 55%, transparent 75%)',
          }}
        />

        {/* Subtle surgical hairline corner frame ticks */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-5 top-5 hidden h-5 w-5 border-l border-t border-white/25 lg:block"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-5 top-5 hidden h-5 w-5 border-r border-t border-[#00F0FF]/45 lg:block"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-5 left-5 hidden h-5 w-5 border-b border-l border-[#7000FF]/45 lg:block"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-5 right-5 hidden h-5 w-5 border-b border-r border-[#00F0FF]/35 lg:block"
        />

        {/* Real Live Telemetry Floating Pill (Bottom-Right, xl+, unified cockpit tabular-nums) */}
        <motion.div
          initial={{ opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.7, delay: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="absolute bottom-8 right-8 z-10 hidden flex-col items-end gap-2 rounded-2xl border border-[#00F0FF]/25 bg-[#060c18]/72 px-4 py-3 font-mono text-[10px] tabular-nums text-slate-300 shadow-[0_18px_48px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-xl xl:flex"
        >
          <div className="flex items-center gap-2 uppercase tracking-[0.18em]">
            <span
              className={`h-2 w-2 rounded-full ${
                apiOnline
                  ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                  : 'animate-pulse bg-amber-400'
              }`}
            />
            <span className={apiOnline ? 'text-emerald-300' : 'text-amber-300'}>
              {apiOnline
                ? `BACKEND EXPRESS 5 · EN LIGNE (${backendHealth?.latencyMs ?? 0} ms)`
                : 'MODE LOCAL ANALYTIQUE ACTIF'}
            </span>
          </div>
          <div className="flex items-center gap-3 text-[9.5px] text-slate-400">
            <span>
              ISO 3952: <strong className="text-white">20</strong>
            </span>
            <span className="opacity-35">|</span>
            <span>
              SYSML: <strong className="text-white">8</strong>
            </span>
            <span className="opacity-35">|</span>
            <span>
              AGENTS: <strong className="text-emerald-300">12</strong>
            </span>
            <span className="opacity-35">|</span>
            <span>
              LLM: <strong className="text-cyan-300">{configuredProviders}/{totalProviders}</strong>
            </span>
          </div>
        </motion.div>

        {/* Left-weighted Editorial Content */}
        <div className="relative z-10 mx-auto w-full max-w-[1440px] px-5 py-14 sm:px-8 lg:px-12 lg:py-16">
          <div className="max-w-2xl space-y-7">
            {/* Crisp Frosted-Glass Brand Identity Badge with Asymmetric Luminous Border */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-wrap items-center gap-3.5"
            >
              <motion.div
                whileHover={{ scale: 1.07, rotate: 5 }}
                transition={{ type: 'spring', stiffness: 320, damping: 20 }}
                className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#00F0FF]/45 border-r-amber-300/60 border-t-amber-300/60 bg-[#070d1a]/82 p-2 shadow-[0_0_36px_-6px_rgba(0,245,212,0.55),inset_0_1px_0_rgba(255,255,255,0.22)] backdrop-blur-xl"
              >
                <img
                  src="/brand-logo.png"
                  alt="Logo SI-STUDIO"
                  className="h-full w-full object-contain"
                />
              </motion.div>
              <div className="space-y-1">
                <div
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 border-l-[#00F5D4]/75 border-t-amber-300/55 bg-[#060f1d]/72 px-3.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-amber-200 shadow-[0_8px_24px_-10px_rgba(0,240,255,0.45)]"
                  style={{ backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)' }}
                >
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#00F5D4] shadow-[0_0_10px_#00F5D4]" />
                  <span>SI-STUDIO · DÉVELOPPEMENT DE RYAD YAZIDI</span>
                </div>
                <div className="font-mono text-[11px] text-slate-300/90">
                  Atelier d’Ingénierie · ISO 3952 · SysML Studio v2 · System Design · SI-Spark IA
                </div>
              </div>
            </motion.div>

            {/* Headline with Animated Metallic Shimmer */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-4"
            >
              <h1 className="font-display text-4xl font-bold leading-[1.03] tracking-tight text-white drop-shadow-[0_8px_32px_rgba(0,0,0,0.92)] sm:text-5xl lg:text-[62px]">
                Concevez vos{' '}
                <span className="hero-metallic-shimmer">
                  systèmes d’ingénierie
                </span>{' '}
                de zéro.
              </h1>
              <p className="max-w-xl text-[15px] leading-relaxed text-slate-200/95 sm:text-lg">
                Une plateforme unifiée pour <strong className="text-white">créer, simuler et auditer</strong> vos propres modèles — sans démos imposées :{' '}
                <span className="font-semibold text-[#00F5D4]">20 liaisons ISO 3952</span>,{' '}
                <span className="font-semibold text-emerald-300">8 diagrammes SysML v1.6/v2 + Copilot Gemini</span>,{' '}
                <span className="font-semibold text-sky-300">System Design 2D/3D</span>,{' '}
                <span className="font-semibold text-emerald-300">Arduino Studio · Arduino Spark</span> et la forge IA{' '}
                <span className="font-semibold text-[#2ee59d]">SI-Spark</span>.
              </p>
            </motion.div>

            {/* Cyber-Industrial High-Precision Action Bar (Primary Sweep CTA + Corner-Bracket Glass Buttons) */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-wrap items-center gap-3 pt-1"
            >
              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.018 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => onStartBlankBuilder()}
                className="hero-cta-primary inline-flex h-12 items-center gap-2.5 rounded-xl px-6 text-sm font-bold text-slate-950 transition cursor-pointer"
              >
                <FilePlus2 className="h-4 w-4 shrink-0" />
                <span>Nouveau schéma ISO</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => onNavigate('modeling')}
                className="cyber-corner-btn inline-flex h-12 items-center gap-2 rounded-xl px-5 text-sm font-bold text-white cursor-pointer"
              >
                <Layers className="h-4 w-4 shrink-0 text-[#00F0FF]" />
                <span>Advanced Modeling</span>
                <span className="rounded border border-[#7000FF]/60 bg-[#7000FF]/25 px-1.5 py-0.5 font-mono text-[8.5px] font-bold uppercase text-violet-200">
                  PRO
                </span>
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => (onOpenArduinoStudio ? onOpenArduinoStudio() : onNavigate('modeling'))}
                className="cyber-corner-btn inline-flex h-12 items-center gap-2 rounded-xl border-emerald-300/45 px-5 text-sm font-bold text-emerald-100 cursor-pointer"
                title="Ouvrir Arduino Studio dans Advanced Modeling"
              >
                <Cpu className="h-4 w-4 shrink-0 text-emerald-300" />
                <span>Arduino Studio · Spark</span>
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => handlePillarAction('spark')}
                className="cyber-corner-btn inline-flex h-12 items-center gap-2 rounded-xl border-amber-400/45 px-5 text-sm font-bold text-emerald-100 cursor-pointer"
              >
                <Sparkles className="h-4 w-4 shrink-0 text-amber-200" />
                <span>SI-Spark IA</span>
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => onNavigate('sysml-home')}
                className="cyber-corner-btn inline-flex h-12 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white cursor-pointer"
              >
                <Boxes className="h-4 w-4 shrink-0 text-emerald-300" />
                <span>SysML Studio</span>
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => onNavigate('system-design')}
                className="cyber-corner-btn inline-flex h-12 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white cursor-pointer"
              >
                <Network className="h-4 w-4 shrink-0 text-sky-300" />
                <span>System Design</span>
              </motion.button>
            </motion.div>

            {/* Unified Cockpit Telemetry Strip (monospace tabular-nums) */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.65, delay: 0.32 }}
              className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[10.5px] tabular-nums"
            >
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#060c18]/72 px-3 py-1.5 text-slate-200 backdrop-blur-xl">
                <Layers className="h-3.5 w-3.5 text-[#00F5D4]" />
                {openTabCount} onglet{openTabCount > 1 ? 's' : ''} actif{openTabCount > 1 ? 's' : ''}
              </span>

              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 backdrop-blur-xl ${
                  hasGeminiKey
                    ? 'border-emerald-400/40 bg-emerald-950/55 text-emerald-200'
                    : 'border-amber-300/35 bg-[#0a1019]/75 text-amber-200'
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                {hasGeminiKey ? 'Gemini BYOK actif' : 'Solveurs locaux prêts · BYOK optionnel'}
              </span>

              <button
                type="button"
                onClick={onOpenAuthModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/14 bg-[#060c18]/72 px-3 py-1.5 text-slate-200 backdrop-blur-xl transition hover:border-[#00F0FF]/55 hover:text-white cursor-pointer"
              >
                <Cloud className="h-3.5 w-3.5 text-sky-300" />
                {isAuthenticated && userDisplayName
                  ? `Cloud : ${userDisplayName}`
                  : 'Connecter Supabase Cloud'}
              </button>

              {onOpenConsole && (
                <button
                  type="button"
                  onClick={onOpenConsole}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/14 bg-[#060c18]/72 px-3 py-1.5 text-slate-200 backdrop-blur-xl transition hover:border-emerald-400/55 hover:text-white cursor-pointer"
                >
                  <Terminal className="h-3.5 w-3.5 text-emerald-300" />
                  Muse CLI &amp; IDE
                </button>
              )}
            </motion.div>

            {/* Subtle Neural Mesh Interaction Hint */}
            <div className="inline-flex items-center gap-2 font-mono text-[10px] tracking-[0.14em] text-slate-400/90 tabular-nums">
              <span className="h-1.5 w-1.5 rounded-full bg-[#00F0FF] shadow-[0_0_8px_#00F0FF]" />
              <span>
                Curseur = parallaxe 3D &amp; maillage ({cursorHud.x.toFixed(0)}, {cursorHud.y.toFixed(0)}) · Clic = onde cinétique
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
       * 1B. DEEP-TECH 4-KPI REAL-TIME STRIP + ASYMMETRIC BENTO GRID (bricelab / Linear style)
       * ================================================================== */}
      <section className="relative border-b border-white/[0.08] bg-[#030508] py-12">
        <div className="mx-auto max-w-[1440px] space-y-10 px-5 sm:px-8 lg:px-12">
          {/* 4-KPI Architectural Metric Strip */}
          <div className="grid grid-cols-2 divide-y divide-white/[0.07] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#060912]/90 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            {[
              { val: '20', unit: 'ISO 3952', sub: 'Liaisons normalisées & Grübler 3D', accent: 'text-[#00F0FF]' },
              { val: 'BVH-CSG', unit: '3D PRO', sub: 'Esquisse 2D, ∪ / − / ∩ & Perçage ISO', accent: 'text-violet-300' },
              { val: '8', unit: 'SYSML v2', sub: 'BDD, IBD, REQ, PAR, STM, SEQ, UC, ACT', accent: 'text-emerald-300' },
              { val: `${totalProviders}`, unit: 'PROVIDERS IA', sub: apiOnline ? `API Express 5 · ${backendHealth?.latencyMs ?? 0} ms` : 'Mode analytique local 0 ms', accent: 'text-amber-300' },
            ].map((k) => (
              <div key={k.unit} className="px-5 py-4">
                <div className="flex items-baseline gap-2">
                  <span className={`font-display text-2xl font-bold tracking-tight sm:text-3xl ${k.accent}`}>
                    {k.val}
                  </span>
                  <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em] text-slate-400">
                    {k.unit}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[10.5px] text-slate-400">{k.sub}</p>
              </div>
            ))}
          </div>

          {/* Asymmetric 4-Card Bento Grid with Mouse-Following Border Spotlight */}
          <div>
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.24em] text-[#00F0FF]">
                  ARCHITECTURE MODULAIRE · ZÉRO DÉMO IMPOSÉE
                </div>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Espaces dédiés de modélisation &amp; synthèse
                </h2>
              </div>
              <span className="font-mono text-[10px] text-slate-500">
                100% outils réels · Three.js · three-bvh-csg · React Flow · Express 5
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Featured Large Card: Dedicated ADVANCED MODELING PRO Workspace (7 cols) */}
              <BentoSpotlightCard
                className="lg:col-span-7"
                spotlightColor="rgba(0, 240, 255, 0.24)"
              >
                <div className="flex h-full flex-col justify-between gap-5 p-6">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-2.5 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.18em] text-[#00F0FF]">
                        <Layers className="h-3 w-3" /> ESPACE SÉPARÉ · PRO SUITE
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">01 // MODELING</span>
                    </div>
                    <h3 className="mt-4 font-display text-2xl font-bold tracking-tight text-white">
                      Advanced Modeling —{' '}
                      <span className="bg-gradient-to-r from-[#00F0FF] to-violet-300 bg-clip-text text-transparent">
                        SI-CAD &amp; IDE Pro 3D
                      </span>
                    </h3>
                    <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-300">
                      Environnement CAO/Code 3D autonome inspiré de SolidWorks &amp; Fusion 360 :{' '}
                      <strong className="text-white">esquisse 2D paramétrique</strong>, extrusion/révolution,{' '}
                      <strong className="text-[#00F0FF]">booléens BVH-CSG réels (∪ / − / ∩)</strong>, perçage ISO M3–M24,
                      gizmo 3D (W/E), timeline avec rollback, et{' '}
                      <strong className="text-violet-300">IDE C# / GLSL / Three.js</strong> avec transfert direct vers SI-CAD.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenSparkMode ? onOpenSparkMode('sicad') : onNavigate('modeling')
                      }
                      className="inline-flex items-center gap-2 rounded-xl bg-[#00F0FF] px-4 py-2 font-mono text-xs font-bold text-[#030508] transition hover:brightness-110 cursor-pointer"
                    >
                      <Box className="h-3.5 w-3.5" /> Ouvrir SI-CAD 3D
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenSparkMode ? onOpenSparkMode('ide3d') : onNavigate('modeling')
                      }
                      className="inline-flex items-center gap-2 rounded-xl border border-violet-400/50 bg-violet-500/15 px-4 py-2 font-mono text-xs font-bold text-violet-200 transition hover:bg-violet-500/25 cursor-pointer"
                    >
                      <Code2 className="h-3.5 w-3.5" /> Ouvrir IDE Pro 3D
                    </button>
                  </div>
                </div>
              </BentoSpotlightCard>

              {/* Card 2: SI-Spark Doom Sanctum AI Forge (5 cols) */}
              <BentoSpotlightCard
                className="lg:col-span-5"
                spotlightColor="rgba(32, 184, 121, 0.28)"
                onClick={() => handlePillarAction('spark')}
              >
                <div className="relative flex h-full flex-col justify-between gap-4 p-6">
                  <img
                    src="/doom-spark-cathedral.jpg"
                    alt="SI-Spark Cathedral"
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30 transition duration-500 group-hover:scale-105 group-hover:opacity-40"
                  />
                  <div className="relative z-10">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <img src="/spark-logo.png" alt="Logo SI-Spark" className="h-7 w-7 rounded-lg border border-amber-300/50 bg-[#051a12] p-0.5 object-contain" />
                        <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em] text-amber-200">
                          DOOM SANCTUM · IA
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-emerald-300">02 // SPARK</span>
                    </div>
                    <h3 className="mt-3.5 font-display text-xl font-bold text-white">
                      SI-Spark Forge Multimodale
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-200/90">
                      Prompt ou croquis → ISO 3952, 7 diagrammes SysML &amp; architectures cloud 2D/3D orchestrés par 12 agents et 14 providers.
                    </p>
                  </div>
                  <div className="relative z-10 inline-flex items-center gap-1.5 font-mono text-xs font-bold text-emerald-300">
                    <span>Entrer dans le Sanctum</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                  </div>
                </div>
              </BentoSpotlightCard>

              {/* Card 3: Cinématique ISO 3952 & SysML (5 cols) */}
              <BentoSpotlightCard
                className="lg:col-span-5"
                spotlightColor="rgba(112, 0, 255, 0.25)"
                onClick={() => onNavigate('kinematics')}
              >
                <div className="flex h-full flex-col justify-between gap-4 p-6">
                  <div>
                    <div className="flex items-center justify-between font-mono text-[9.5px]">
                      <span className="font-bold uppercase tracking-[0.18em] text-sky-300">
                        MÉCANIQUE &amp; MBSE
                      </span>
                      <span className="text-slate-500">03 // ISO &amp; SYSML</span>
                    </div>
                    <h3 className="mt-3 font-display text-xl font-bold text-white">
                      Cinématique ISO 3952 + Suite SysML
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
                      Traceur libre de liaisons normalisées, solveur hyperstatisme Grübler, éditeur SysML 7 vues, audit qualité et export PDF/Mermaid/SVG.
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-sky-300">
                    <span>Ouvrir l’atelier ISO</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                  </div>
                </div>
              </BentoSpotlightCard>

              {/* Card 4: System Design 2D & 3D WebGL (7 cols) */}
              <BentoSpotlightCard
                className="lg:col-span-7"
                spotlightColor="rgba(56, 189, 248, 0.22)"
                onClick={() => onNavigate('system-design')}
              >
                <div className="flex h-full flex-col justify-between gap-4 p-6">
                  <div>
                    <div className="flex items-center justify-between font-mono text-[9.5px]">
                      <span className="font-bold uppercase tracking-[0.18em] text-cyan-300">
                        ARCHITECTURES DISTRIBUÉES
                      </span>
                      <span className="text-slate-500">04 // CLOUD 2D/3D</span>
                    </div>
                    <h3 className="mt-3 font-display text-xl font-bold text-white">
                      System Design Interactif 2D (React Flow) &amp; 3D WebGL
                    </h3>
                    <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-slate-400">
                      Dimensionnement QPS, latence, stockage, catalogue 10 moteurs de bases de données, simulation de charge et inspection temps réel en 3D.
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-cyan-300">
                    <span>Concevoir une architecture</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                  </div>
                </div>
              </BentoSpotlightCard>

              {/* Arduino Studio is a first-class page inside the existing Advanced Modeling workspace. */}
              <BentoSpotlightCard
                className="lg:col-span-12"
                spotlightColor="rgba(52, 211, 153, 0.22)"
                onClick={() => (onOpenArduinoStudio ? onOpenArduinoStudio() : onNavigate('modeling'))}
              >
                <div className="flex h-full flex-col justify-between gap-5 p-6 sm:flex-row sm:items-center">
                  <div className="max-w-3xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/35 bg-emerald-300/[.08] px-2.5 py-1 font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-emerald-200">
                        <Cpu className="h-3 w-3" /> ADVANCED MODELING · PAGE INTÉGRÉE
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">05 // ÉLECTRONIQUE</span>
                    </div>
                    <h3 className="mt-3 font-display text-2xl font-bold tracking-tight text-white">
                      Arduino Studio <span className="text-emerald-300">— Arduino Spark</span>
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-300">
                      Espace projet électronique intégré au site : modèle partagé, profils de cartes, connexions validées, sauvegarde locale et import/export JSON. Les outils de compilation, simulation et 3D native ne sont pas annoncés comme actifs tant qu’ils ne sont pas réellement connectés.
                    </p>
                  </div>
                  <div className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-emerald-300/40 bg-emerald-300/[.09] px-4 py-3 font-mono text-xs font-bold text-emerald-100 transition group-hover:bg-emerald-300/[.16]">
                    <Cpu className="h-4 w-4 text-emerald-300" />
                    Ouvrir dans Advanced Modeling
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </div>
                </div>
              </BentoSpotlightCard>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
       * 2. COMMENT TRAVAILLER — 3 ÉTAPES CLAIRES POUR CRÉER IMMÉDIATEMENT
       * ================================================================== */}
      <section className="relative border-b border-white/[0.08] bg-gradient-to-b from-[#030508] via-[#060a14] to-[#030508] py-14">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-12">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="font-mono text-[10.5px] font-bold uppercase tracking-[0.24em] text-[#00F5D4]">
                GUIDE DE DÉMARRAGE RAPIDE
              </div>
              <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Comment créer votre projet en 3 étapes
              </h2>
            </div>
            <div className="inline-flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/70 px-3.5 py-2 font-mono text-[11px] text-slate-300">
              <Keyboard className="h-3.5 w-3.5 text-[#00F5D4]" />
              <span>Raccourci universel éditeur :</span>
              <kbd className="rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-white">
                Ctrl + K
              </kbd>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {WORKFLOW_STEPS.map((step, idx) => {
              const Icon = step.Icon;
              return (
                <motion.div
                  key={step.num}
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{ duration: 0.45, delay: idx * 0.08 }}
                  className={`group relative overflow-hidden rounded-2xl border bg-[#09101f]/90 p-6 transition ${step.border}`}
                >
                  <div
                    className={`absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r opacity-75 ${step.accent}`}
                  />
                  <div className="flex items-center justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-widest text-slate-300">
                        {step.badge}
                      </span>
                      <span className="font-display text-2xl font-bold text-white/15 transition group-hover:text-white/30">
                        {step.num}
                      </span>
                    </div>
                  </div>
                  <h3 className="mt-5 font-display text-lg font-bold text-white">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300/90">{step.desc}</p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ====================================================================
       * 3. LES 4 ATELIERS PRINCIPAUX (100% CRÉATION DE ZÉRO)
       * ================================================================== */}
      <section className="relative border-b border-slate-800/80 bg-[#050912] py-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'radial-gradient(rgba(148,163,184,0.22) 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />
        <div className="relative mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-12">
          <div className="mb-10 max-w-2xl">
            <div className="font-mono text-[10.5px] font-bold uppercase tracking-[0.24em] text-amber-300">
              ESPACES DE TRAVAIL · SI-STUDIO
            </div>
            <h2 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Choisissez votre atelier de création
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-400 sm:text-base">
              Chaque module s’ouvre avec sa propre transition dédiée, son moteur de calcul temps réel et ses outils de dessin interactifs.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
            {STUDIO_PILLARS.map((pillar, idx) => {
              const Icon = pillar.Icon;
              return (
                <motion.article
                  key={pillar.id}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.45, delay: idx * 0.07 }}
                  whileHover={{ y: -4 }}
                  className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-800/95 bg-[#080f1d]/95 p-6 shadow-[0_14px_40px_-18px_rgba(0,0,0,0.85)] transition hover:border-slate-600/90"
                >
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 h-[2px] opacity-80"
                    style={{
                      background: `linear-gradient(90deg, transparent, ${pillar.accentHex}, transparent)`,
                    }}
                  />
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/5"
                        style={{ color: pillar.accentHex }}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider ${pillar.badgeCls}`}
                      >
                        {pillar.tag}
                      </span>
                    </div>

                    <h3 className="mt-5 font-display text-xl font-bold text-white">
                      {pillar.title}
                    </h3>
                    <p className="mt-2.5 text-[13px] leading-relaxed text-slate-300/90">
                      {pillar.desc}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {pillar.metrics.map((m) => (
                        <span
                          key={m}
                          className="rounded-md border border-slate-800 bg-slate-950/80 px-2 py-0.5 font-mono text-[10px] text-slate-300"
                        >
                          {m}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-6 space-y-3 border-t border-slate-800/80 pt-4">
                    <div className="font-mono text-[10px] text-slate-400">{pillar.styleNote}</div>
                    <button
                      type="button"
                      onClick={() => handlePillarAction(pillar.action)}
                      className={`inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border px-4 text-xs font-bold transition cursor-pointer ${pillar.btnCls}`}
                    >
                      <span>{pillar.cta}</span>
                      <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                    </button>
                  </div>
                </motion.article>
              );
            })}
          </div>
        </div>
      </section>

      {/* ====================================================================
       * 4. INITIALISEUR PARAMÉTRIQUE + CATALOGUE INTERACTIF 20 LIAISONS ISO 3952
       * ================================================================== */}
      <section className="relative border-b border-slate-800/80 bg-gradient-to-b from-[#060b16] to-[#040811] py-16">
        <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-8 px-5 sm:px-8 lg:grid-cols-12 lg:px-12">
          {/* Left: Quick Custom Parametric Mechanism Creator */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.45 }}
            className="flex flex-col justify-between rounded-3xl border border-cyan-400/25 bg-[#081020]/95 p-6 shadow-[0_18px_50px_-24px_rgba(0,245,212,0.28)] lg:col-span-5 sm:p-7"
          >
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-200">
                <Sliders className="h-3 w-3" />
                GÉNÉRATEUR PARAMÉTRIQUE RAPIDE
              </div>
              <h3 className="mt-3 font-display text-2xl font-bold text-white">
                Configurez vos propres cotes
              </h3>
              <p className="mt-1.5 text-sm text-slate-400">
                Saisissez le nom, le type de chaîne et les longueurs L₁, L₂, L₃ — SI-STUDIO construit votre schéma éditable instantanément.
              </p>

              <form onSubmit={handleCreateCustomParametric} className="mt-5 space-y-4">
                <div>
                  <label className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                    Nom de votre système
                  </label>
                  <input
                    type="text"
                    value={quickName}
                    onChange={(e) => setQuickName(e.target.value)}
                    placeholder="Ex : Actionneur portail, Presse verticale…"
                    className="h-10 w-full rounded-xl border border-slate-700 bg-[#050a14] px-3.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-[#00F5D4]"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                    Topologie de départ
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {ARCHETYPE_OPTIONS.map((opt) => {
                      const active = quickArchetype === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setQuickArchetype(opt.id)}
                          className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                            active
                              ? 'border-[#00F5D4]/75 bg-[#00F5D4]/12 text-white'
                              : 'border-slate-800 bg-[#050a14]/80 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-xs font-bold">{opt.label}</span>
                            <span className="font-mono text-[9px] text-cyan-300">{opt.formula}</span>
                          </div>
                          <div className="mt-0.5 truncate text-[10.5px] text-slate-400">
                            {opt.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <label className="block rounded-xl border border-slate-800 bg-[#050a14]/80 p-2.5">
                    <div className="flex justify-between font-mono text-[10px] text-slate-400">
                      <span>L₁</span>
                      <span className="font-bold text-white">{quickL1} mm</span>
                    </div>
                    <input
                      type="range"
                      min={25}
                      max={180}
                      value={quickL1}
                      onChange={(e) => setQuickL1(Number(e.target.value))}
                      className="mt-2 h-1.5 w-full accent-[#00F5D4] cursor-pointer"
                    />
                  </label>
                  <label className="block rounded-xl border border-slate-800 bg-[#050a14]/80 p-2.5">
                    <div className="flex justify-between font-mono text-[10px] text-slate-400">
                      <span>L₂</span>
                      <span className="font-bold text-white">{quickL2} mm</span>
                    </div>
                    <input
                      type="range"
                      min={30}
                      max={220}
                      value={quickL2}
                      onChange={(e) => setQuickL2(Number(e.target.value))}
                      className="mt-2 h-1.5 w-full accent-sky-400 cursor-pointer"
                    />
                  </label>
                  <label className="block rounded-xl border border-slate-800 bg-[#050a14]/80 p-2.5">
                    <div className="flex justify-between font-mono text-[10px] text-slate-400">
                      <span>L₃</span>
                      <span className="font-bold text-white">{quickL3} mm</span>
                    </div>
                    <input
                      type="range"
                      min={30}
                      max={200}
                      value={quickL3}
                      onChange={(e) => setQuickL3(Number(e.target.value))}
                      className="mt-2 h-1.5 w-full accent-amber-400 cursor-pointer"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="submit"
                    className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#00F5D4] to-sky-400 px-4 text-xs font-bold text-slate-950 shadow-lg transition hover:brightness-105 cursor-pointer"
                  >
                    <Wand2 className="h-4 w-4" />
                    <span>Construire &amp; Éditer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartBlankBuilder()}
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 text-xs font-semibold text-slate-200 transition hover:border-cyan-400/60 hover:text-white cursor-pointer"
                  >
                    <Compass className="h-4 w-4 text-[#00F5D4]" />
                    <span>Feuille vide</span>
                  </button>
                </div>
              </form>
            </div>
          </motion.div>

          {/* Right: Interactive 20 ISO 3952 Joint Picker (click any symbol to draw with it!) */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.45, delay: 0.08 }}
            className="flex flex-col justify-between rounded-3xl border border-slate-800/95 bg-[#080f1d]/95 p-6 lg:col-span-7 sm:p-7"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">
                    NORME NF EN ISO 3952 · PALETTE COMPLÈTE
                  </div>
                  <h3 className="mt-1 font-display text-2xl font-bold text-white">
                    20 Liaisons normalisées prêtes à poser
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('joints')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-1.5 font-mono text-[10.5px] font-semibold text-slate-200 transition hover:border-amber-300/60 hover:text-white cursor-pointer"
                >
                  <span>Ouvrir les torseurs</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
              <p className="mt-1.5 text-sm text-slate-400">
                Survolez une liaison pour voir sa mobilité, ou cliquez dessus pour démarrer directement une feuille ISO vierge avec cet outil.
              </p>

              <div className="mt-5 grid grid-cols-4 gap-2 sm:grid-cols-5">
                {FEATURED_JOINTS.map((jt) => {
                  const meta = JOINT_CATALOG[jt];
                  const isActive = hoveredJoint === jt;
                  return (
                    <button
                      key={jt}
                      type="button"
                      onMouseEnter={() => setHoveredJoint(jt)}
                      onFocus={() => setHoveredJoint(jt)}
                      onClick={() => onStartBlankBuilder(jt)}
                      title={`Créer un schéma avec ${meta.label} (${meta.ddl} DDL)`}
                      className={`group flex flex-col items-center justify-center gap-1.5 rounded-xl border p-2.5 transition cursor-pointer ${
                        isActive
                          ? 'border-[#00F5D4]/75 bg-[#00F5D4]/10 shadow-[0_0_20px_-8px_rgba(0,245,212,0.5)]'
                          : 'border-slate-800/90 bg-[#050a14]/85 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex h-10 w-10 items-center justify-center">
                        <svg
                          viewBox="-26 -26 52 52"
                          className="h-9 w-9 overflow-visible"
                          aria-hidden="true"
                        >
                          <Iso3952Symbol
                            type={jt}
                            scale={0.78}
                            color1={isActive ? '#00F5D4' : '#38BDF8'}
                            color2={isActive ? '#FCD34D' : '#CBD5E1'}
                            highlighted={isActive}
                          />
                        </svg>
                      </div>
                      <span className="w-full truncate text-center font-mono text-[9.5px] font-medium text-slate-300 group-hover:text-white">
                        {meta.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Joint Spec Bar */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#050a14] px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-500/10">
                  <svg viewBox="-26 -26 52 52" className="h-9 w-9" aria-hidden="true">
                    <Iso3952Symbol type={hoveredJoint} scale={0.82} color1="#00F5D4" color2="#FCD34D" highlighted />
                  </svg>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display text-sm font-bold text-white">
                      {activeJointMeta.label}
                    </span>
                    <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
                      {activeJointMeta.ddl} DDL · {activeJointMeta.inconnuesStatiques} incon. statiques
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-400">
                    {activeJointMeta.geometryDesc}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onStartBlankBuilder(hoveredJoint)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#00F5D4]/55 bg-[#00F5D4]/15 px-3.5 py-2 text-xs font-bold text-[#00F5D4] transition hover:bg-[#00F5D4]/25 cursor-pointer"
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>Poser sur feuille vierge</span>
              </button>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ====================================================================
       * 5. SI-SPARK FULL-BLEED SPOTLIGHT + ACCÈS DIRECT OUTILS & API
       * ================================================================== */}
      <section className="relative border-b border-slate-800/80 bg-[#040810] py-16">
        <div className="mx-auto max-w-[1440px] space-y-10 px-5 sm:px-8 lg:px-12">
          {/* Spotlight banner previewing the vivid emerald-gold SI-Spark cathedral */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.5 }}
            className="relative overflow-hidden rounded-3xl border border-emerald-400/35 shadow-[0_24px_70px_-24px_rgba(32,184,121,0.4)]"
          >
            <img
              src="/doom-spark-bg.jpg"
              alt="SI-Spark Cathedral Backdrop"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center brightness-90"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(92deg, rgba(4,14,11,0.92) 0%, rgba(5,18,14,0.78) 52%, rgba(4,14,11,0.42) 100%)',
              }}
            />
            <div className="relative z-10 flex flex-col justify-between gap-6 p-7 sm:p-10 lg:flex-row lg:items-center">
              <div className="max-w-xl space-y-3">
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/45 bg-[#04140e]/80 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-amber-200 backdrop-blur-md">
                  <Sparkles className="h-3 w-3 text-amber-300" />
                  <span>MODE IA PREMIUM · SI-SPARK</span>
                </div>
                <h2 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                  Passez du prompt au modèle{' '}
                  <span className="text-[#2ee59d]">prêt à simuler</span>
                </h2>
                <p className="text-sm leading-relaxed text-emerald-50/90 sm:text-base">
                  Forge 2 Missions (Cinématique/SysML &amp; System Design 2D/3D), 12 Agents spécialisés, Studio PySpark &amp; SQL, routeur multi-LLM (14 providers) et mode Live multi-workers.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1 font-mono text-[11px] text-emerald-100/90">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#2ee59d]" /> Zod-validé
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#2ee59d]" /> Mode local + Gemini Live
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#2ee59d]" /> 14 API Providers
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => handlePillarAction('spark')}
                  className="inline-flex h-12 items-center gap-2 rounded-xl border border-amber-300/65 bg-gradient-to-r from-[#0e6b4a] via-[#13855c] to-[#179668] px-6 text-sm font-bold text-white shadow-[0_14px_40px_-8px_rgba(32,184,121,0.75)] transition hover:brightness-110 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 text-amber-200" />
                  <span>Entrer dans SI-Spark</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenSparkMode ? onOpenSparkMode('sicad') : onNavigate('spark')
                  }
                  className="inline-flex h-12 items-center gap-2 rounded-xl border border-amber-300/55 bg-amber-500/15 px-4 text-sm font-bold text-amber-100 backdrop-blur-md transition hover:border-amber-300 hover:bg-amber-500/25 cursor-pointer"
                >
                  <Box className="h-4 w-4 text-amber-300" />
                  <span>SI-CAD 3D</span>
                  <span className="rounded-full border border-amber-300/60 bg-amber-400/20 px-1.5 py-0.5 font-mono text-[9px] text-amber-200">
                    PRO
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenSparkMode ? onOpenSparkMode('ide3d') : onNavigate('spark')
                  }
                  className="inline-flex h-12 items-center gap-2 rounded-xl border border-cyan-300/55 bg-cyan-500/15 px-4 text-sm font-bold text-cyan-100 backdrop-blur-md transition hover:border-cyan-300 hover:bg-cyan-500/25 cursor-pointer"
                >
                  <Code2 className="h-4 w-4 text-cyan-300" />
                  <span>IDE Pro 3D</span>
                  <span className="rounded-full border border-cyan-300/60 bg-cyan-400/20 px-1.5 py-0.5 font-mono text-[9px] text-cyan-200">
                    PRO
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenSparkMode ? onOpenSparkMode('router') : onNavigate('spark')
                  }
                  className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/25 bg-black/55 px-4 text-sm font-semibold text-white backdrop-blur-md transition hover:border-emerald-300/70 hover:bg-black/75 cursor-pointer"
                >
                  <Database className="h-4 w-4 text-amber-300" />
                  <span>API Router (14)</span>
                </button>
              </div>
            </div>
          </motion.div>

          {/* Organized Toolbox Grid — Every single backend/AI/CLI module clickable directly */}
          <div>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">
                  ACCÈS DIRECT AUX MODULES ACTIFS
                </div>
                <h3 className="mt-1 font-display text-xl font-bold text-white">
                  Outils, Agents, CLI, Copilote &amp; Cloud
                </h3>
              </div>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-slate-400">
                <Workflow className="h-3.5 w-3.5 text-[#00F5D4]" />
                Express 5 · React Flow · Three.js · LangGraph · Supabase
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {TOOLBOX_SHORTCUTS.map((item) => {
                const Icon = item.Icon;
                const handleClick = () => {
                  if (item.kind === 'workshop') onNavigate(item.target as WorkshopId);
                  else if (item.kind === 'spark-mode') {
                    if (onOpenSparkMode) onOpenSparkMode(item.target as SparkStudioMode);
                    else onNavigate('spark');
                  } else if (item.kind === 'console') onOpenConsole?.();
                  else if (item.kind === 'copilot') onOpenCopilot?.();
                };
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={handleClick}
                    className="group flex items-start gap-3 rounded-2xl border border-slate-800/90 bg-[#080f1d]/85 p-4 text-left transition hover:-translate-y-0.5 hover:border-cyan-400/45 hover:bg-[#0b1528] cursor-pointer"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-[#00F5D4] transition group-hover:border-cyan-400/40 group-hover:text-white">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-white">{item.label}</span>
                        <span className="shrink-0 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[8.5px] font-semibold text-slate-400 group-hover:text-cyan-300">
                          {item.badge}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-slate-400">{item.sub}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
       * TECHNICAL 4-COLUMN FOOTER (Linear / Vercel / bricelab.dev finish)
       * ================================================================== */}
      <footer className="border-t border-white/[0.08] bg-[#030508] py-12 text-xs text-slate-400">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-12">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <img
                  src="/brand-logo-gold.png"
                  alt="SI-STUDIO"
                  className="h-8 w-8 rounded-xl border border-white/12 bg-[#060912] p-1 object-contain"
                />
                <div>
                  <div className="font-display text-sm font-bold tracking-wider text-white">
                    SI-<span className="text-[#00F0FF]">STUDIO</span>
                  </div>
                  <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-slate-500">
                    RYAD YAZIDI
                  </div>
                </div>
              </div>
              <p className="text-[11.5px] leading-relaxed text-slate-500">
                Suite d’ingénierie unifiée : Cinématique ISO 3952, MBSE SysML, System Design 2D/3D, Advanced Modeling (SI-CAD, IDE Pro 3D &amp; Arduino Studio) et SI-Spark IA.
              </p>
            </div>

            <div className="space-y-2">
              <div className="font-mono text-[9.5px] font-bold uppercase tracking-[0.2em] text-slate-300">
                Advanced Modeling
              </div>
              <button type="button" onClick={() => onOpenSparkMode ? onOpenSparkMode('sicad') : onNavigate('modeling')} className="block hover:text-[#00F0FF] cursor-pointer">
                SI-CAD 3D (Esquisse &amp; BVH-CSG)
              </button>
              <button type="button" onClick={() => onOpenSparkMode ? onOpenSparkMode('ide3d') : onNavigate('modeling')} className="block hover:text-violet-300 cursor-pointer">
                IDE Pro 3D (C# / GLSL / Three.js)
              </button>
              <button type="button" onClick={() => (onOpenArduinoStudio ? onOpenArduinoStudio() : onNavigate('modeling'))} className="block hover:text-emerald-300 cursor-pointer">
                Arduino Studio · Arduino Spark
              </button>
              <button type="button" onClick={() => onNavigate('export')} className="block hover:text-white cursor-pointer">
                Export STEP, GLB, STL, OBJ, BOM
              </button>
            </div>

            <div className="space-y-2">
              <div className="font-mono text-[9.5px] font-bold uppercase tracking-[0.2em] text-slate-300">
                Ingénierie &amp; Forge IA
              </div>
              <button type="button" onClick={() => onNavigate('kinematics')} className="block hover:text-white cursor-pointer">
                Schéma Cinématique ISO 3952
              </button>
              <button type="button" onClick={() => onNavigate('sysml-home')} className="block hover:text-white cursor-pointer">
                Suite SysML (7 diagrammes)
              </button>
              <button type="button" onClick={() => onNavigate('system-design')} className="block hover:text-white cursor-pointer">
                System Design 2D &amp; 3D WebGL
              </button>
              <button type="button" onClick={() => handlePillarAction('spark')} className="block hover:text-emerald-300 cursor-pointer">
                SI-Spark · Doom Sanctum IA
              </button>
            </div>

            <div className="space-y-2 font-mono text-[10.5px]">
              <div className="text-[9.5px] font-bold uppercase tracking-[0.2em] text-slate-300">
                Télémétrie Noyau
              </div>
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${apiOnline ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                <span className={apiOnline ? 'text-emerald-300' : 'text-amber-300'}>
                  {apiOnline ? `Express 5 · ${backendHealth?.latencyMs ?? 0} ms` : 'Moteur local actif'}
                </span>
              </div>
              <div className="text-slate-500">React 19 · Vite 6 · Three.js 0.187</div>
              <div className="text-slate-500">three-bvh-csg · Zod 4 · Effect 4</div>
              <div className="text-slate-500">Providers LLM : {configuredProviders}/{totalProviders}</div>
            </div>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-5 font-mono text-[10px] text-slate-500">
            <span>© {new Date().getFullYear()} SI-STUDIO · Développement de RYAD YAZIDI</span>
            <span>Création directe · Zéro démo imposée · 60 FPS</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
