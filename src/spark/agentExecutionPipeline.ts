import { z } from 'zod';
import type { GeminiConfig, MechaProject } from '../types/mecha';
import {
  AgentStructuredOutputSchema,
  SiSparkAgentIdSchema,
  type AgentStructuredOutput,
  type SiSparkAgentId,
} from '../extensions/schemas/siStudioSchemas';
import {
  executeSiSparkAgent,
  getAgentById,
  loadSavedAgentPrompt,
  saveAgentPrompt,
} from './siSparkAgents';

/* ============================================================================
 * SI-SPARK — 8-STAGE STRUCTURED EXECUTION PIPELINE (Master Prompt V5 §6.6–6.7)
 *
 * USER INPUT
 *   → 1. TASK CLASSIFICATION
 *   → 2. AGENT SELECTION
 *   → 3. INPUT VALIDATION (Zod)
 *   → 4. CACHE LOOKUP (optional LRU)
 *   → 5. AI EXECUTION (timeout + AbortController + retry backoff)
 *   → 6. OUTPUT VALIDATION (Zod strict)
 *   → 7. RESULT PRESENTATION
 *   → 8. EXECUTION LOGGING
 * ========================================================================== */

export type PipelineStage =
  | 'classify'
  | 'select'
  | 'validate_input'
  | 'cache'
  | 'execute'
  | 'validate_output'
  | 'present'
  | 'log';

export interface PipelineStageEvent {
  stage: PipelineStage;
  status: 'running' | 'done' | 'skipped' | 'error';
  message: string;
  elapsedMs: number;
}

export const PipelineInputSchema = z.object({
  userInput: z.string().trim().min(2, 'Requête trop courte (minimum 2 caractères).').max(4000),
  forcedAgentId: SiSparkAgentIdSchema.optional(),
  preferLiveGemini: z.boolean().default(false),
  timeoutMs: z.number().int().min(1000).max(60_000).default(20_000),
  maxRetries: z.number().int().min(0).max(3).default(1),
  useCache: z.boolean().default(true),
});

export type PipelineInput = z.input<typeof PipelineInputSchema>;

export interface TaskClassificationResult {
  recommendedAgentId: SiSparkAgentId;
  confidence: number;
  matchedKeywords: string[];
  rationale: string;
}

const CLASSIFICATION_RULES: Array<{
  agentId: SiSparkAgentId;
  keywords: string[];
  rationale: string;
}> = [
  {
    agentId: 'collisions',
    keywords: ['collision', 'interférence', 'interference', 'jeu', 'chevauchement', 'entraxe', 'enveloppe'],
    rationale: 'Requête liée aux jeux fonctionnels et interférences géométriques.',
  },
  {
    agentId: 'singularites',
    keywords: ['singularit', 'point mort', 'butée', 'butee', 'blocage', 'grashof', 'transmission', 'jacob'],
    rationale: 'Requête liée aux singularités, points morts ou angle de transmission.',
  },
  {
    agentId: 'liaisons',
    keywords: ['hyperstat', 'isostat', 'mobilit', 'cyclomat', 'torseur', 'liaison', 'ddl', 'gauss', 'rang'],
    rationale: 'Requête d’analyse topologique, de liaisons ou d’hyperstatisme.',
  },
  {
    agentId: 'auditeur',
    keywords: ['exigence', 'req', 'cahier des charges', 'traçabilit', 'tracabilit', 'vérifi', 'satisfy', 'derive'],
    rationale: 'Requête d’audit des exigences SysML (REQ).',
  },
  {
    agentId: 'architecte',
    keywords: ['bdd', 'ibd', 'sysml', 'bloc', 'port', 'flux', 'mei', 'matière', 'information', 'énergie'],
    rationale: 'Requête d’architecture système SysML (BDD / IBD).',
  },
  {
    agentId: 'tipe',
    keywords: ['tipe', 'rapport', 'jury', 'soutenance', 'synthèse', 'synthese', 'dossier', 'oral'],
    rationale: 'Requête de génération de dossier technique / TIPE.',
  },
  {
    agentId: 'optimiseur',
    keywords: ['optimis', 'variante', 'allég', 'alleg', 'sobre', 'coût', 'cout', 'réduire h', 'reduire h'],
    rationale: 'Requête d’optimisation d’architecture et compromis coût/isostatisme.',
  },
  {
    agentId: 'tuteur',
    keywords: ['explique', 'comment', 'cours', 'étape', 'etape', 'quiz', 'exercice', 'cpge', 'pfs', 'apprendre'],
    rationale: 'Requête pédagogique / résolution guidée en Sciences de l’Ingénieur.',
  },
  {
    agentId: 'simulateur',
    keywords: ['simul', 'vitesse', 'accélér', 'acceler', 'trajectoire', 'courbe', 'newton', 'bielle', 'willis'],
    rationale: 'Requête de simulation cinématique ou dynamique numérique.',
  },
  {
    agentId: 'visionnaire',
    keywords: ['pdf', 'image', 'photo', 'vidéo', 'video', 'scan', 'média', 'media', 'plan'],
    rationale: 'Requête d’analyse multimédia / ingestion documentaire.',
  },
  {
    agentId: 'cinematique',
    keywords: ['iso 3952', 'schéma', 'schema', 'solide', 'classe d’équivalence', 'symbole', 'axe'],
    rationale: 'Requête de schématisation cinématique normalisée ISO 3952.',
  },
];

