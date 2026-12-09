import React from 'react';
import {
  ArrowRight,
  Boxes,
  Cpu,
  FilePlus2,
  Layers,
  Network,
  Sparkles,
} from 'lucide-react';
import type { WorkshopId } from '../../types/mecha';
import type { SparkStudioMode } from './CinematicsSparkWorkshop';

interface HomeHeroProps {
  onNavigate: (workshop: WorkshopId) => void;
  onStartBlankBuilder: () => void;
  onOpenArduinoStudio: () => void;
  onOpenSparkMode?: (mode: SparkStudioMode) => void;
}

/** Calm, static landing hero: no fake telemetry, number counters, parallax or neural canvas. */
export const HomeHero: React.FC<HomeHeroProps> = ({
  onNavigate,
  onStartBlankBuilder,
  onOpenArduinoStudio,
  onOpenSparkMode,
}) => (
  <section
    aria-labelledby="home-hero-title"
    className="si-home-hero relative isolate flex min-h-[min(740px,calc(100vh-3.5rem))] w-full items-center overflow-hidden border-b border-white/10 bg-[#070b11]"
  >
    <img
      src="/hero-bg.jpg"
      alt=""
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-20 h-full w-full object-cover object-[72%_center] opacity-55"
    />
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(90deg,#070b11_0%,rgba(7,11,17,.96)_32%,rgba(7,11,17,.62)_63%,rgba(7,11,17,.28)_100%),linear-gradient(0deg,#070b11_0%,transparent_38%,rgba(7,11,17,.35)_100%)]" />
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 opacity-70 [background:radial-gradient(ellipse_at_76%_45%,rgba(36,197,223,.12),transparent_42%)]" />

    <div className="mx-auto w-full max-w-[1440px] px-5 py-16 sm:px-8 sm:py-20 lg:px-12 lg:py-24">
      <div className="max-w-[740px]">
        <div className="inline-flex items-center gap-2 rounded-full border border-slate-500/35 bg-[#0d1520]/80 px-3.5 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-300 shadow-lg shadow-black/10 backdrop-blur-md">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-cyan-300" />
          SI-STUDIO <span className="text-slate-500">/</span> Atelier d’ingénierie
        </div>

        <h1 id="home-hero-title" className="mt-7 max-w-[720px] font-display text-4xl font-semibold leading-[1.08] tracking-[-0.04em] text-white sm:text-5xl lg:text-[64px]">
          Concevez vos systèmes d’ingénierie, de zéro.
        </h1>
        <p className="mt-5 max-w-[650px] text-base leading-7 text-slate-300 sm:text-lg sm:leading-8">
          Une plateforme de travail pour concevoir, vérifier et documenter des systèmes mécaniques, logiciels et électroniques — avec des outils spécialisés réunis dans le même atelier.
        </p>

        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" onClick={onStartBlankBuilder} className="si-button si-button-primary min-h-12 px-5 sm:px-6">
            <FilePlus2 aria-hidden="true" />
            <span>Nouveau schéma ISO</span>
            <ArrowRight aria-hidden="true" />
          </button>
          <button type="button" onClick={onOpenArduinoStudio} className="si-button si-button-secondary si-button-accent-emerald min-h-12 px-5 sm:px-6">
            <Cpu aria-hidden="true" />
            <span>Arduino Studio · Spark</span>
          </button>
          <button type="button" onClick={() => onNavigate('modeling')} className="si-button si-button-secondary min-h-12 px-5 sm:px-6">
            <Layers aria-hidden="true" />
            <span>Advanced Modeling</span>
          </button>
        </div>

        <nav aria-label="Autres espaces SI-STUDIO" className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-white/10 pt-5">
          <button type="button" onClick={() => onOpenSparkMode ? onOpenSparkMode('forge') : onNavigate('spark')} className="si-button-link">
            <Sparkles aria-hidden="true" /> SI-Spark IA
          </button>
          <button type="button" onClick={() => onNavigate('sysml-home')} className="si-button-link">
            <Boxes aria-hidden="true" /> SysML Studio
          </button>
          <button type="button" onClick={() => onNavigate('system-design')} className="si-button-link">
            <Network aria-hidden="true" /> System Design
          </button>
        </nav>
      </div>
    </div>
  </section>
);
