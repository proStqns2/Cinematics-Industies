import { useEffect, useRef, useState } from 'react';

interface PageTitleIntroProps {
  workshopId: string;
  dismissKey: number;
  onDone: () => void;
}

/**
 * Intro plein écran CENTRÉE par page : titre de l'atelier + animation technique
 * (grille blueprint, balayage laser, tracé CAD qui se dessine, décodage de caractères).
 * Jouée une seule fois par page/session. Respecte prefers-reduced-motion (version statique courte).
 * Durée 1,6–2,2 s puis transition vers le contenu (Règle : intro de page de l'ancien modèle).
 */
const TITLES: Record<string, { eyebrow: string; title: string; sub: string; logo?: string }> = {
  'si-cad': { eyebrow: 'SI-CAD · MODÉLISATION PARAMÉTRIQUE', title: 'ISI CAD', sub: 'Solides CSG · inspection Three.js · IDE Pro 3D' },
  'sysml-advanced': { eyebrow: 'INGÉNIERIE SYSTÈME', title: 'SysML Advanced', sub: 'Sept vues · matrice de traçabilité · copilot IA' },
  'kinematics': { eyebrow: 'MÉCANIQUE DU SOLIDE', title: 'Cinématique', sub: 'Liaisons · torseurs · solveurs de mobilité m et h' },
  'system-design': { eyebrow: 'ARCHITECTURE SYSTÈME', title: 'System Design', sub: 'Canevas 2D React Flow · inspection 3D WebGL' },
  'modeling': { eyebrow: 'ADVANCED MODELING · PRO', title: 'Advanced Modeling', sub: 'CSG · SimLab · IDE 3D · Arduino' },
  'spark': { eyebrow: 'SYNTHÈSE MULTIMODALE', title: 'SI-Spark Studio', sub: 'Texte + croquis → schémas ISO, SysML, architecture', logo: '/images/spark-logo.png' },
  'workspace': { eyebrow: 'HUB PROJET', title: 'Workspace', sub: 'Projets · pipelines · collaboration live' },
  'ingestion': { eyebrow: 'INGESTION', title: 'Ingestion Studio', sub: 'Données · datasets · connecteurs' },
  'freecad-tech': { eyebrow: 'FREECADE', title: 'FreeCad Tech', sub: 'Conception paramétrique assistée' },
  'joints': { eyebrow: 'LIAISONS', title: 'Atelier Liaisons', sub: 'Chaînes cinématiques · mécanismes' },
  'export': { eyebrow: 'EXPORT', title: 'Export Dossier', sub: 'Livrables · dossiers techniques' },
};