/**
 * Classifie une requête d'ingénierie en langage naturel vers le meilleur
 * des 12 agents SI-SPARK sans appel réseau.
 */
export function classifyEngineeringTask(userInput: string): TaskClassificationResult {
  const lower = userInput.toLowerCase();
  let best: { agentId: SiSparkAgentId; hits: string[]; rationale: string } = {
    agentId: 'orchestre',
    hits: [],
    rationale: 'Requête transversale déléguée au Chef d’Orchestre Gemini Manager.',
  };

  for (const rule of CLASSIFICATION_RULES) {
    const hits = rule.keywords.filter((kw) => lower.includes(kw));
    if (hits.length > best.hits.length) {
      best = { agentId: rule.agentId, hits, rationale: rule.rationale };
    }
  }

  const confidence =
    best.hits.length === 0 ? 0.62 : Math.min(0.96, 0.72 + best.hits.length * 0.08);
  return {
    recommendedAgentId: best.agentId,
    confidence: Number(confidence.toFixed(2)),
    matchedKeywords: best.hits,
    rationale: best.rationale,
  };
}

/* ── Cache LRU borné en mémoire (zéro fuite mémoire) ─────────────────────── */
const MAX_CACHE_ITEMS = 40;
const CACHE_TTL_MS = 120_000;
const resultCache = new Map<string, { output: AgentStructuredOutput; expiresAt: number }>();

function buildCacheKey(agentId: SiSparkAgentId, project: MechaProject, prompt: string, live: boolean): string {
  const sig = `${project.id}:${project.solids.length}:${project.joints.length}:${project.requirements.length}:${project.bddBlocks.length}:${project.ibd.connectors.length}`;
  return `${live ? 'L' : 'D'}|${agentId}|${sig}|${prompt.trim().toLowerCase()}`;
}

export function clearSparkPipelineCache(): void {
  resultCache.clear();
}

export function getSparkPipelineCacheStats(): { size: number; maxSize: number } {
  return { size: resultCache.size, maxSize: MAX_CACHE_ITEMS };
}

