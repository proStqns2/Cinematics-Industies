import React, { useState } from 'react';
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
} from 'lucide-react';
import type { JointType, MechaProject, WorkshopId } from '../../types/mecha';
import { DEMO_SYSTEMS } from '../../data/demoSystems';
import { JOINT_CATALOG, computeMechanicalAnalysis } from '../../utils/mechanicalCalc';
import { Iso3952Symbol } from '../../engine/iso3952Symbols';
import { MiniKinematicPreview } from '../kinematics/MiniKinematicPreview';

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
          alt="Cinematics Industries Hero Background"
          className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-[76%_center] sm:object-[72%_center] scale-[1.02]"
        />
        {/* High-design asymmetrical dark gradient scrim */}
        <div className="hero-stark-vignette pointer-events-none absolute inset-0" />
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

        <div className="relative z-10 mx-auto w-full max-w-[1440px] px-5 py-16 sm:px-8 lg:px-12 lg:py-20">
          <div className="max-w-2xl space-y-7">
            {/* Brand Emblem & Eyebrow Pill */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/45 bg-black/65 p-2 shadow-[0_0_32px_-4px_rgba(245,158,11,0.55)] backdrop-blur-md">
                <img
                  src="/brand-logo-gold.png"
                  alt="Logo Cinematics Industries"
                  className="gear-spin-hover h-full w-full object-contain"
                />
              </div>
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/35 bg-amber-500/10 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300 backdrop-blur-md">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#00F5D4] shadow-[0_0_8px_#00F5D4]" />
                  CINEMATICS INDUSTRIES · STUDIO V2
                </div>
                <div className="font-mono text-[11px] text-slate-400">
                  Norme ISO 3952 · Solveur Analytique 2D/3D · Spark IA · Supabase Multi-Work
                </div>
              </div>
            </div>

            {/* Massive Crisp Headline */}
            <div className="space-y-4">
              <h1 className="font-display text-4xl font-bold leading-[1.04] tracking-tight text-white sm:text-5xl lg:text-6xl">
                Créez des{' '}
                <span className="bg-gradient-to-r from-[#00F5D4] via-sky-300 to-amber-300 bg-clip-text text-transparent">
                  schémas cinématiques
                </span>{' '}
                qui prennent vie.
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Assemblez vos mécanismes par <strong className="text-white">symboles de liaisons normalisés ISO 3952</strong>,
                générez instantanément un système complet par prompt avec{' '}
                <strong className="text-amber-300">Cinematics Spark</strong>, simulez trajectoires,
                vitesses &amp; torseurs et collaborez en temps réel via{' '}
                <strong className="text-[#00F5D4]">Multi-Work Cloud</strong>.
              </p>
            </div>

            {/* Primary CTA Buttons */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onStartBlankBuilder('pivot')}
                className="group inline-flex items-center gap-2.5 rounded-2xl bg-gradient-to-r from-[#00F5D4] to-cyan-300 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-[0_0_36px_-6px_rgba(0,245,212,0.65)] transition hover:scale-[1.02] hover:brightness-110"
              >
                <PenTool className="h-4 w-4" />
                Construire un Schéma ISO
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('spark')}
                className="spark-btn-premium group inline-flex items-center gap-2.5 rounded-2xl px-6 py-3.5 text-sm font-bold text-amber-100 transition hover:scale-[1.02]"
              >
                <Sparkles className="h-4 w-4 text-amber-300" />
                Cinematics Spark IA
                <span className="rounded-md bg-amber-400/25 px-1.5 py-0.5 font-mono text-[9px] uppercase text-amber-200">
                  PRO
                </span>
              </button>

              {!isAuthenticated ? (
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="inline-flex items-center gap-2 rounded-2xl border border-white/20 bg-black/45 px-5 py-3.5 text-sm font-semibold text-white backdrop-blur-md transition hover:border-cyan-400/60 hover:bg-black/65"
                >
                  <Cloud className="h-4 w-4 text-[#00F5D4]" />
                  Créer un compte
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('workspace')}
                  className="inline-flex items-center gap-2 rounded-2xl border border-emerald-400/40 bg-emerald-950/40 px-5 py-3.5 text-sm font-semibold text-emerald-200 backdrop-blur-md transition hover:bg-emerald-900/40"
                >
                  <Users className="h-4 w-4 text-emerald-400" />
                  Espace de {userDisplayName}
                </button>
              )}
            </div>

            {/* Crisp Engineering Metric Strip */}
            <div className="grid max-w-xl grid-cols-2 gap-3 pt-4 sm:grid-cols-4">
              {[
                { val: '12', label: 'Symboles ISO 3952', accent: 'text-[#00F5D4]' },
                { val: '8', label: 'Solveurs animés', accent: 'text-amber-300' },
                { val: hasGeminiKey ? 'ON' : 'READY', label: 'Spark Gemini IA', accent: 'text-rose-400' },
                { val: `${openTabCount}`, label: 'Onglet(s) ouverts', accent: 'text-emerald-300' },
              ].map((st) => (
                <div
                  key={st.label}
                  className="rounded-2xl border border-white/10 bg-black/50 px-3.5 py-3 backdrop-blur-md"
                >
                  <div className={`font-display text-2xl font-bold ${st.accent}`}>{st.val}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">{st.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom subtle scroll indicator */}
        <div className="pointer-events-none absolute bottom-5 left-1/2 hidden -translate-x-1/2 items-center gap-2 font-mono text-[10px] uppercase tracking-[0.25em] text-slate-400/75 sm:flex">
          <span>Explorer les symboles &amp; mécanismes animés</span>
          <span className="h-3 w-px bg-gradient-to-b from-[#00F5D4] to-transparent" />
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
              Les 12 liaisons mécaniques normalisées (2D plan &amp; 3D isométrique) avec calcul automatique des degrés de liberté, torseurs cinématiques, mobilité <code className="text-cyan-300">m</code> et degré d’hyperstaticité <code className="text-amber-300">h = m − Iᶜ + 6γ</code>.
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
       * 3. LIVE REMARKABLE MOVING MECHANISMS GALLERY (8 ANALYTICAL SOLVERS!)
       * ================================================================== */}
      <section className="border-y border-slate-800/80 bg-gradient-to-b from-[#070c17] to-[#050810]">
        <div className="mx-auto max-w-[1440px] px-5 py-16 sm:px-8 lg:px-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
                02 // BIBLIOTHÈQUE CINÉMATIQUE EN MOUVEMENT
              </div>
              <h2 className="font-display text-2xl font-bold text-white sm:text-3xl">
                8 mécanismes remarquables animés en temps réel
              </h2>
              <p className="text-sm text-slate-400">
                Chaque schéma tourne en direct sur son solveur analytique exact (lois de levée, ressorts dynamiques, engrenages, Croix de Malte, retour rapide…).
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950/80 p-1 text-xs font-medium">
              {([
                ['all', 'Tous (8)'],
                ['new', 'Nouveaux ★ (4)'],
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
          </div>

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
        </div>
      </section>

      {/* ====================================================================
       * 4. PLATFORM BENTO ARCHITECTURE — SPARK, MULTI-WORK, SYSML, SYSTEM DESIGN
       * ================================================================== */}
      <section className="mx-auto max-w-[1440px] px-5 py-16 sm:px-8 lg:px-12">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Flagship Spark Card */}
          <div className="spark-card-glow flex flex-col justify-between rounded-3xl p-6 sm:p-8 lg:col-span-7">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200">
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                PAGE PREMIUM · CINEMATICS SPARK
              </div>
              <h3 className="font-display text-2xl font-bold text-white sm:text-3xl">
                Un prompt texte → Schéma cinématique animé + Schéma des liaisons
              </h3>
              <p className="max-w-xl text-sm leading-relaxed text-slate-300">
                Connectez votre clé API Gemini (AI Studio ou Vertex Express), décrivez n’importe quel mécanisme
                (<em>« pompe à pistons radiaux »</em>, <em>« bras SCARA 3 axes »</em>, <em>« croix de Malte »</em>…) et Spark génère instantanément les solides <code className="text-amber-300">Sᵢ</code>, liaisons normalisées <code className="text-cyan-300">Lⱼ</code>, animation temps réel, graphe nodal, torseurs KaTeX et exigences SysML.
              </p>
              <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-slate-300">
                {['Animation 2D/3D directe', 'Graphe liaisons + h auto', 'Mode isostatique h=0', 'Sauvegarde Cloud 1-clic'].map((chip) => (
                  <span key={chip} className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1">
                    <CheckCircle2 className="h-3 w-3 text-amber-300" />
                    {chip}
                  </span>
                ))}
              </div>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigate('spark')}
                className="spark-btn-premium inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold text-amber-100"
              >
                <Zap className="h-4 w-4 text-amber-300" />
                Lancer Cinematics Spark
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onStartBlankBuilder()}
                className="inline-flex items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900/70 px-4 py-3 text-xs font-semibold text-slate-200 hover:border-cyan-400/50"
              >
                <FilePlus2 className="h-4 w-4 text-[#00F5D4]" />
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
              title: 'Suite SysML (req · bdd · ibd)',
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
              CINEMATICS INDUSTRIES
            </span>
            <span className="hidden font-mono text-[10px] text-slate-600 sm:inline">
              // ISO 3952 · SysML · Spark IA · Supabase Multi-Work
            </span>
          </div>
          <div className="flex items-center gap-4 font-mono text-[10px]">
            <button type="button" onClick={() => onNavigate('kinematics')} className="hover:text-cyan-300">
              <Cog className="mr-1 inline h-3 w-3" />Éditeur ISO
            </button>
            <button type="button" onClick={() => onNavigate('spark')} className="hover:text-amber-300">
              ★ Spark
            </button>
            <button type="button" onClick={() => onNavigate('export')} className="hover:text-white">
              Exports 4K / Python / OpenSCAD
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
