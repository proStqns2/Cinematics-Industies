import { memo } from 'react';
import { ArrowRight, Boxes, Box, Cpu, GitFork, Network, Sparkles } from 'lucide-react';
import type { JointType, WorkshopId } from '../../types/mecha';
import type { SparkStudioMode } from '../../components/workshops/CinematicsSparkWorkshop';
import { ActionButton } from './primitives';
import { HomeTelemetryDock } from './HomeTelemetryDock';
import { HomeHeroV2 } from './HomeHeroV2';

interface HomeHeroProps {
  onNavigate: (workshop: WorkshopId) => void;
  onStartBlankBuilder: (preselectJoint?: JointType) => void;
  onOpenSparkMode: (mode: SparkStudioMode) => void;
  onOpenArduinoStudio: () => void;
}

function HomeHeroView(props: HomeHeroProps) {
  // Redesigned landing (HomeHeroV2) is the default since commit 123c295f
  // ("complete flagged landing redesign"). Keep an explicit kill-switch:
  //  - ?homeHero=legacy forces the legacy hero (dev only)
  //  - VITE_HOME_HERO_V2=false forces the legacy hero in any env
  const homeHeroOverride =
    import.meta.env.DEV ? new URLSearchParams(window.location.search).get('homeHero') : null;
  const flagEnabled =
    homeHeroOverride === 'legacy'
      ? false
      : homeHeroOverride === 'v2'
        ? true
        : import.meta.env.VITE_HOME_HERO_V2 !== 'false';
  return flagEnabled ? (
    <>
      <HomeHeroV2 {...props} />
      <div className="border-b border-white/5 bg-[#050a12] px-5 py-4 sm:px-8 lg:px-10">
        <div className="mx-auto max-w-7xl"><HomeTelemetryDock /></div>
      </div>
    </>
  ) : <HomeHeroLegacy {...props} />;
}

function HomeHeroLegacy({ onNavigate, onStartBlankBuilder, onOpenSparkMode, onOpenArduinoStudio }: HomeHeroProps) {
  return (
    <section aria-labelledby="home-hero-title" className="relative isolate min-h-[88vh] overflow-hidden border-b border-white/10">
      <img src="/images/hero-ironman-command.jpg" alt="" aria-hidden="true" fetchPriority="high" decoding="async" className="absolute inset-0 -z-20 h-full w-full object-cover object-center" />
      <div aria-hidden="true" className="home-hero-scrim pointer-events-none absolute inset-0 -z-10" />
      <div className="mx-auto flex min-h-[88vh] w-full max-w-7xl flex-col justify-between gap-12 px-5 pb-6 pt-12 sm:px-8 sm:pb-8 sm:pt-16 lg:px-10 lg:pt-20">
        <div className="flex flex-1 items-center py-8">
          <div className="max-w-2xl space-y-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-[var(--surface-elevated)]/95 px-3 py-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-200">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300" aria-hidden="true" />
              SI-STUDIO <span className="text-slate-500">·</span> SUITE D’INGÉNIERIE &amp; SYNTHÈSE IA
            </div>
            <h1 id="home-hero-title" className="max-w-2xl font-display text-4xl font-semibold leading-[1.04] tracking-tight text-slate-50 sm:text-5xl lg:text-6xl">
              Ingénierie de précision.<br /><span className="text-cyan-200">Propulsée par l’intelligence artificielle.</span>
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-slate-200 sm:text-lg">
              De l’esquisse cinématique ISO 3952 à l’architecture système SysML et à la modélisation 3D, concevez, simulez et validez vos systèmes complexes dans un atelier unifié haute performance. Chaque outil reste spécialisé tandis que vos méthodes et vos livrables s’inscrivent dans un même flux de conception.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1 sm:gap-4">
              <ActionButton variant="primary" className="min-h-12 px-5" onClick={() => onStartBlankBuilder()} trailing={<ArrowRight size={16} aria-hidden="true" />}>Lancer un atelier</ActionButton>
              <ActionButton variant="secondary" className="min-h-12 border-amber-400/45 px-5" icon={<Sparkles size={15} aria-hidden="true" />} onClick={() => onOpenSparkMode('forge')}>Ouvrir SI-Spark IA</ActionButton>
              <ActionButton variant="quiet" className="min-h-12 px-3" icon={<Box size={15} aria-hidden="true" />} onClick={() => onNavigate('si-cad')}>Modélisation 3D · SI-CAD</ActionButton>
            </div>
            <nav aria-label="Raccourcis vers les ateliers" className="flex flex-wrap gap-x-6 gap-y-3 pt-2 text-sm text-slate-200">
              <button type="button" className="hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300" onClick={() => onNavigate('kinematics')}><GitFork className="mr-1 inline" size={14} aria-hidden="true" />Cinématique ISO 3952</button>
              <button type="button" className="hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300" onClick={() => onNavigate('sysml-home')}><Boxes className="mr-1 inline" size={14} aria-hidden="true" />SysML Studio (7 vues)</button>
              <button type="button" className="hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300" onClick={() => onNavigate('system-design')}><Network className="mr-1 inline" size={14} aria-hidden="true" />System Design 2D/3D</button>
              <button type="button" aria-label="Arduino Studio — قيد الصيانة" title="Arduino Studio — قيد الصيانة" className="hover:text-emerald-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300" onClick={onOpenArduinoStudio}><Cpu className="mr-1 inline" size={14} aria-hidden="true" /><span lang="ar" dir="rtl">قيد الصيانة</span></button>
            </nav>
          </div>
        </div>
        <HomeTelemetryDock />
      </div>
    </section>
  );
}

export const HomeHero = memo(HomeHeroView);
