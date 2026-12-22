import { ArrowRight, Box, GitFork, Network } from 'lucide-react';
import type { JointType, WorkshopId } from '../../types/mecha';
import type { SparkStudioMode } from '../../components/workshops/CinematicsSparkWorkshop';

interface HomeHeroV2Props {
  onNavigate: (workshop: WorkshopId) => void;
  onStartBlankBuilder: (preselectJoint?: JointType) => void;
  onOpenSparkMode: (mode: SparkStudioMode) => void;
  onOpenArduinoStudio: () => void;
}

export function HomeHeroV2({ onNavigate, onStartBlankBuilder }: HomeHeroV2Props) {
  return (
    <section
      aria-labelledby="home-hero-title"
      data-feature-flag="home-hero-v2"
      className="relative isolate flex min-h-[100svh] flex-col justify-center overflow-hidden border-b border-white/10 bg-[#07101a] text-slate-100"
    >
      {/* Fond plein écran (image fournie par l'utilisateur) — cover/center, pleinement visible.
          Voile : assombrissement UNIQUEMENT derrière le texte (gauche) + léger vignettage,
          afin que l'image reste nette et intégralement visible à droite. */}
      <img
        src="/home-bg.jpg"
        alt=""
        aria-hidden="true"
        fetchPriority="high"
        decoding="async"
        width={1174}
        height={670}
        className="absolute inset-0 -z-20 h-full w-full object-cover object-center"
        style={{ filter: 'saturate(1.06) contrast(1.04) brightness(1.04)' }}
      />
      {/* Assombrissement directionnel (texte à gauche) */}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[linear-gradient(100deg,rgba(4,9,15,0.82)_0%,rgba(4,9,15,0.55)_38%,rgba(4,9,15,0.12)_72%,rgba(4,9,15,0.28)_100%)]"
      />
      {/* Vignettage doux pour ancrer les bords */}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[radial-gradient(120%_120%_at_50%_0%,transparent_55%,rgba(4,9,15,0.55)_100%)]"
      />
      <div className="relative mx-auto w-full max-w-7xl px-5 py-9 sm:px-8 sm:py-12 lg:px-10 lg:py-14">
        <div className="grid items-center gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-12">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-300/[.06] px-3 py-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-cyan-100">
              <GitFork size={13} aria-hidden="true" /> Conception mécanique · ISO 3952
            </p>
            <h1 id="home-hero-title" className="mt-5 max-w-xl font-display text-3xl font-semibold leading-[1.08] tracking-tight text-white sm:text-4xl lg:text-5xl">
              Du mécanisme paramétrique au schéma cinématique.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
              Choisissez une topologie, ajustez ses dimensions et démarrez un modèle. Explorez six topologies et 20 liaisons normalisées ISO 3952.
            </p>
            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-300" aria-label="Autres ateliers SI-STUDIO">
              <span className="inline-flex items-center gap-1.5"><Network size={14} aria-hidden="true" />SysML</span>
              <span className="inline-flex items-center gap-1.5"><Box size={14} aria-hidden="true" />Architecture &amp; 3D</span>
            </div>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onStartBlankBuilder()}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-transparent bg-[var(--accent-cyan)] px-5 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07101a]"
              >
                Créer un mécanisme <ArrowRight size={16} aria-hidden="true" />
              </button>
              <a
                href="#home-workshops"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-200 underline decoration-white/25 underline-offset-4 hover:text-white hover:decoration-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200"
              >
                Explorer les ateliers <ArrowRight size={15} aria-hidden="true" />
              </a>
            </div>
          </div>

          <figure className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#050a12] shadow-2xl shadow-black/30">
            <img
              src="/images/si-studio-kinematics-preview.webp"
              alt="Aperçu réel de l’atelier cinématique SI-STUDIO : schéma ISO 3952, catalogue de symboles et visualisation du mécanisme."
              width={1200}
              height={650}
              fetchPriority="high"
              decoding="async"
              className="block aspect-[1200/650] w-full object-cover object-center"
            />
            <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-white/10 px-4 py-3 text-xs text-slate-400 sm:px-5">
              <span className="font-medium text-slate-200">Atelier cinématique · schéma ISO 3952</span>
              <span>Interface SI-STUDIO</span>
            </figcaption>
          </figure>
        </div>

      </div>
    </section>
  );
}