/* ── Exécution avec timeout & AbortSignal ────────────────────────────────── */
function withTimeoutAndAbort<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Tâche annulée par l’utilisateur.', 'AbortError'));
  }
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout dépassé (${timeoutMs} ms).`));
    }, timeoutMs);

    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Tâche annulée par l’utilisateur.', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    promise.then(
      (val) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

export interface AgentPipelineRunResult {
  ok: boolean;
  cancelled?: boolean;
  fromCache: boolean;
  attempts: number;
  classification: TaskClassificationResult;
  selectedAgentId: SiSparkAgentId;
  output?: AgentStructuredOutput;
  zodValid: boolean;
  fallbackReason?: string;
  error?: string;
  trace: PipelineStageEvent[];
  totalDurationMs: number;
}

/**
 * Exécute le pipeline complet en 8 étapes avec validation Zod stricte entrée/sortie,
 * gestion d'annulation (`AbortSignal`), retry exponentiel, timeout et cache LRU.
 */
export async function runAgentPipeline(params: {
  input: PipelineInput;
  project: MechaProject;
  geminiConfig: GeminiConfig;
  systemPromptOverride?: string;
  signal?: AbortSignal;
  onStage?: (ev: PipelineStageEvent) => void;
}): Promise<AgentPipelineRunResult> {
  const t0 = Date.now();
  const trace: PipelineStageEvent[] = [];
  const emit = (stage: PipelineStage, status: PipelineStageEvent['status'], message: string) => {
    const ev: PipelineStageEvent = { stage, status, message, elapsedMs: Date.now() - t0 };
    trace.push(ev);
    params.onStage?.(ev);
  };

  // 1. Classification
  emit('classify', 'running', 'Classification de la requête d’ingénierie…');
  const rawText = typeof params.input.userInput === 'string' ? params.input.userInput : '';
  const classification = classifyEngineeringTask(rawText);
  emit(
    'classify',
    'done',
    `Agent recommandé : ${classification.recommendedAgentId} (${Math.round(classification.confidence * 100)} %).`
  );

  // 2. Sélection agent
  const selectedAgentId = params.input.forcedAgentId ?? classification.recommendedAgentId;
  const def = getAgentById(selectedAgentId);
  emit('select', 'done', `Agent sélectionné : ${def.name} (${selectedAgentId}).`);

  // 3. Validation entrée Zod
  const parsed = PipelineInputSchema.safeParse(params.input);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => i.message).join(' ; ');
    emit('validate_input', 'error', msg);
    return {
      ok: false,
      fromCache: false,
      attempts: 0,
      classification,
      selectedAgentId,
      zodValid: false,
      error: `Entrée invalide : ${msg}`,
      trace,
      totalDurationMs: Date.now() - t0,
    };
  }
  const cfg = parsed.data;
  emit('validate_input', 'done', 'Payload d’entrée validé par Zod v4.');

  // 4. Cache LRU
  const effectiveLive = cfg.preferLiveGemini && Boolean(params.geminiConfig.apiKey.trim());
  const cacheKey = buildCacheKey(selectedAgentId, params.project, cfg.userInput, effectiveLive);
  if (cfg.useCache) {
    const hit = resultCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      // LRU refresh
      resultCache.delete(cacheKey);
      resultCache.set(cacheKey, hit);
      emit('cache', 'done', 'Résultat servi depuis le cache LRU (< 1 ms).');
      emit('present', 'done', 'Présentation structurée prête.');
      emit('log', 'done', 'Exécution (cache) enregistrée.');
      return {
        ok: true,
        fromCache: true,
        attempts: 0,
        classification,
        selectedAgentId,
        output: hit.output,
        zodValid: true,
        trace,
        totalDurationMs: Math.max(1, Date.now() - t0),
      };
    }
    emit('cache', 'skipped', 'Cache miss — exécution requise.');
  } else {
    emit('cache', 'skipped', 'Cache désactivé pour cette exécution.');
  }

  // 5. Exécution avec retries + timeout + AbortSignal
  let attempts = 0;
  let lastError = '';
  let execResult: { output: AgentStructuredOutput; zodValid: boolean; fallbackReason?: string } | null = null;

  for (let tryIdx = 0; tryIdx <= cfg.maxRetries; tryIdx++) {
    attempts = tryIdx + 1;
    emit(
      'execute',
      'running',
      `Tentative ${attempts}/${cfg.maxRetries + 1} (${effectiveLive ? 'Gemini Live' : 'Analytique local'})…`
    );
    try {
      execResult = await withTimeoutAndAbort(
        executeSiSparkAgent({
          agentId: selectedAgentId,
          project: params.project,
          userPrompt: cfg.userInput,
          systemPromptOverride: params.systemPromptOverride ?? loadSavedAgentPrompt(selectedAgentId),
          geminiConfig: params.geminiConfig,
          preferLiveGemini: effectiveLive,
        }),
        cfg.timeoutMs,
        params.signal
      );
      emit('execute', 'done', `Terminé en ${execResult.output.durationMs} ms.`);
      break;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        emit('execute', 'error', 'Annulé par AbortSignal.');
        return {
          ok: false,
          cancelled: true,
          fromCache: false,
          attempts,
          classification,
          selectedAgentId,
          zodValid: false,
          error: 'Exécution annulée par l’utilisateur.',
          trace,
          totalDurationMs: Date.now() - t0,
        };
      }
      lastError = err instanceof Error ? err.message : String(err);
      if (tryIdx < cfg.maxRetries) {
        await new Promise((r) => setTimeout(r, 150 * Math.pow(2, tryIdx)));
      }
    }
  }

  if (!execResult) {
    emit('execute', 'error', lastError || 'Échec d’exécution après retries.');
    return {
      ok: false,
      fromCache: false,
      attempts,
      classification,
      selectedAgentId,
      zodValid: false,
      error: lastError || 'Échec d’exécution agent.',
      trace,
      totalDurationMs: Date.now() - t0,
    };
  }

  // 6. Validation sortie Zod stricte
  const outValidation = AgentStructuredOutputSchema.safeParse(execResult.output);
  if (!outValidation.success) {
    const issueMsg = outValidation.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(' ; ');
    emit('validate_output', 'error', `Sortie rejetée par Zod : ${issueMsg}`);
    return {
      ok: false,
      fromCache: false,
      attempts,
      classification,
      selectedAgentId,
      zodValid: false,
      error: `Sortie agent invalide (rejetée par Zod) : ${issueMsg}`,
      trace,
      totalDurationMs: Date.now() - t0,
    };
  }
  emit('validate_output', 'done', 'Sortie structurée conforme à AgentStructuredOutputSchema.');

  // Mise en cache LRU
  if (cfg.useCache) {
    if (resultCache.size >= MAX_CACHE_ITEMS) {
      const oldestKey = resultCache.keys().next().value;
      if (oldestKey) resultCache.delete(oldestKey);
    }
    resultCache.set(cacheKey, {
      output: outValidation.data,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }

  // 7 & 8. Présentation & journalisation
  emit('present', 'done', `${outValidation.data.findings.length} constat(s), ${outValidation.data.recommendations.length} recommandation(s).`);
  emit('log', 'done', `Mode : ${outValidation.data.mode} · modèle : ${outValidation.data.modelUsed}.`);

  return {
    ok: true,
    fromCache: false,
    attempts,
    classification,
    selectedAgentId,
    output: outValidation.data,
    zodValid: true,
    fallbackReason: execResult.fallbackReason,
    trace,
    totalDurationMs: Math.max(1, Date.now() - t0),
  };
}

/* ============================================================================
 * VERSIONNEMENT & COMPARAISON DES PROMPTS AGENTS (V5 §6.7)
 * ========================================================================== */

export interface AgentPromptVersion {
  version: number;
  label: string;
  prompt: string;
  savedAt: string;
  author: string;
}

const VERSION_PREFIX = 'si_spark_agent_versions_v1:';

export function listAgentPromptVersions(agentId: SiSparkAgentId): AgentPromptVersion[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${VERSION_PREFIX}${agentId}`);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? (arr as AgentPromptVersion[]) : [];
  } catch {
    return [];
  }
}

