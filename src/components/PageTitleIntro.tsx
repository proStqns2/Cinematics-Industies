import { useEffect, useRef, useState } from 'react';

interface PageTitleIntroProps {
  workshopId: string;
  dismissKey: number;
  onDone: () => void;
}

/**
 * Intro plein écran CENTRÉE par page : affiche le titre de l'atelier + une
 * animation technique (grille + balayage), jouée une seule fois par page/session.
 * Respecte prefers-reduced-motion (version statique courte).
 */
const TITLES: Record<string, { eyebrow: string; title: string; sub: string }> = {
  'si-cad': { eyebrow: 'SI-CAD · MODÉLISATION PARAMÉTRIQUE', title: 'ISI CAD', sub: 'Solides CSG · inspection Three.js · IDE Pro 3D' },
  'sysml-advanced': { eyebrow: 'INGÉNIERIE SYSTÈME', title: 'SysML Advanced', sub: 'Sept vues · matrice de traçabilité · copilot IA' },
  'kinematics': { eyebrow: 'MÉCANIQUE DU SOLIDE', title: 'Cinématique', sub: 'Liaisons · torseurs · solveurs de mobilité m et h' },
  'system-design': { eyebrow: 'ARCHITECTURE SYSTÈME', title: 'System Design', sub: 'Canevas 2D React Flow · inspection 3D WebGL' },
  'modeling': { eyebrow: 'ADVANCED MODELING · PRO', title: 'Advanced Modeling', sub: 'CSG · SimLab · IDE 3D · Arduino' },
  'spark': { eyebrow: 'SYNTHÈSE MULTIMODALE', title: 'SI-Spark Studio', sub: 'Texte + croquis → schémas ISO, SysML, architecture' },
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
    window.setTimeout(() => doneRef.current(), 480);
  };

  useEffect(() => {
    const reduced = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const t = window.setTimeout(finish, reduced ? 1200 : 2600);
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
      className={`fixed inset-0 z-[190] flex items-center justify-center bg-[#02040a] ${leaving ? 'pointer-events-none' : 'cursor-pointer'}`}
      style={{ transition: 'opacity 460ms ease', opacity: leaving ? 0 : 1 }}
    >
      <style>{`
        @keyframes ptiFadeUp { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
        @keyframes ptiScan { 0%,100% { opacity: 0.2; transform: translate(-50%, -50%) scaleX(0.55); } 50% { opacity: 0.95; transform: translate(-50%, -50%) scaleX(1); } }
      `}</style>
      <TechnicalBackdrop />
      <div className="relative z-10 flex flex-col items-center px-6 text-center">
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
        <p className="mt-9 font-mono text-[9px] uppercase tracking-[0.3em] text-white/35">Cliquez ou Échap pour continuer</p>
      </div>
    </div>
  );
}

function TechnicalBackdrop() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,245,212,0.10),transparent_60%)]" />
      <svg className="absolute inset-0 h-full w-full opacity-[0.18]" preserveAspectRatio="xMidYMid slice" viewBox="0 0 100 100">
        <defs>
          <pattern id="pti-grid" width="5" height="5" patternUnits="userSpaceOnUse">
            <path d="M5 0 L0 0 0 5" fill="none" stroke="#00F5D4" strokeWidth="0.2" />
          </pattern>
        </defs>
        <rect width="100" height="100" fill="url(#pti-grid)" />
      </svg>
      <div
        className="absolute left-1/2 top-1/2 h-px w-[62vw] -translate-x-1/2 -translate-y-1/2 bg-gradient-to-r from-transparent via-cyan-300/40 to-transparent"
        style={{ animation: 'ptiScan 2.4s ease-in-out infinite' }}
      />
    </div>
  );
}
