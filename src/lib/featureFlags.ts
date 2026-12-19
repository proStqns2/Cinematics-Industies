// P1 · Infra feature flags (rollout étrangleur) — COR-112
// Convention : expose les flags à l'heure de build via VITE_FEATURE_<NAME>.
// Par défaut OFF (sûr) sauf si explicitement positionné à 'true'.
// Permet de déployer chaque phase sans big bang (R2 / strangler).

export type FeatureFlagName =
  | 'KINEMATIC_ENGINE' // moteur cinématique réel (mobilité m/h + 12 mécanismes)
  | 'SI_SPARK_LLM' // génération SI-Spark via LLM côté serveur (Zod-validé)
  | 'SYSML_ADVANCED_REAL' // SysML Advanced : vrai moteur 3D depuis le code user
  | 'SI_CAD_REAL' // SI-CAD : modélisation réelle
  | 'SIMLAB_IDE3D_REAL' // SimLab / IDE Pro 3D : vraie source VS Code
  | 'CATHEDRAL_BG' // fond Cathédrale
  | 'MEDIA_DOOM_INTRO' // intro Doom + bouton statut personnel
  | 'PERSONAL_STATUS_BUTTON'
  | 'PROD_OBSERVABILITY'; // perf / sécu / observabilité prod (P6)

const PREFIX = 'VITE_FEATURE_';

function readEnv(): Record<string, string | undefined> {
  const meta = import.meta as unknown as { env?: Record<string, string | undefined> };
  return meta.env ?? {};
}

export function isFeatureEnabled(name: FeatureFlagName): boolean {
  const raw = readEnv()[`${PREFIX}${name}`];
  return raw === 'true';
}

export const ALL_FLAGS: FeatureFlagName[] = [
  'KINEMATIC_ENGINE',
  'SI_SPARK_LLM',
  'SYSML_ADVANCED_REAL',
  'SI_CAD_REAL',
  'SIMLAB_IDE3D_REAL',
  'CATHEDRAL_BG',
  'MEDIA_DOOM_INTRO',
  'PERSONAL_STATUS_BUTTON',
  'PROD_OBSERVABILITY',
];

export function getEnabledFeatures(): FeatureFlagName[] {
  return ALL_FLAGS.filter(isFeatureEnabled);
}
