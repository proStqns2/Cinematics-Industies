import React from 'react';
import { ArrowRight, Box, Code2, Cpu, Layers } from 'lucide-react';
import type { WorkshopId } from '../../types/mecha';
import type { SparkStudioMode } from './CinematicsSparkWorkshop';
import { BentoSpotlightCard } from '../ui/BentoSpotlightCard';

interface HomeEngineeringSpacesProps {
  onNavigate: (workshop: WorkshopId) => void;
  onOpenSparkMode?: (mode: SparkStudioMode) => void;
  onOpenArduinoStudio?: () => void;
}

export const HomeEngineeringSpaces: React.FC<HomeEngineeringSpacesProps> = ({
  onNavigate,
  onOpenSparkMode,
  onOpenArduinoStudio,
}) => (
      <section className="relative border-b border-white/[0.08] bg-[#030508] py-12">
        <div className="mx-auto max-w-[1440px] space-y-10 px-5 sm:px-8 lg:px-12">
          {/* Engineering workspaces; subtle hover response without pointer-driven rendering. */}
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
                CAO 3D · Graphes · API d’ingénierie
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
                onClick={() => (onOpenSparkMode ? onOpenSparkMode('forge') : onNavigate('spark'))}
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
                        <img src="/si-spark-crest.svg" alt="Emblème SI-Spark" className="h-7 w-7 rounded-lg border border-amber-300/50 bg-[#051a12] p-0.5 object-contain" />
                        <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em] text-amber-200">
                          DOOM SANCTUM · IA
                        </span>
                      </div>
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

);
