/**
 * Couche de guidage (MASTER PLAN · priorité 3) :
 * transforme les boutons Copilot/Message de l'en-tête en agent de guidage qui
 * oriente l'utilisateur vers le bon bouton / panneau / outil selon son objectif
 * (surlignage contextuel + navigation assistée + étapes guidées).
 *
 * Implémentation additive, sans dépendance moteur :
 *  - GuidanceProvider expose guideTo/dismiss + navigate (injecté par App).
 *  - Un overlay plein écran (fixed) repère l'élément ciblé par sélecteur CSS,
 *    le fait défiler dans la vue et l'encadre d'une pastille pulsée + bulle d'aide.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export interface GuidanceTarget {
  id: string;
  label: string;
  hint: string;
  selector: string;
  navigateTo?: string;
}

export const GUIDANCE_GOALS: GuidanceTarget[] = [
  { id: 'iso', label: 'Créer un mécanisme ISO 3952', hint: 'Atelier Cinématique : traceur normalisé, 20 liaisons, solveurs de mobilité m et h.', selector: '[data-guidance="iso"]', navigateTo: 'home' },
  { id: 'spark', label: 'Générer avec SI-Spark IA', hint: 'Du texte / croquis vers schémas ISO 3952, modèles SysML et architectures.', selector: '[data-guidance="spark"]', navigateTo: 'home' },
  { id: 'sysml', label: 'Modéliser en SysML', hint: '7 vues (REQ, BDD, IBD, STM, SEQ, UC, ACT) + matrice de traçabilité.', selector: '[data-guidance="sysml"]', navigateTo: 'home' },
  { id: 'design', label: 'Architecturer (System Design)', hint: 'Canevas React Flow distribué + inspection spatiale 3D WebGL.', selector: '[data-guidance="design"]', navigateTo: 'home' },
  { id: 'cad', label: 'Modéliser en 3D (SI-CAD)', hint: 'Solides CSG, inspection Three.js et flux direct vers l’IDE Pro 3D.', selector: '[data-guidance="cad-arduino"]', navigateTo: 'home' },
  { id: 'copilot', label: 'Ouvrir le Copilote', hint: 'Agent 4 · Audit & Labo IA : santé, QC, 2e avis, chat.', selector: '[data-guidance="copilot"]' },
];

interface GuidanceContextValue {
  active: GuidanceTarget | null;
  guideTo: (id: string) => void;
  dismiss: () => void;
  navigate?: (ws: string) => void;
}

const GuidanceContext = createContext<GuidanceContextValue | null>(null);

export function GuidanceProvider({
  children,
  onNavigate,
}: {
  children: ReactNode;
  onNavigate?: (ws: string) => void;
}) {
  const [active, setActive] = useState<GuidanceTarget | null>(null);
  const guideTo = useCallback((id: string) => {
    setActive(GUIDANCE_GOALS.find((g) => g.id === id) ?? null);
  }, []);
  const dismiss = useCallback(() => setActive(null), []);
  return (
    <GuidanceContext.Provider value={{ active, guideTo, dismiss, navigate: onNavigate }}>
      {children}
      <GuidanceOverlay />
    </GuidanceContext.Provider>
  );
}

export function useGuidance(): GuidanceContextValue {
  const ctx = useContext(GuidanceContext);
  if (!ctx) throw new Error('useGuidance must be used within a GuidanceProvider');
  return ctx;
}

function GuidanceOverlay() {
  const { active, dismiss } = useGuidance();
  const [rect, setRect] = useState<DOMRect | null>(null);
  const cleanupRef = useRef<() => void>(() => {});

  useEffect(() => {
    cleanupRef.current();
    cleanupRef.current = () => {};
    if (!active) {
      setRect(null);
      return;
    }
    let cancelled = false;
    let tries = 0;
    const locate = () => {
      if (cancelled) return;
      const el = document.querySelector<HTMLElement>(active.selector);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const update = () => {
          if (!cancelled) setRect(el.getBoundingClientRect());
        };
        update();
        const onScrollResize = () => update();
        window.addEventListener('scroll', onScrollResize, true);
        window.addEventListener('resize', onScrollResize);
        cleanupRef.current = () => {
          window.removeEventListener('scroll', onScrollResize, true);
          window.removeEventListener('resize', onScrollResize);
        };
        return;
      }
      if (tries++ < 60) window.setTimeout(locate, 50);
    };
    locate();
    return () => {
      cancelled = true;
      cleanupRef.current();
      cleanupRef.current = () => {};
    };
  }, [active]);

  if (!active || !rect) return null;
  const pad = 8;
  const tipLeft = Math.max(12, Math.min(rect.left, window.innerWidth - 296));
  const tipTop = Math.min(rect.bottom + 12, window.innerHeight - 96);
  return (
    <div className="fixed inset-0 z-[200]">
      <div className="absolute inset-0 bg-black/35" onClick={dismiss} aria-hidden="true" />
      <div
        className="pointer-events-none absolute rounded-xl ring-2 ring-[#00F5D4] shadow-[0_0_0_4px_rgba(0,245,212,0.28)] animate-pulse"
        style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }}
      />
      <div
        className="absolute max-w-[280px] rounded-lg border border-[#00F5D4]/50 bg-[#06121a] p-3 text-xs text-slate-100 shadow-2xl"
        style={{ top: tipTop, left: tipLeft }}
      >
        <div className="font-display font-semibold text-[#00F5D4]">{active.label}</div>
        <p className="mt-1 leading-snug text-slate-300">{active.hint}</p>
        <button
          type="button"
          onClick={dismiss}
          className="mt-2 rounded-md bg-[#00F5D4] px-2.5 py-1 text-[11px] font-semibold text-[#04121a]"
        >
          Compris
        </button>
      </div>
    </div>
  );
}

export default GuidanceProvider;
