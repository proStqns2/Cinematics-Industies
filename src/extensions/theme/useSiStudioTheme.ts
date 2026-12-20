import { useCallback, useEffect, useRef, useState } from 'react';
import type { WorkshopId } from '../../types/mecha';

export type SiThemeMode = 'si-studio' | 'si-spark';

export interface PageTransitionMeta {
  code: string;
  eyebrow: string;
  titleLead: string;
  titleAccent: string;
  subtitle: string;
  accentHex: string;
  secondaryHex: string;
  isSpark: boolean;
  workshopId?: WorkshopId;
}

export interface ThemeTransitionState {
  active: boolean;
  target: SiThemeMode;
  phase: 'in' | 'hold' | 'out';
  id: number;
  durationMs: number;
  meta: PageTransitionMeta;
}

const STORAGE_THEME_KEY = 'si_studio_theme_v1';
const STORAGE_PIN_KEY = 'si_studio_theme_pin_spark_v1';

/** Normal editorial transitions remain active across every main workspace. */
export const STANDARD_PAGE_TRANSITION_DURATION_MS = 2000;
/** PRO workbenches use a tighter, more technical entry. */
export const PAGE_TRANSITION_DURATION_MS = 1120;

export const WORKSHOP_TRANSITION_META: Record<WorkshopId, PageTransitionMeta> = {
  home: {
    code: '00 // ACCUEIL',
    eyebrow: 'SI-STUDIO · DÉVELOPPEMENT DE RYAD YAZIDI',
    titleLead: 'SI-',
    titleAccent: 'STUDIO',
    subtitle: 'Ingénierie Mécanique ISO 3952 · SysML Studio · System Design 2D/3D · SI-Spark IA',
    accentHex: '#00F5D4',
    secondaryHex: '#F59E0B',
    isSpark: false,
    workshopId: 'home',
  },
  spark: {
    code: '01 // FORGE IA',
    eyebrow: 'SANCTUM IA · LATVERIA ENGINE · 12 AGENTS & 14 PROVIDERS',
    titleLead: 'SI-',
    titleAccent: 'SPARK',
    subtitle: 'Prompt ou image → Schémas ISO 3952, Suite SysML, Architecture System Design 2D/3D',
    accentHex: '#20B879',
    secondaryHex: '#C9AD72',
    isSpark: true,
    workshopId: 'spark',
  },
  modeling: {
    code: '02 // PRO SUITE',
    eyebrow: 'ADVANCED MODELING · NOYAU BVH-CSG · SOLIDWORKS / FUSION WORKFLOW',
    titleLead: 'ADVANCED ',
    titleAccent: 'MODELING',
    subtitle: 'SI-CAD Paramétrique 3D (Esquisse, CSG, STEP) · IDE Pro 3D (C# / Three.js / GLSL)',
    accentHex: '#00F0FF',
    secondaryHex: '#7000FF',
    isSpark: false,
    workshopId: 'modeling',
  },
  kinematics: {
    code: '02 // DRAFTING ISO 3952',
    eyebrow: 'ATELIER DE CONCEPTION CINÉMATIQUE · STYLE SCHEMA-CINEMATIQUE',
    titleLead: 'CINÉMATIQUE ',
    titleAccent: 'ISO 3952',
    subtitle: 'Créez votre schéma 2D/3D librement · 20 liaisons · Palette Ctrl+K · Solveur temps réel',
    accentHex: '#00F5D4',
    secondaryHex: '#38BDF8',
    isSpark: false,
    workshopId: 'kinematics',
  },
  joints: {
    code: '03 // TORSEURS & MOBILITÉ',
    eyebrow: 'BIBLIOTHÈQUE NORMALISÉE · DEGRÉS DE LIBERTÉ & HYPERSTATICITÉ',
    titleLead: '20 LIAISONS ',
    titleAccent: '& TORSEURS',
    subtitle: 'Édition des repères, mobilités Grubler/Kutzbach et torseurs cinématiques / statiques',
    accentHex: '#22D3EE',
    secondaryHex: '#A88A50',
    isSpark: false,
    workshopId: 'joints',
  },
  ingestion: {
    code: '04 // INGESTION MÉDIA',
    eyebrow: 'VISION MULTIMODALE · CROQUIS · PHOTOS · VIDÉO · CAO',
    titleLead: 'INGESTION ',
    titleAccent: 'MÉDIA',
    subtitle: 'Importez une photo, un schéma ou un cahier des charges pour extraire votre système',
    accentHex: '#F59E0B',
    secondaryHex: '#00F5D4',
    isSpark: false,
    workshopId: 'ingestion',
  },
  'sysml-home': {
    code: '05 // SYSML STUDIO',
    eyebrow: 'INTELLIGENT SYSTEMS ENGINEERING · COPILOT POWERED BY GEMINI',
    titleLead: 'SYSML ',
    titleAccent: 'STUDIO',
    subtitle: 'Architecture Wireframe & Béton · 7 diagrammes normalisés · 8 étapes guidées',
    accentHex: '#20B879',
    secondaryHex: '#38BDF8',
    isSpark: false,
    workshopId: 'sysml-home',
  },
  'sysml-req': {
    code: '05A // SYSML [REQ]',
    eyebrow: 'SYSML STUDIO · EXIGENCES & TRAÇABILITÉ',
    titleLead: 'EXIGENCES ',
    titleAccent: '[REQ]',
    subtitle: 'Définissez les exigences fonctionnelles, contraintes et liens verify / refine',
    accentHex: '#F59E0B',
    secondaryHex: '#20B879',
    isSpark: false,
    workshopId: 'sysml-req',
  },
  'sysml-bdd': {
    code: '05B // SYSML [BDD]',
    eyebrow: 'SYSML STUDIO · DÉFINITION DE BLOCS',
    titleLead: 'BLOCS ',
    titleAccent: '[BDD]',
    subtitle: 'Structurez la hiérarchie, les propriétés, opérations et compositions système',
    accentHex: '#38BDF8',
    secondaryHex: '#20B879',
    isSpark: false,
    workshopId: 'sysml-bdd',
  },
  'sysml-ibd': {
    code: '05C // SYSML [IBD]',
    eyebrow: 'SYSML STUDIO · FLUX & CONNECTEURS INTERNES',
    titleLead: 'BLOC INTERNE ',
    titleAccent: '[IBD]',
    subtitle: 'Reliez les ports de flux matière, énergie et information entre composants',
    accentHex: '#20B879',
    secondaryHex: '#00F5D4',
    isSpark: false,
    workshopId: 'sysml-ibd',
  },
  'sysml-stm': {
    code: '05D // SYSML [STM]',
    eyebrow: 'SYSML STUDIO · COMPORTEMENT DYNAMIQUE',
    titleLead: 'ÉTATS ',
    titleAccent: '[STM]',
    subtitle: 'Modélisez les états, transitions, gardes et événements du système',
    accentHex: '#A78BFA',
    secondaryHex: '#20B879',
    isSpark: false,
    workshopId: 'sysml-stm',
  },
  'sysml-seq': {
    code: '05E // SYSML [SEQ]',
    eyebrow: 'SYSML STUDIO · INTERACTIONS TEMPORELLES',
    titleLead: 'SÉQUENCE ',
    titleAccent: '[SEQ]',
    subtitle: 'Ordonnancez les messages synchrones et asynchrones entre lignes de vie',
    accentHex: '#38BDF8',
    secondaryHex: '#A78BFA',
    isSpark: false,
    workshopId: 'sysml-seq',
  },
  'sysml-uc': {
    code: '05F // SYSML [UC]',
    eyebrow: 'SYSML STUDIO · BESOINS & ACTEURS',
    titleLead: 'CAS D’USAGE ',
    titleAccent: '[UC]',
    subtitle: 'Cartographiez les acteurs externes, missions système, include et extend',
    accentHex: '#34D399',
    secondaryHex: '#38BDF8',
    isSpark: false,
    workshopId: 'sysml-uc',
  },
  'sysml-act': {
    code: '05G // SYSML [ACT]',
    eyebrow: 'SYSML STUDIO · FLUX D’ACTIVITÉS',
    titleLead: 'ACTIVITÉ ',
    titleAccent: '[ACT]',
    subtitle: 'Décrivez les actions, décisions, forks et couloirs opérationnels',
    accentHex: '#FB923C',
    secondaryHex: '#20B879',
    isSpark: false,
    workshopId: 'sysml-act',
  },
  'sysml-advanced': {
    code: '09 // SYSML ADVANCED',
    eyebrow: 'INDEPENDENT MBSE WORKBENCH · SYSML V1.6 / UML 2.X',
    titleLead: 'SYSML ',
    titleAccent: 'ADVANCED',
    subtitle: 'Canonical semantic model, traceability and analytical engineering tools',
    accentHex: '#27D3C2',
    secondaryHex: '#38BDF8',
    isSpark: false,
    workshopId: 'sysml-advanced',
  },
  'si-cad': {
    code: '10 // SI CAD',
    eyebrow: 'BROWSER-NATIVE WEBGL · PARAMETRIC MESH WORKBENCH',
    titleLead: 'SI ',
    titleAccent: 'CAD',
    subtitle: 'Deterministic geometry operations, worker evaluation and engineering inspection',
    accentHex: '#53B7E8',
    secondaryHex: '#E99843',
    isSpark: false,
    workshopId: 'si-cad',
  },
  'system-design': {
    code: '06 // SYSTEM DESIGN',
    eyebrow: 'REACT FLOW 2D · THREE.JS 3D · 10 BASES DE DONNÉES · ERASER DSL',
    titleLead: 'SYSTEM ',
    titleAccent: 'DESIGN',
    subtitle: 'Concevez votre topologie cloud, microservices, bases SQL/NoSQL et graphes LangGraph',
    accentHex: '#38BDF8',
    secondaryHex: '#00F5D4',
    isSpark: false,
    workshopId: 'system-design',
  },
  workspace: {
    code: '07 // MULTI-WORK CLOUD',
    eyebrow: 'SUPABASE POSTGRESQL · SYNC LIVE YJS CRDT',
    titleLead: 'MULTI-WORK ',
    titleAccent: 'CLOUD',
    subtitle: 'Collaboration temps réel, workspaces partagés et historique de vos projets',
    accentHex: '#00F5D4',
    secondaryHex: '#20B879',
    isSpark: false,
    workshopId: 'workspace',
  },
  export: {
    code: '08 // DOSSIER & EXPORTS',
    eyebrow: 'RAPPORT INGÉNIEUR · SVG · JSON · XMI · PYTHON · MARKDOWN',
    titleLead: 'DOSSIER ',
    titleAccent: '& EXPORTS',
    subtitle: 'Générez la note de calcul complète, l’audit QC et les livrables normalisés',
    accentHex: '#C9AD72',
    secondaryHex: '#00F5D4',
    isSpark: false,
    workshopId: 'export',
  },
  settings: {
    code: '09 // PARAMÈTRES SITE',
    eyebrow: 'SI-STUDIO · PRÉFÉRENCES & CONFIGURATION',
    titleLead: 'SITE ',
    titleAccent: 'SETTINGS',
    subtitle: 'Apparence, configuration IA, compte cloud et outils transversaux',
    accentHex: '#38BDF8',
    secondaryHex: '#A78BFA',
    isSpark: false,
    workshopId: 'settings',
  },
  freecad: {
    code: '11 // FREECAD TECH',
    eyebrow: 'SI-CAD · MOTEUR GÉOMÉTRIQUE INSPIRÉ DE FREECAD (Part::Box, Cylindre, Sphère, Cône, Tore, Prisme, Coin)',
    titleLead: 'FREECAD ',
    titleAccent: 'TECH',
    subtitle: 'Primitives paramétriques canoniques FreeCAD rendues en WebGL Three.js',
    accentHex: '#53B7E8',
    secondaryHex: '#E99843',
    isSpark: false,
    workshopId: 'freecad',
  },
};

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function readStoredPin(): boolean {
  try {
    return localStorage.getItem(STORAGE_PIN_KEY) === 'true';
  } catch {
    return false;
  }
}

