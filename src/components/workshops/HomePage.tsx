import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Sparkles,
  Cog,
  GitFork,
  Boxes,
  Network,
  Users,
  Play,
  PenTool,
  Cloud,
  UploadCloud,
  CheckCircle2,
  Shield,
  FilePlus2,
  Zap,
  Wand2,
  Database,
  Workflow,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { JointType, MechaProject, WorkshopId } from '../../types/mecha';
import { DEMO_SYSTEMS } from '../../data/demoSystems';
import { JOINT_CATALOG, computeMechanicalAnalysis } from '../../utils/mechanicalCalc';
import { Iso3952Symbol } from '../../engine/iso3952Symbols';
import { MiniKinematicPreview } from '../kinematics/MiniKinematicPreview';
import {
  DEFAULT_WIZARD_PARAMS,
  buildMechanismFromWizard,
  type WizardArchetype,
} from '../../engine/customMechanismSolver';
import { DoomEmblem } from '../spark/DoomEmblem';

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

interface HomePageProps {
  isAuthenticated: boolean;
  userDisplayName: string | null;
  hasGeminiKey: boolean;
  openTabCount: number;
  onNavigate: (w: WorkshopId) => void;
  onOpenProject: (project: MechaProject, openBuilder?: boolean) => void;
  onStartBlankBuilder: (preselectJoint?: JointType) => void;
  onOpenAuthModal: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  isAuthenticated,
  userDisplayName,
  hasGeminiKey,
  openTabCount,
  onNavigate,
  onOpenProject,
  onStartBlankBuilder,
  onOpenAuthModal,
}) => {
  const [hoveredJoint, setHoveredJoint] = useState<JointType>('pivot');
  const [galleryFilter, setGalleryFilter] = useState<'all' | 'new' | 'classic'>('all');
  const [showRefExamples, setShowRefExamples] = useState(false);
  const [quickArchetype, setQuickArchetype] = useState<WizardArchetype>('arm_2r');
  const [quickName, setQuickName] = useState('Mon Mécanisme');
  const [quickL1, setQuickL1] = useState(75);
  const [quickL2, setQuickL2] = useState(95);

  const activeJointMeta = JOINT_CATALOG[hoveredJoint];

  const newIds = new Set([
    'demo-geneva-drive',
    'demo-cam-follower',
    'demo-whitworth',
    'demo-toggle-clamp',
  ]);

  const displayedDemos = DEMO_SYSTEMS.filter((d) => {
    if (galleryFilter === 'new') return newIds.has(d.id);
    if (galleryFilter === 'classic') return !newIds.has(d.id);
    return true;
  });

  return (
    <div className="min-h-full bg-[#050810] text-slate-100">
      {/* ====================================================================
       * 1. CINEMATIC FULL-BLEED HERO — IRON MAN BACKGROUND (hero-bg.jpg)
       *    Left-weighted editorial layout preserves the glowing arc-blue eye!
       * ================================================================== */}
      <section className="relative flex min-h-[calc(100vh-3.75rem)] w-full items-center overflow-hidden border-b border-slate-800/80">
        {/* Background Image positioned right so the helmet & glowing eye shine */}
        <img
          src="/hero-bg.jpg"
          alt="SI-Spark Iron Man Engineering Hero Background"
          className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-[76%_center] sm:object-[72%_center] scale-[1.02]"
        />
        {/* High-design asymmetrical dark gradient scrim */}
        <div className="hero-stark-vignette pointer-events-none absolute inset-0" />
        {/* Subtle Iron Man warm-gold & arc-cyan rim ambiance */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_48%_52%_at_76%_44%,rgba(0,245,212,0.12),transparent_65%),radial-gradient(ellipse_42%_40%_at_18%_82%,rgba(245,158,11,0.1),transparent_70%)]"
        />
        {/* Subtle vertical Stark HUD scanline sweep (respects prefers-reduced-motion) */}
        <div
          aria-hidden="true"
          className="hero-hud-scanline pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-transparent via-[#00F5D4]/[0.07] to-transparent"
        />
        {/* Subtle micro blueprint grid on left fade */}
        <div
          className="pointer-events-none absolute inset-y-0 left-0 w-3/5 opacity-25"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(0,245,212,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,245,212,0.08) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
            maskImage: 'linear-gradient(to right, black 25%, transparent 95%)',
          }}
        />
        {/* Precision Arc-Reactor HUD corner brackets */}
        <span aria-hidden="true" className="pointer-events-none absolute left-5 top-5 hidden h-7 w-7 border-l-2 border-t-2 border-[#00F5D4]/45 lg:block" />
        <span aria-hidden="true" className="pointer-events-none absolute right-5 top-5 hidden h-7 w-7 border-r-2 border-t-2 border-amber-400/45 lg:block" />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-5 left-5 hidden h-7 w-7 border-b-2 border-l-2 border-amber-400/45 lg:block" />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-5 right-5 hidden h-7 w-7 border-b-2 border-r-2 border-[#00F5D4]/45 lg:block" />

        {/* Subtle right-edge Stark HUD telemetry bar (never covers the glowing eye!) */}
        <div
          aria-hidden="true"
          className="doom-mono pointer-events-none absolute bottom-8 right-8 z-10 hidden flex-col items-end gap-1.5 rounded-lg border border-[#00F5D4]/25 bg-[#050810]/68 px-3.5 py-2.5 text-[9.5px] uppercase tracking-[0.18em] text-slate-300 backdrop-blur-md xl:flex"
        >
          <div className="flex items-center gap-2 text-[#00F5D4]">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#00F5D4]" />
            <span>ARC-HUD // MARK VII TELEMETRY</span>
          </div>
          <div className="flex items-center gap-3 text-[9px] text-slate-400">
            <span>ISO 3952: <strong className="text-white">20</strong></span>
            <span>·</span>
            <span>SYSML: <strong className="text-white">7</strong></span>
            <span>·</span>
            <span>LAB: <strong className="text-[#20B879]">DOOM SPARK</strong></span>
          </div>
          <div className="h-[2px] w-44 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full w-3/4 bg-gradient-to-r from-[#00F5D4] via-sky-400 to-amber-400" />
          </div>
        </div>

        <div className="relative z-10 mx-auto w-full max-w-[1440px] px-5 py-14 sm:px-8 lg:px-12 lg:py-16">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-2xl space-y-6"
          >
            {/* Brand Emblem & Eyebrow Pill */}
            <div className="flex flex-wrap items-center gap-3">
              <motion.div
                whileHover={{ scale: 1.06, rotate: 6 }}
                className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/55 bg-black/70 p-2 shadow-[0_0_34px_-4px_rgba(245,158,11,0.58)] backdrop-blur-md"
              >
                <span className="pointer-events-none absolute -inset-1 rounded-2xl border border-[#00F5D4]/25" />
                <img
                  src="/brand-logo-gold.png"
                  alt="Logo SI-Spark"
                  className="gear-spin-hover h-full w-full object-contain"
                />
              </motion.div>
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-500/12 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300 backdrop-blur-md">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#00F5D4] shadow-[0_0_8px_#00F5D4]" />
                  SI-SPARK V7 · DÉVELOPPEMENT DE RYAD YAZIDI
                </div>
                <div className="font-mono text-[11px] text-slate-300">
                  20 Liaisons ISO 3952 · 7 Diagrammes SysML · Doom Spark IA · Muse CLI
                </div>
              </div>
            </div>

            {/* Massive Crisp Headline */}
            <div className="space-y-4">
              <h1 className="font-display text-4xl font-bold leading-[1.04] tracking-tight text-white drop-shadow-[0_6px_28px_rgba(0,0,0,0.85)] sm:text-5xl lg:text-6xl">
                Créez vos{' '}
                <span className="bg-gradient-to-r from-[#00F5D4] via-sky-300 to-amber-300 bg-clip-text text-transparent">
                  systèmes d’ingénierie
                </span>{' '}
                de zéro.
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-slate-200/95 sm:text-lg">
                <strong className="text-white">Concevez, reliez et calculez vos propres modèles :</strong> schémas cinématiques{' '}
                <strong className="text-white">20 liaisons ISO 3952</strong> (mode libre <code className="rounded bg-white/10 px-1 font-mono text-xs text-[#00F5D4]">Ctrl+K</code> &amp; solveur 2D/3D),{' '}
                <strong className="text-emerald-300">7 diagrammes SysML</strong> (REQ, BDD, IBD, STM, SEQ, UC, ACT),{' '}
                <strong className="text-sky-300">System Design 2D→3D</strong> et IA multimodale{' '}
                <strong className="text-[#20B879]">Doom Spark</strong>.
              </p>
            </div>

            {/* Primary Creation-First CTA Buttons */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => onStartBlankBuilder('pivot')}
                className="group inline-flex items-center gap-2.5 rounded-xl bg-gradient-to-r from-[#00F5D4] to-cyan-300 px-6 py-3.5 text-sm font-black text-slate-950 shadow-[0_0_36px_-6px_rgba(0,245,212,0.65)] transition hover:brightness-110 cursor-pointer"
              >
                <PenTool className="h-4 w-4" />
                Créer un Schéma ISO
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => onNavigate('spark')}
                className="group inline-flex items-center gap-2.5 rounded-xl border border-[#A88A50]/75 bg-gradient-to-r from-[#063C2C]/92 via-[#101419]/95 to-[#1f1a10]/92 px-5 py-3.5 text-sm font-bold text-[#E6EDF3] shadow-[0_0_30px_-8px_rgba(32,184,121,0.6)] backdrop-blur-md transition hover:border-[#20B879] cursor-pointer"
              >
                <DoomEmblem size={22} pulse />
                <span>
                  Doom <span className="text-[#20B879]">Spark</span>
                </span>
                <span className="doom-mono rounded border border-[#A88A50]/55 bg-[#A88A50]/14 px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-wider text-[#C9AD72]">
                  DOOM LAB
                </span>
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => onNavigate('sysml-stm')}
                className="inline-flex items-center gap-2 rounded-2xl border border-white/20 bg-black/50 px-4 py-3.5 text-sm font-semibold text-white backdrop-blur-md transition hover:border-emerald-400/60 hover:bg-black/70 cursor-pointer"
              >
                <Boxes className="h-4 w-4 text-emerald-300" />
                Studio SysML (7)
              </motion.button>

              {!isAuthenticated ? (
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="inline-flex items-center gap-2 rounded-2xl border border-amber-300/35 bg-black/45 px-4 py-3.5 text-sm font-semibold text-amber-100 backdrop-blur-md transition hover:border-amber-300/70 hover:bg-black/65 cursor-pointer"
                >
                  <Cloud className="h-4 w-4 text-amber-300" />
                  Connexion / Compte
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('workspace')}
                  className="inline-flex items-center gap-2 rounded-2xl border border-emerald-400/40 bg-emerald-950/45 px-4 py-3.5 text-sm font-semibold text-emerald-200 backdrop-blur-md transition hover:bg-emerald-900/50 cursor-pointer"
                >
                  <Users className="h-4 w-4 text-emerald-400" />
                  Duo Live · {userDisplayName}
                </button>
              )}
            </div>

            {/* Crisp Engineering Metric Strip */}
            <div className="grid max-w-xl grid-cols-2 gap-3 pt-3 sm:grid-cols-4">
              {[
                { val: '20', label: 'Liaisons ISO 3952', accent: 'text-[#00F5D4]' },
                { val: '7', label: 'Diagrammes SysML', accent: 'text-emerald-300' },
                { val: '2D→3D', label: 'System Design live', accent: 'text-amber-300' },
                { val: `${openTabCount}`, label: 'Session(s) Live', accent: 'text-sky-300' },
              ].map((st, idx) => (
                <motion.div
                  key={st.label}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.12 + idx * 0.06, duration: 0.35 }}
                  className="rounded-2xl border border-white/12 bg-black/55 px-3.5 py-3 backdrop-blur-md"
                >
                  <div className={`font-display text-2xl font-bold ${st.accent}`}>{st.val}</div>
                  <div className="mt-0.5 text-[11px] text-slate-300">{st.label}</div>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </div>

        {/* Bottom subtle scroll indicator */}
        <div className="pointer-events-none absolute bottom-5 left-1/2 hidden -translate-x-1/2 items-center gap-2 font-mono text-[10px] uppercase tracking-[0.25em] text-slate-400/75 sm:flex">
          <span>Créer &amp; modéliser de zéro</span>
          <span className="h-3 w-px bg-gradient-to-b from-[#00F5D4] to-transparent" />
        </div>
      </section>

      {/* ====================================================================
       * 1B. CREATE-FROM-SCRATCH STUDIO LAUNCHPAD + INLINE PARAMETRIC WIZARD
       * ================================================================== */}
      <section className="mx-auto max-w-[1440px] px-5 pt-14 sm:px-8 lg:px-12">
        <div className="space-y-1.5">
          <div className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-[#00F5D4]">
            00 // ATELIERS DE CRÉATION LIBRE (PARTIR DE ZÉRO)
          </div>
          <h2 className="font-display text-2xl font-bold text-white sm:text-3xl">
            Que voulez-vous concevoir aujourd’hui ?
          </h2>
          <p className="max-w-3xl text-sm text-slate-400">
            Fini les modèles figés : chaque atelier vous ouvre un véritable environnement de modélisation interactive avec solveurs numériques, édition paramétrique, sauvegarde et export natif.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              title: 'Schéma ISO 3952 vierge',
              badge: 'CAO 2D/3D',
              desc: 'Posez vos solides Sᵢ, liaisons normalisées, barres, engrenages & lois moteur.',
              accent: 'border-[#00F5D4]/40 hover:border-[#00F5D4] bg-[#00F5D4]/5',
              iconColor: 'text-[#00F5D4]',
              Icon: PenTool,
              onClick: () => onStartBlankBuilder('pivot'),
            },
            {
              title: 'Doom Spark IA Lab',
              badge: 'GEMINI · DOOM',
              desc: 'Prompt ou image → schéma cinématique ISO 3952 + 7 SysML, ou System Design 2D/3D + PySpark.',
              accent: 'border-emerald-400/45 hover:border-amber-300 bg-emerald-500/8',
              iconColor: 'text-emerald-300',
              Icon: Workflow,
              onClick: () => onNavigate('spark'),
            },
            {
              title: 'System Design 2D → 3D',
              badge: 'REACT FLOW · 3D',
              desc: 'Glissez-déposez 24 briques Cloud/IT depuis un canvas vierge et projetez en 3D WebGL.',
              accent: 'border-violet-400/40 hover:border-violet-300 bg-violet-500/5',
              iconColor: 'text-violet-300',
              Icon: Network,
              onClick: () => onNavigate('system-design'),
            },
            {
              title: 'Liaisons & Torseurs (20)',
              badge: 'TOPOLOGIE',
              desc: '20 liaisons normalisées, torseurs cinématiques/statiques, mobilité m, cycles γ & h.',
              accent: 'border-amber-400/40 hover:border-amber-300 bg-amber-500/5',
              iconColor: 'text-amber-300',
              Icon: GitFork,
              onClick: () => onNavigate('joints'),
            },
            {
              title: 'Studio SysML (7 diag.)',
              badge: 'STM · SEQ · UC · ACT',
              desc: 'Créez Exigences, BDD, IBD, États-Transitions simulés, Séquence, Cas d’utilisation & Activités.',
              accent: 'border-sky-400/40 hover:border-sky-300 bg-sky-500/5',
              iconColor: 'text-sky-300',
              Icon: Boxes,
              onClick: () => onNavigate('sysml-home'),
            },
          ].map((c) => (
            <button
              key={c.title}
              type="button"
              onClick={c.onClick}
              className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 ${c.accent}`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <c.Icon className={`h-5 w-5 ${c.iconColor}`} />
                  <span className="rounded bg-black/50 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-300">
                    {c.badge}
                  </span>
                </div>
                <div className="mt-3 font-display text-sm font-bold text-white">{c.title}</div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{c.desc}</p>
              </div>
              <div className={`mt-3 inline-flex items-center gap-1 font-mono text-[10px] font-bold ${c.iconColor}`}>
                <span>Créer maintenant</span>
                <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-1" />
              </div>
            </button>
          ))}
        </div>

        {/* INLINE PARAMETRIC MECHANISM CREATOR */}
        <div className="mt-6 rounded-3xl border border-cyan-500/30 bg-gradient-to-r from-[#071121] via-[#091529] to-[#07101f] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#00F5D4]/15 text-[#00F5D4] ring-1 ring-[#00F5D4]/40">
                <Wand2 className="h-4 w-4" />
              </span>
              <div>
                <div className="font-display text-sm font-bold text-white">
                  Assistant Rapide — Initialiser votre mécanisme avec vos propres cotes (mm)
                </div>
                <div className="text-[11px] text-slate-400">
                  S’ouvre directement en mode édition libre (solveur PBD boucles fermées + grille aimantée + modeleur CAO).
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const proj = buildMechanismFromWizard({
                  ...DEFAULT_WIZARD_PARAMS,
                  name: quickName.trim() || 'Mon Mécanisme',
                  archetype: quickArchetype,
                  l1: quickL1,
                  l2: quickL2,
                });
                onOpenProject(proj, true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00F5D4] to-sky-400 px-4 py-2 text-xs font-bold text-slate-950 hover:brightness-110"
            >
              <Database className="h-3.5 w-3.5" />
              Générer &amp; éditer mon modèle
            </button>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-[11px] text-slate-400">
              Nom du projet
              <input
                type="text"
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-[#00F5D4] focus:outline-none"
              />
            </label>
            <label className="text-[11px] text-slate-400">
              Base structurelle
              <select
                value={quickArchetype}
                onChange={(e) => setQuickArchetype(e.target.value as WizardArchetype)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-cyan-200 focus:border-[#00F5D4] focus:outline-none"
              >
                <option value="blank_empty">Canvas 100 % vierge (bâti S0)</option>
                <option value="arm_2r">Chaîne ouverte 2R (2 bras)</option>
                <option value="arm_3r">Bras robotique 3R</option>
                <option value="custom_4r">Quadrilatère fermé 4R</option>
                <option value="motor_slider">Axe linéaire (glissière)</option>
                <option value="screw_nut">Actionneur Vis-Écrou</option>
                <option value="gear_pair">Train d’engrenage (2 roues)</option>
              </select>
            </label>
            <label className="text-[11px] text-slate-400">
              Cote L₁ : <strong className="font-mono text-[#00F5D4]">{quickL1} mm</strong>
              <input
                type="range"
                min={30}
                max={160}
                value={quickL1}
                onChange={(e) => setQuickL1(Number(e.target.value))}
                className="mt-2.5 w-full accent-[#00F5D4]"
              />
            </label>
            <label className="text-[11px] text-slate-400">
              Cote L₂ : <strong className="font-mono text-sky-300">{quickL2} mm</strong>
              <input
                type="range"
                min={35}
                max={190}
                value={quickL2}
                onChange={(e) => setQuickL2(Number(e.target.value))}
                className="mt-2.5 w-full accent-sky-400"
              />
            </label>
          </div>
        </div>
      </section>

      {/* ====================================================================
       * 2. INTERACTIVE 12 ISO 3952 JOINT SYMBOLS BAR — CORE PURPOSE!
       * ================================================================== */}
      <section className="mx-auto max-w-[1440px] px-5 py-14 sm:px-8 lg:px-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-[#00F5D4]">
              01 // CONSTRUCTEUR NORMALISÉ ISO 3952
            </div>
            <h2 className="font-display text-2xl font-bold text-white sm:text-3xl">
              Cliquez un symbole de liaison pour démarrer votre schéma
            </h2>
            <p className="max-w-2xl text-sm text-slate-400">
              Les 20 liaisons mécaniques normalisées (2D plan &amp; 3D isométrique) avec calcul automatique des degrés de liberté, torseurs cinématiques, mobilité <code className="text-cyan-300">m</code> et degré d’hyperstaticité <code className="text-amber-300">h = m − Iᶜ + 6γ</code>.
            </p>
          </div>
          <div className="rounded-2xl border border-cyan-500/25 bg-slate-900/70 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-white">{activeJointMeta.label}</span>
              <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#00F5D4]">
                {activeJointMeta.ddl} DDL · {6 - activeJointMeta.ddl} inconnues statiques
              </span>
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-400">
              {(() => {
                const dof = activeJointMeta.getDof('z');
                return `Tx:${dof.tx} Ty:${dof.ty} Tz:${dof.tz} · Rx:${dof.rx} Ry:${dof.ry} Rz:${dof.rz} · ${activeJointMeta.isoCode}`;
              })()}
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12">
          {FEATURED_JOINTS.map((type) => {
            const meta = JOINT_CATALOG[type];
            const isActive = hoveredJoint === type;
            return (
              <button
                key={type}
                type="button"
                onMouseEnter={() => setHoveredJoint(type)}
                onClick={() => onStartBlankBuilder(type)}
                className={`group flex flex-col items-center rounded-2xl border p-3 text-center transition ${
                  isActive
                    ? 'border-[#00F5D4]/80 bg-[#00F5D4]/10 shadow-[0_0_24px_-6px_rgba(0,245,212,0.45)] -translate-y-0.5'
                    : 'border-slate-800/90 bg-slate-900/50 hover:border-slate-600'
                }`}
              >
                <svg viewBox="-32 -22 64 44" className="h-10 w-full overflow-visible">
                  <Iso3952Symbol
                    type={type}
                    color1="#94A3B8"
                    color2={isActive ? '#00F5D4' : '#F59E0B'}
                    angleDeg={0}
                    orientation={type === 'pivot' || type === 'rotule' ? 'end' : 'axial'}
                  />
                </svg>
                <span className="mt-1.5 line-clamp-1 text-[10px] font-semibold text-slate-200 group-hover:text-white">
                  {meta.label}
                </span>
                <span className="font-mono text-[9px] text-slate-500">{meta.ddl} ddl</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* ====================================================================
       * 3. OPTIONAL REFERENCE EXAMPLES GALLERY (8 PRESERVED SOLVERS — SECONDARY)
       * ================================================================== */}
      <section className="border-y border-slate-800/80 bg-gradient-to-b from-[#070c17] to-[#050810]">
        <div className="mx-auto max-w-[1440px] px-5 py-10 sm:px-8 lg:px-12">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
                02 // EXEMPLES DE RÉFÉRENCE (OPTIONNELS · POUR INSPIRATION OU DUPLICATION)
              </div>
              <h2 className="font-display text-lg font-bold text-slate-100 sm:text-xl">
                Bibliothèque pédagogique — 8 mécanismes animés à modifier librement
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {showRefExamples && (
                <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950/80 p-1 text-xs font-medium">
                  {([
                    ['all', 'Tous (8)'],
                    ['new', 'Avancés (4)'],
                    ['classic', 'Classiques CPGE (4)'],
                  ] as const).map(([key, lbl]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setGalleryFilter(key)}
                      className={`rounded-lg px-3 py-1.5 transition ${
                        galleryFilter === key
                          ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => setShowRefExamples((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-400/60 hover:text-white"
              >
                {showRefExamples ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5 text-[#00F5D4]" /> Masquer les exemples
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5 text-[#00F5D4]" /> Afficher les 8 exemples
                  </>
                )}
              </button>
            </div>
          </div>

          {!showRefExamples && (
            <div className="mt-4 flex flex-wrap gap-2">
              {DEMO_SYSTEMS.map((demo) => (
                <button
                  key={demo.id}
                  type="button"
                  onClick={() => onOpenProject(demo, true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/50 px-3 py-1.5 text-[11px] font-medium text-slate-300 transition hover:border-[#00F5D4]/50 hover:text-white"
                >
                  <PenTool className="h-3 w-3 text-slate-500" />
                  <span>{demo.name}</span>
                </button>
              ))}
            </div>
          )}

          {showRefExamples && (
          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
            {displayedDemos.map((demo) => {
              const an = computeMechanicalAnalysis(demo);
              const isNew = newIds.has(demo.id);
              return (
                <div
                  key={demo.id}
                  className="group flex flex-col overflow-hidden rounded-3xl border border-slate-800/90 bg-[#080e1c] transition duration-300 hover:-translate-y-1 hover:border-[#00F5D4]/55 hover:shadow-[0_18px_50px_-20px_rgba(0,245,212,0.35)]"
                >
                  {/* Live Animated SVG Preview */}
                  <div
                    onClick={() => onOpenProject(demo, false)}
                    className="relative aspect-[16/10] cursor-pointer overflow-hidden border-b border-slate-800/80 bg-[#050912]"
                  >
                    <MiniKinematicPreview
                      project={demo}
                      width={440}
                      height={275}
                      animate
                      speed={0.9}
                      showTrajectories
                      showLabels={false}
                    />
                    <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1.5">
                      {isNew && (
                        <span className="rounded-md border border-amber-400/50 bg-amber-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-200 backdrop-blur-sm">
                          ★ NOUVEAU
                        </span>
                      )}
                      <span className="rounded-md border border-slate-700/80 bg-black/60 px-1.5 py-0.5 font-mono text-[9px] text-slate-300 backdrop-blur-sm">
                        N={an.N} · L={an.L} · h={an.h}
                      </span>
                    </div>
                    <div className="pointer-events-none absolute right-2.5 top-2.5 flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[9px] font-bold text-emerald-300 ring-1 ring-emerald-500/35">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                      LIVE
                    </div>
                  </div>

                  {/* Card Info + Quick Actions */}
                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <div className="font-mono text-[10px] text-cyan-400/90">{demo.domain}</div>
                      <h3 className="mt-0.5 font-display text-base font-bold text-white group-hover:text-[#00F5D4] transition">
                        {demo.name}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-400">{demo.subtitle}</p>
                    </div>

                    <div className="mt-4 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenProject(demo, false)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#00F5D4]/15 px-3 py-2 text-xs font-bold text-[#00F5D4] ring-1 ring-[#00F5D4]/35 transition hover:bg-[#00F5D4] hover:text-slate-950"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Simuler
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenProject(demo, true)}
                        className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-amber-400/50 hover:text-white"
                        title="Ouvrir dans l’Éditeur de symboles ISO 3952"
                      >
                        <PenTool className="h-3.5 w-3.5" />
                        Éditer
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </div>
      </section>

      {/* ====================================================================
       * 4. PLATFORM BENTO ARCHITECTURE — SPARK (PYSPARK + IA), MULTI-WORK, SYSML
       * ================================================================== */}
      <section className="mx-auto max-w-[1440px] px-5 py-16 sm:px-8 lg:px-12">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Flagship Doom Spark — DOOM INTELLIGENCE LAB Card */}
          <div className="doom-metal-panel-gold relative flex flex-col justify-between overflow-hidden rounded-2xl p-6 sm:p-8 lg:col-span-7">
            <img
              src="/doom-spark-bg.jpg"
              alt="Doom Spark Intelligence Lab"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[70%_26%] opacity-42"
              style={{ filter: 'grayscale(0.28) saturate(0.72) contrast(1.14) brightness(0.76)' }}
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#080A0D] via-[#0c1115]/88 to-[#080A0D]/40" />
            <div className="relative z-10 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <DoomEmblem size={30} />
                <span className="doom-mono inline-flex items-center gap-1.5 rounded border border-[#A88A50]/55 bg-[#080A0D]/80 px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.18em] text-[#C9AD72]">
                  DOOM INTELLIGENCE LAB · GEMINI {hasGeminiKey ? '· CLÉ ACTIVE' : '· AUTO-CASCADE'}
                </span>
              </div>
              <h3 className="font-display text-2xl font-bold text-[#E6EDF3] sm:text-3xl">
                Doom <span className="text-[#20B879]">Spark</span> — Forge IA Multimodale &amp; PySpark
              </h3>
              <p className="max-w-xl text-sm leading-relaxed text-[#AEB7C0]">
                <strong className="text-[#C9AD72]">Mission 01 :</strong> saisissez un prompt ou déposez une image de système pour générer un schéma cinématique ISO 3952 (20 liaisons), ses <strong className="text-white">7 diagrammes SysML</strong> et un blueprint 2400×1360.{' '}
                <strong className="text-[#20B879]">Mission 02 :</strong> décrivez une architecture IT et obtenez votre <strong className="text-white">System Design interactif 2D &amp; 3D WebGL</strong> (+ 12 Agents IA &amp; PySpark DAG).
              </p>
              <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-[#AEB7C0]">
                {['Image/Prompt → ISO 3952', '7 Diagrammes SysML auto', 'Prompt → System Design 2D/3D', 'PySpark DAG 27 ops'].map((chip) => (
                  <span key={chip} className="inline-flex items-center gap-1 rounded border border-[#303943] bg-[#080A0D]/80 px-2.5 py-1">
                    <CheckCircle2 className="h-3 w-3 text-[#20B879]" />
                    {chip}
                  </span>
                ))}
              </div>
            </div>
            <div className="relative z-10 mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigate('spark')}
                className="inline-flex items-center gap-2 rounded-xl border border-[#20B879]/80 bg-gradient-to-r from-[#087A50] to-[#0b9462] px-5 py-3 text-sm font-bold text-white shadow-[0_0_28px_-8px_rgba(32,184,121,0.65)] transition hover:brightness-110 cursor-pointer"
              >
                <Zap className="h-4 w-4 text-[#C9AD72]" />
                Entrer dans Doom Spark
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onStartBlankBuilder()}
                className="inline-flex items-center gap-2 rounded-xl border border-[#303943] bg-[#101419]/90 px-4 py-3 text-xs font-semibold text-[#AEB7C0] hover:border-[#A88A50]/65 hover:text-white cursor-pointer"
              >
                <FilePlus2 className="h-4 w-4 text-[#20B879]" />
                Partir d’un canvas vierge
              </button>
            </div>
          </div>

          {/* Supabase Multi-Work Card */}
          <div className="flex flex-col justify-between rounded-3xl border border-emerald-500/25 bg-gradient-to-br from-emerald-950/30 via-[#080f1e] to-[#080e1c] p-6 sm:p-8 lg:col-span-5">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                <Shield className="h-3.5 w-3.5" />
                SUPABASE AUTH &amp; REALTIME
              </div>
              <h3 className="font-display text-2xl font-bold text-white">
                Multi-Work collaboratif en temps réel
              </h3>
              <p className="text-sm leading-relaxed text-slate-300">
                Créez votre compte, ouvrez <strong>plusieurs schémas cinématiques en onglets simultanés</strong>,
                partagez votre code d’invitation à 8 caractères avec votre équipe, sauvegardez des snapshots
                de version et commentez en direct.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('workspace')}
                className="inline-flex items-center gap-2 rounded-2xl bg-emerald-500/20 px-5 py-3 text-sm font-bold text-emerald-200 ring-1 ring-emerald-400/45 transition hover:bg-emerald-500/30"
              >
                <Users className="h-4 w-4" />
                Ouvrir Multi-Work
              </button>
              {!isAuthenticated && (
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="inline-flex items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-semibold text-white hover:border-emerald-400/50"
                >
                  Inscription gratuite
                </button>
              )}
            </div>
          </div>

          {/* 4 Secondary Modules keeping all 100% of existing workshops accessible */}
          {[
            {
              id: 'joints' as WorkshopId,
              Icon: GitFork,
              color: 'text-[#00F5D4]',
              title: 'Graphe Liaisons & Labo Plücker',
              desc: 'Torseurs cinématiques KaTeX, matrice 6-DDL, détection cycles fondamentaux BFS & rang jacobien.',
            },
            {
              id: 'sysml-req' as WorkshopId,
              Icon: Boxes,
              color: 'text-violet-300',
              title: 'Suite SysML (7 diagrammes)',
              desc: 'Exigences liées aux paramètres, blocs de définition, flux MEI animés, audit qualité QC & auto-réparation.',
            },
            {
              id: 'ingestion' as WorkshopId,
              Icon: UploadCloud,
              color: 'text-sky-300',
              title: 'Ingestion Image · PDF · Vidéo',
              desc: 'Tracking 2D de trajectoires vidéo (heatmap, Kåsa cercle, PCA droite) & pipeline 4 agents Gemini.',
            },
            {
              id: 'system-design' as WorkshopId,
              Icon: Network,
              color: 'text-rose-300',
              title: 'System Design Studio',
              desc: 'Framework 5 étapes (Spotify, Booking, WhatsApp, Pont IoT), calculateur QPS/To, SPOF & cours vidéo.',
            },
          ].map((card) => {
            const Icon = card.Icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onNavigate(card.id)}
                className="group flex flex-col items-start justify-between rounded-2xl border border-slate-800/90 bg-slate-900/45 p-5 text-left transition hover:border-cyan-400/45 hover:bg-slate-900/80 lg:col-span-3"
              >
                <div>
                  <div className="mb-3 inline-flex rounded-xl border border-slate-800 bg-slate-950 p-2.5">
                    <Icon className={`h-5 w-5 ${card.color}`} />
                  </div>
                  <h4 className="font-display text-sm font-bold text-white group-hover:text-[#00F5D4] transition">
                    {card.title}
                  </h4>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{card.desc}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-slate-400 group-hover:text-white">
                  Ouvrir l’atelier <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-1" />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Clean Minimal Footer */}
      <footer className="border-t border-slate-800/80 bg-[#04060c] px-5 py-6 text-xs text-slate-500 sm:px-8 lg:px-12">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <img src="/brand-logo.png" alt="Logo" className="h-6 w-6 object-contain opacity-85" />
            <span className="font-display font-bold tracking-wider text-slate-300">
              SI-<span className="text-[#00F5D4]">SPARK</span>
            </span>
            <span className="hidden font-mono text-[10px] text-amber-300/80 sm:inline">
              · Développement de RYAD YAZIDI
            </span>
            <span className="hidden font-mono text-[10px] text-slate-600 md:inline">
              // ISO 3952 (20) · SysML (7) · Doom Spark · Muse CLI
            </span>
          </div>
          <div className="flex items-center gap-4 font-mono text-[10px]">
            <button type="button" onClick={() => onNavigate('kinematics')} className="hover:text-cyan-300 cursor-pointer">
              <Cog className="mr-1 inline h-3 w-3" />Éditeur ISO
            </button>
            <button type="button" onClick={() => onNavigate('spark')} className="hover:text-[#20B879] cursor-pointer">
              ★ Doom Spark
            </button>
            <button type="button" onClick={() => onNavigate('export')} className="hover:text-white cursor-pointer">
              Exports 4K / Python / OpenSCAD
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