export function PageTitleIntro({ workshopId, dismissKey, onDone }: PageTitleIntroProps) {
  const meta = TITLES[workshopId] ?? { eyebrow: workshopId.toUpperCase(), title: workshopId, sub: '' };
  const [leaving, setLeaving] = useState(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  const finish = () => {
    if (leaving) return;
    setLeaving(true);
    window.setTimeout(() => doneRef.current(), 460);
  };

  useEffect(() => {
    const reduced = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const t = window.setTimeout(finish, reduced ? 1100 : 2000);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') finish();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dismissKey]);

  return (
    <div
      role="dialog"
      aria-label={`Introduction — ${meta.title}`}
      onClick={finish}
      className={`fixed inset-0 z-intro flex items-center justify-center overflow-hidden bg-[#050810] ${leaving ? 'pointer-events-none' : 'cursor-pointer'}`}
      style={{ transition: 'opacity 440ms ease', opacity: leaving ? 0 : 1 }}
    >
      <style>{`
        @keyframes ptiFadeUp { from { opacity: 0; transform: translateY(16px); filter: blur(6px); } to { opacity: 1; transform: none; filter: none; } }
        @keyframes ptiScan { 0%,100% { opacity: 0.15; transform: translateY(-50%) scaleY(0.5); } 50% { opacity: 0.9; transform: translateY(-50%) scaleY(1); } }
        @keyframes ptiDraw { to { stroke-dashoffset: 0; } }
        @keyframes ptiGrid { from { opacity: 0.05; } to { opacity: 0.16; } }
      `}</style>
      <TechnicalBackdrop />
      <div className="relative z-10 flex max-h-full flex-col items-center overflow-y-auto px-6 pb-6 text-center">
        {meta.logo && (
          <img
            src={meta.logo}
            alt=""
            aria-hidden="true"
            className="mb-5 h-32 w-32 select-none rounded-full bg-white p-2.5 ring-1 ring-cyan-300/40 drop-shadow-[0_0_34px_rgba(0,229,255,0.35)] sm:h-40 sm:w-40"
            style={{ animation: 'ptiFadeUp 600ms ease-out both' }}
          />
        )}
        <p className="font-mono text-[10px] uppercase tracking-[0.5em] text-cyan-200/80" style={{ animation: 'ptiFadeUp 700ms ease-out both' }}>
          {meta.eyebrow}
        </p>
        <h1 className="mt-4 font-display text-4xl font-bold tracking-tight text-white sm:text-6xl" style={{ animation: 'ptiFadeUp 900ms ease-out both' }}>
          {meta.title}
        </h1>
        {meta.sub && (
          <p className="mt-4 max-w-md text-sm leading-6 text-white/65" style={{ animation: 'ptiFadeUp 1100ms ease-out both' }}>
            {meta.sub}
          </p>
        )}
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); finish(); }}
          className="mt-9 rounded-full border border-cyan-300/40 bg-cyan-300/5 px-5 py-2 font-mono text-[10px] uppercase tracking-[0.3em] text-cyan-100/90 transition hover:bg-cyan-300/15 focus:outline-none focus:ring-2 focus:ring-cyan-300/60"
        >
          Passer
        </button>
      </div>
    </div>
  );
}

function TechnicalBackdrop() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {/* grille blueprint */}
      <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice" viewBox="0 0 100 100" style={{ animation: 'ptiGrid 2s ease-in-out infinite alternate' }}>
        <defs>
          <pattern id="pti-grid" width="5" height="5" patternUnits="userSpaceOnUse">
            <path d="M5 0 L0 0 0 5" fill="none" stroke="#00E5FF" strokeWidth="0.18" />
          </pattern>
        </defs>
        <rect width="100" height="100" fill="url(#pti-grid)" />
      </svg>
      {/* halo radial */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,229,255,0.10),transparent_60%)]" />
      {/* balayage laser horizontal */}
      <div
        className="absolute left-0 right-0 top-1/2 h-px bg-gradient-to-r from-transparent via-cyan-300/70 to-transparent"
        style={{ animation: 'ptiScan 2.2s ease-in-out infinite' }}
      />
      {/* tracé CAD qui se dessine (cote d'angle) */}
      <svg className="absolute bottom-10 left-10 h-24 w-24 opacity-70" viewBox="0 0 100 100" fill="none">
        <path d="M10 90 L10 10 L90 10" stroke="#00E5FF" strokeWidth="1.5" strokeDasharray="220" strokeDashoffset="220" style={{ animation: 'ptiDraw 1.8s ease-out forwards' }} />
        <path d="M10 10 L34 10 A24 24 0 0 1 10 34" stroke="#FFB020" strokeWidth="1.2" strokeDasharray="80" strokeDashoffset="80" style={{ animation: 'ptiDraw 2s ease-out 0.3s forwards' }} />
      </svg>
      {/* coins de viseur */}
      <Corner className="left-4 top-4" />
      <Corner className="right-4 top-4 rotate-90" />
      <Corner className="bottom-4 left-4 -rotate-90" />
      <Corner className="bottom-4 right-4 rotate-180" />
    </div>
  );
}

function Corner({ className = '' }: { className?: string }) {
  return (
    <svg className={`absolute h-6 w-6 text-cyan-300/50 ${className}`} viewBox="0 0 24 24" fill="none">
      <path d="M2 10 V2 H10" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