export function useSiStudioTheme() {
  const [pinSparkTheme, setPinSparkThemeState] = useState<boolean>(readStoredPin);
  const [theme, setThemeState] = useState<SiThemeMode>(() => {
    try {
      if (readStoredPin()) return 'si-spark';
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      return saved === 'si-spark' ? 'si-spark' : 'si-studio';
    } catch {
      return 'si-studio';
    }
  });

  const [transition, setTransition] = useState<ThemeTransitionState>({
    active: false,
    target: 'si-studio',
    phase: 'out',
    id: 0,
    durationMs: PAGE_TRANSITION_DURATION_MS,
    meta: WORKSHOP_TRANSITION_META.home,
  });

  const timersRef = useRef<number[]>([]);
  const transitionIdRef = useRef(0);
  const initialEntryTransitionRef = useRef(false);

  const clearTimers = useCallback(() => {
    for (const t of timersRef.current) window.clearTimeout(t);
    timersRef.current = [];
  }, []);

  const dismissTransition = useCallback(() => {
    clearTimers();
    setTransition((prev) => (prev.active ? { ...prev, active: false, phase: 'out' } : prev));
  }, [clearTimers]);

  // Reflect active theme onto <html> so all CSS tokens respond cleanly
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // ignore storage quota errors
    }
  }, [theme]);

  // Allow instant skip with Escape key
  useEffect(() => {
    if (!transition.active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissTransition();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [transition.active, dismissTransition]);

  useEffect(() => clearTimers, [clearTimers]);

  const setPinSparkTheme = useCallback((pinned: boolean) => {
    setPinSparkThemeState(pinned);
    try {
      localStorage.setItem(STORAGE_PIN_KEY, pinned ? 'true' : 'false');
    } catch {
      // ignore
    }
  }, []);

  const runOverlay = useCallback(
    (nextTheme: SiThemeMode, meta: PageTransitionMeta, durationMs = PAGE_TRANSITION_DURATION_MS) => {
      clearTimers();
      setThemeState(nextTheme);

      if (prefersReducedMotion()) {
        setTransition((prev) => ({
          ...prev,
          active: false,
          target: nextTheme,
          meta,
          phase: 'out',
        }));
        return;
      }

      const id = ++transitionIdRef.current;
      const isPremiumEntry = meta.workshopId === 'si-cad' || meta.workshopId === 'sysml-advanced';
      const revealMs = Math.round(durationMs * 0.16);
      const closeMs = Math.round(durationMs * (isPremiumEntry ? 0.78 : 0.72));

      setTransition({ active: true, target: nextTheme, phase: 'in', id, durationMs, meta });

      const revealTimer = window.setTimeout(() => {
        setTransition((prev) => (prev.id === id ? { ...prev, phase: 'hold' } : prev));
      }, revealMs);
      const closeTimer = window.setTimeout(() => {
        setTransition((prev) => (prev.id === id ? { ...prev, phase: 'out' } : prev));
      }, closeMs);
      const endTimer = window.setTimeout(() => {
        setTransition((prev) => (prev.id === id ? { ...prev, active: false } : prev));
      }, durationMs);

      timersRef.current = [revealTimer, closeTimer, endTimer];
    },
    [clearTimers]
  );

  useEffect(() => {
    if (initialEntryTransitionRef.current || typeof window === 'undefined') return;
    const path = window.location.pathname.replace(/\/$/, '');
    const initialWorkshop: WorkshopId | null = path === '/si-cad'
      ? 'si-cad'
      : path === '/sysml-advanced'
        ? 'sysml-advanced'
        : path === '/settings'
          ? 'settings'
          : null;
    if (!initialWorkshop) {
      initialEntryTransitionRef.current = true;
      return;
    }
    // Defer one tick so React StrictMode's development-only effect replay can cleanly cancel its first setup.
    const timer = window.setTimeout(() => {
      if (initialEntryTransitionRef.current) return;
      initialEntryTransitionRef.current = true;
      const duration = initialWorkshop === 'si-cad' || initialWorkshop === 'sysml-advanced'
        ? PAGE_TRANSITION_DURATION_MS
        : STANDARD_PAGE_TRANSITION_DURATION_MS;
      runOverlay(theme, WORKSHOP_TRANSITION_META[initialWorkshop], duration);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [runOverlay, theme]);

  const dismissActiveOverlay = useCallback(() => {
    clearTimers();
    setTransition((prev) => (prev.active ? { ...prev, active: false, phase: 'out' } : prev));
  }, [clearTimers]);

  const triggerTransition = useCallback((next: SiThemeMode) => {
    // Theme changes are immediate; editorial entry choreography is reserved for the two PRO workbenches.
    dismissActiveOverlay();
    setThemeState(next);
  }, [dismissActiveOverlay]);

  /** Every main workspace keeps its entry transition; only the two PRO workbenches get the compact technical cut. */
  const triggerPageTransition = useCallback(
    (nextWorkshop: WorkshopId, prevWorkshop?: WorkshopId) => {
      const nextTheme: SiThemeMode =
        nextWorkshop === 'spark' ? 'si-spark' : pinSparkTheme ? 'si-spark' : 'si-studio';
      if (prevWorkshop === nextWorkshop) {
        setThemeState(nextTheme);
        return;
      }
      const isPremiumEntry = nextWorkshop === 'si-cad' || nextWorkshop === 'sysml-advanced';
      const duration = isPremiumEntry ? PAGE_TRANSITION_DURATION_MS : STANDARD_PAGE_TRANSITION_DURATION_MS;
      runOverlay(nextTheme, WORKSHOP_TRANSITION_META[nextWorkshop], duration);
    },
    [pinSparkTheme, runOverlay]
  );

  const activateSparkTheme = useCallback(
    (_forceReplay = false) => {
      dismissActiveOverlay();
      setThemeState('si-spark');
    },
    [dismissActiveOverlay]
  );

  const restoreStudioTheme = useCallback(
    (force = false, _targetWorkshop?: WorkshopId) => {
      if (!force && pinSparkTheme) return;
      dismissActiveOverlay();
      setThemeState('si-studio');
    },
    [dismissActiveOverlay, pinSparkTheme]
  );

  const toggleTheme = useCallback(() => {
    if (theme === 'si-spark') {
      setPinSparkTheme(false);
      triggerTransition('si-studio');
    } else {
      triggerTransition('si-spark');
    }
  }, [theme, setPinSparkTheme, triggerTransition]);

  return {
    theme,
    isSparkTheme: theme === 'si-spark',
    pinSparkTheme,
    setPinSparkTheme,
    transition,
    activateSparkTheme,
    restoreStudioTheme,
    triggerPageTransition,
    dismissTransition,
    toggleTheme,
    setThemeSilent: setThemeState,
  };
}
