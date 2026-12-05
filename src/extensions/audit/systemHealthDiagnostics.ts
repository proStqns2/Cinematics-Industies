import type { MechaProject } from '../../types/mecha';

export type CapabilityMaturity = 'operational' | 'with-config' | 'local-only' | 'prototype';

export interface CapabilityRow {
  id: string;
  name: string;
  status: CapabilityMaturity;
  statusLabel: string;
  note: string;
}

/**
 * Inventaire honnête de maturité opérationnelle (Master Prompt V5 §15).
 * Aucun mode simulé ou repli local n'est présenté comme un appel cloud actif.
 */
export const SI_STUDIO_CAPABILITY_MATRIX: CapabilityRow[] = [
  {
    id: 'iso-kinematics',
    name: 'Schéma cinématique ISO 3952 & éditeur interactif',
    status: 'operational',
    statusLabel: 'Opérationnel',
    note: '12 liaisons normalisées, torseurs duaux KaTeX, transport Varignon/Babinet 3D.',
  },
  {
    id: 'solvers-rank',
    name: 'Solveurs numériques (Newton 4R, Bielle-Manivelle, Vis-Écrou, Willis, Rang Gauss-Jordan)',
    status: 'operational',
    statusLabel: 'Opérationnel',
    note: 'Résidu < 1e-9, détection singularités, export CSV/LaTeX, indépendant de l’UI.',
  },
  {
    id: 'sysml-suite',
    name: 'Workspace SysML v1.6 (Home, REQ, BDD, IBD, Matrice, 4 gabarits)',
    status: 'operational',
    statusLabel: 'Opérationnel',
    note: 'Validation Zod v4, sync ISO→SysML, exports JSON / Markdown / Mermaid / PlantUML.',
  },
  {
    id: 'workers-comlink',
    name: '4 Web Workers Comlink (kinematics, media, sysml-audit, simulation)',
    status: 'operational',
    statusLabel: 'Opérationnel',
    note: 'Exécution hors thread principal avec fallback transparent sur le thread principal.',
  },
  {
    id: 'spark-agents-local',
    name: 'SI-SPARK — 12 Agents IA (mode analytique local Zod)',
    status: 'local-only',
    statusLabel: 'Local par défaut',
    note: 'Diagnostic déterministe structuré sur le modèle actif sans clé API requise.',
  },
  {
    id: 'spark-agents-gemini',
    name: 'SI-SPARK — 12 Agents IA (inférence live @google/genai)',
    status: 'with-config',
    statusLabel: 'Avec config API',
    note: 'Requiert GEMINI_API_KEY côté serveur (`npm run server`) ou clé fournie en session.',
  },
  {
    id: 'doom-bg-theme',
    name: 'Fond DOOM confiné à SI-SPARK + Thème & transition 420 ms',
    status: 'operational',
    statusLabel: 'Opérationnel',
    note: 'Toggle ON/OFF persistant, 3 styles, intensité, qualité, compatible reduced-motion.',
  },
  {
    id: 'live-broadcast',
    name: 'Collaboration Live multi-onglets (Yjs + BroadcastChannel)',
    status: 'local-only',
    statusLabel: 'Local multi-onglets',
    note: 'Synchronise plusieurs onglets du même navigateur hors connexion serveur.',
  },
  {
    id: 'live-remote',
    name: 'Collaboration Live distante (Supabase Realtime / SSE Backend)',
    status: 'with-config',
    statusLabel: 'Avec config serveur',
    note: 'Requiert Supabase Realtime configuré ou `npm run server` avec `/api/rooms/:id/stream`.',
  },
  {
    id: 'backend-api-v1',
    name: 'Backend REST + SSE (`/api/*` & `/api/v1/*`, rate limiter, Zod, snapshots)',
    status: 'with-config',
    statusLabel: 'Avec serveur Node',
    note: 'Démarrer `npm run server` (port 8787) ou monter `createNextAppRouterHandlers()`.',
  },
  {
    id: 'pyspark-studio',
    name: 'PySpark Studio TS + package Python `pyspark_engine/`',
    status: 'operational',
    statusLabel: 'Opérationnel',
    note: 'Exécution DataFrame/SQL/MLlib dans le navigateur + codegen Jupyter/Docker.',
  },
  {
    id: 'cloud-auth',
    name: 'Persistance Cloud multi-work (PostgreSQL / Supabase)',
    status: 'with-config',
    statusLabel: 'Avec config Auth',
    note: 'Repli automatique vers localStorage en mode solo non connecté.',
  },
];

export interface RuntimeDiagnosticsSnapshot {
  capturedAt: string;
  projectId: string;
  solidsCount: number;
  jointsCount: number;
  requirementsCount: number;
  workerApiSupported: boolean;
  broadcastChannelSupported: boolean;
  prefersReducedMotion: boolean;
  localStorageKeys: number;
  localStorageKb: number;
  jsHeapUsedMb: number | null;
  hasGeminiKey: boolean;
  liveEnabled: boolean;
  deviceConcurrency: number;
}

export function collectRuntimeDiagnostics(
  project: MechaProject,
  hasGeminiKey: boolean,
  liveEnabled: boolean
): RuntimeDiagnosticsSnapshot {
  let lsKeys = 0;
  let lsBytes = 0;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      lsKeys = window.localStorage.length;
      for (let i = 0; i < lsKeys; i++) {
        const k = window.localStorage.key(i);
        if (!k) continue;
        const v = window.localStorage.getItem(k) || '';
        lsBytes += (k.length + v.length) * 2;
      }
    } catch {
      // ignore security errors
    }
  }

  let jsHeapUsedMb: number | null = null;
  if (typeof performance !== 'undefined') {
    const perfAny = performance as Performance & {
      memory?: { usedJSHeapSize?: number };
    };
    if (perfAny.memory && typeof perfAny.memory.usedJSHeapSize === 'number') {
      jsHeapUsedMb = Number((perfAny.memory.usedJSHeapSize / (1024 * 1024)).toFixed(1));
    }
  }

  const prefersReducedMotion =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;

  return {
    capturedAt: new Date().toISOString(),
    projectId: project.id,
    solidsCount: project.solids.length,
    jointsCount: project.joints.length,
    requirementsCount: project.requirements.length,
    workerApiSupported: typeof Worker !== 'undefined',
    broadcastChannelSupported: typeof BroadcastChannel !== 'undefined',
    prefersReducedMotion,
    localStorageKeys: lsKeys,
    localStorageKb: Number((lsBytes / 1024).toFixed(1)),
    jsHeapUsedMb,
    hasGeminiKey,
    liveEnabled,
    deviceConcurrency:
      typeof navigator !== 'undefined' && navigator.hardwareConcurrency
        ? navigator.hardwareConcurrency
        : 1,
  };
}
