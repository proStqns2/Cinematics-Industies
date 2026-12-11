import type { SparkKeyEntry } from './SparkKeyVault';

export type SparkTaskSpecialty = 'systems' | 'cad' | 'csharp' | 'software' | 'vision';

export interface SparkRouterSelection {
  entry: SparkKeyEntry;
  reason: string;
}

export function selectSparkRoute(entries: SparkKeyEntry[], specialty: SparkTaskSpecialty): SparkRouterSelection | null {
  const active = entries.filter((entry) => entry.active && entry.key.trim());
  if (!active.length) return null;
  const preference: Record<SparkTaskSpecialty, string[]> = {
    systems: ['claude', 'gemini', 'qwen', 'deepseek'],
    cad: ['qwen', 'deepseek', 'claude', 'gemini'],
    csharp: ['qwen', 'deepseek', 'claude', 'gemini'],
    software: ['claude', 'gemini', 'openai', 'groq'],
    vision: ['gemini', 'qwen', 'claude'],
  };
  for (const needle of preference[specialty]) {
    const found = active.find((entry) =>
      `${entry.provider} ${entry.model} ${entry.label}`.toLowerCase().includes(needle),
    );
    if (found) return { entry: found, reason: `Sélection optimisée pour ${specialty}` };
  }
  return { entry: active[0], reason: 'Premier fournisseur actif disponible' };
}

export function shouldFailover(status: number): boolean {
  return status === 401 || status === 402 || status === 429 || status === 408 || status === 503;
}