export function commitAgentPromptVersion(
  agentId: SiSparkAgentId,
  prompt: string,
  label = 'Révision manuelle',
  author = 'RYAD YAZIDI'
): AgentPromptVersion[] {
  saveAgentPrompt(agentId, prompt);
  const existing = listAgentPromptVersions(agentId);
  const nextVer = (existing[0]?.version ?? 0) + 1;
  const entry: AgentPromptVersion = {
    version: nextVer,
    label,
    prompt,
    savedAt: new Date().toISOString(),
    author,
  };
  const updated = [entry, ...existing].slice(0, 20);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(`${VERSION_PREFIX}${agentId}`, JSON.stringify(updated));
    } catch {
      // ignore quota
    }
  }
  return updated;
}

export function diffPromptLines(
  older: string,
  newer: string
): Array<{ kind: 'same' | 'added' | 'removed'; text: string }> {
  const a = older.split('\n');
  const b = newer.split('\n');
  const aSet = new Set(a);
  const bSet = new Set(b);
  const rows: Array<{ kind: 'same' | 'added' | 'removed'; text: string }> = [];
  for (const line of a) {
    if (!bSet.has(line)) rows.push({ kind: 'removed', text: line });
    else rows.push({ kind: 'same', text: line });
  }
  for (const line of b) {
    if (!aSet.has(line)) rows.push({ kind: 'added', text: line });
  }
  return rows;
}
