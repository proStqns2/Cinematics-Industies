import React from 'react';
import { motion } from 'framer-motion';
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
  Database,
  Workflow,
  Terminal,
  Bot,
  MessageSquareCode,
  Server,
  FileDown,
  Keyboard,
  Box,
  Code2,
} from 'lucide-react';
import type { JointType, MechaProject, WorkshopId } from '../../types/mecha';
import { HomeEngineeringSpaces } from './HomeEngineeringSpaces';
import { HomeFooter } from './HomeFooter';
import { HomeHero } from './HomeHero';
import { HomeKinematicsTools } from './HomeKinematicsTools';
import type { BackendHealthSnapshot } from '../TopNavHeader';
import type { SparkStudioMode } from './CinematicsSparkWorkshop';

const WORKFLOW_STEPS = [
  {
    title: 'Ouvrir un espace vierge',
    desc: 'Lancez une feuille ISO 3952 libre, un projet SysML, une topologie System Design ou un prompt SI-Spark.',
    badge: 'CRÉATION LIBRE',
    accent: 'from-[#00F5D4] to-sky-400',
    border: 'border-cyan-400/25 hover:border-cyan-400/55',
    Icon: FilePlus2,
  },
  {
    title: 'Modéliser & co-concevoir avec l’IA',
    desc: 'Placez vos 20 liaisons (palette Ctrl+K), dessinez les 7 diagrammes SysML ou pilotez les 12 Agents & Copilot.',
    badge: 'ÉDITEUR + IA',
    accent: 'from-[#20B879] to-emerald-300',
    border: 'border-emerald-400/25 hover:border-emerald-400/55',
    Icon: PenTool,
  },
  {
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
  backendHealth?: BackendHealthSnapshot;
  onNavigate: (w: WorkshopId) => void;
  onOpenProject: (project: MechaProject, openBuilder?: boolean) => void;
  onStartBlankBuilder: (preselectJoint?: JointType) => void;
  onOpenConsole?: () => void;
  onOpenCopilot?: () => void;
  onOpenSparkMode?: (mode: SparkStudioMode) => void;
  onOpenArduinoStudio?: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  backendHealth,
  onNavigate,
  onOpenProject,
  onStartBlankBuilder,
  onOpenConsole,
  onOpenCopilot,
  onOpenSparkMode,
  onOpenArduinoStudio,
}) => {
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

  const apiOnline = backendHealth?.status === 'online';
  const totalProviders = backendHealth?.totalProviders ?? 14;
  const configuredProviders = backendHealth?.configuredProviders ?? 0;

  return (
    <div className="min-h-full bg-[#030508] text-slate-100">
      <HomeHero
        onNavigate={onNavigate}
        onStartBlankBuilder={() => onStartBlankBuilder()}
        onOpenArduinoStudio={() => (onOpenArduinoStudio ? onOpenArduinoStudio() : onNavigate('modeling'))}
        onOpenSparkMode={onOpenSparkMode}
      />

      {/* ====================================================================
       * 1B. ESPACES D’INGÉNIERIE ET ACCÈS RAPIDES
       * ================================================================== */}
      <HomeEngineeringSpaces
        onNavigate={onNavigate}
        onOpenSparkMode={onOpenSparkMode}
        onOpenArduinoStudio={onOpenArduinoStudio}
      />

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
                Comment démarrer un projet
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
                  key={step.title}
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

      <HomeKinematicsTools
        onNavigate={onNavigate}
        onOpenProject={onOpenProject}
        onStartBlankBuilder={onStartBlankBuilder}
      />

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

      <HomeFooter
        backendHealth={backendHealth}
        onNavigate={onNavigate}
        onOpenSparkMode={onOpenSparkMode}
        onOpenArduinoStudio={onOpenArduinoStudio}
      />
    </div>
  );
};
