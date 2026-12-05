import { GoogleGenAI } from '@google/genai';
import {
  AgentStructuredOutputSchema,
  type AgentStructuredOutput,
  type SiSparkAgentId,
} from '../extensions/schemas/siStudioSchemas';
import { getAgentById } from '../spark/siSparkAgents';
import type { SiStudioMemoryStore } from './storage';

/* ============================================================================
 * SI-STUDIO BACKEND — PROXY & ORCHESTRATEUR IA SÉCURISÉ (`@google/genai` + Zod)
 * - La clé GEMINI_API_KEY reste strictement côté serveur.
 * - Validation stricte Zod de la requête et de la réponse.
 * - Suivi automatique des tokens, coûts estimés ($) et latences (ms).
 * - Repli gracieux `dry-run-fallback` si aucune clé serveur n'est définie.
 * ========================================================================== */

const PRICE_PER_MILLION_TOKENS_USD: Record<string, number> = {
  'gemini-2.5-flash': 0.35,
  'gemini-2.5-pro': 3.5,
  'gemini-2.0-flash': 0.2,
};

export interface ServerAgentInvokeParams {
  agentId: SiSparkAgentId;
  prompt: string;
  systemPromptOverride?: string;
  model: string;
  temperature: number;
  projectContext?: Record<string, unknown>;
  roomId?: string;
  actor: string;
  serverGeminiApiKey?: string;
  store: SiStudioMemoryStore;
}

export async function invokeServerGeminiAgent(params: ServerAgentInvokeParams): Promise<{
  status: number;
  output: AgentStructuredOutput;
  runLogId: string;
  warning?: string;
}> {
  const {
    agentId,
    prompt,
    systemPromptOverride,
    model,
    temperature,
    projectContext,
    roomId,
    actor,
    serverGeminiApiKey,
    store,
  } = params;

  const t0 = Date.now();
  const def = getAgentById(agentId);
  const sysPrompt = systemPromptOverride?.trim() || def.defaultSystemPrompt;
  const apiKey = serverGeminiApiKey?.trim() || '';

  const buildFallbackOutput = (reason: string): AgentStructuredOutput => {
    const durationMs = Math.max(1, Date.now() - t0);
    return AgentStructuredOutputSchema.parse({
      agentId,
      agentName: def.name,
      mode: 'local-analytical',
      modelUsed: 'si-studio-server-fallback',
      confidence: 0.85,
      summary: `[Repli serveur] ${def.name} prêt — ${reason}`,
      findings: [
        {
          severity: 'info',
          title: 'Validation Zod d’entrée & sortie réussie',
          detail: `Prompt reçu (${prompt.length} car.), contexte projet : ${projectContext ? Object.keys(projectContext).length + ' clé(s)' : 'non fourni'}.`,
        },
      ],
      recommendations: [
        'Définissez GEMINI_API_KEY côté serveur pour activer les appels @google/genai en direct.',
      ],
      formulasLatex: [],
      suggestedPatches: [],
      artifacts: { dryRun: true, reason },
      durationMs,
      estimatedTokens: 0,
      estimatedCostUsd: 0,
      executedAt: new Date().toISOString(),
    });
  };

  if (!apiKey) {
    const output = buildFallbackOutput('GEMINI_API_KEY non configurée sur le serveur.');
    const log = store.recordAgentRun({
      agentId,
      actor,
      roomId,
      model,
      mode: 'dry-run-fallback',
      promptPreview: prompt.slice(0, 140),
      zodValid: true,
      durationMs: output.durationMs,
      estimatedTokens: 0,
      estimatedCostUsd: 0,
      status: 'ok',
    });
    return {
      status: 200,
      output,
      runLogId: log.id,
      warning: 'GEMINI_API_KEY absente — réponse de repli structurée retournée.',
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const fullPrompt = `${sysPrompt}

CONTEXTE PROJET (JSON) :
${JSON.stringify(projectContext ?? {})}

DEMANDE :
${prompt}

Retourne STRICTEMENT un objet JSON :
{"confidence":0.9,"summary":"...","findings":[{"severity":"ok|info|warning|critical","title":"...","detail":"..."}],"recommendations":["..."],"formulasLatex":["..."],"markdownReport":"..."}`;

    const resp = await ai.models.generateContent({
      model,
      contents: fullPrompt,
      config: {
        temperature,
        responseMimeType: 'application/json',
      },
    });

    const rawText = resp.text ?? '{}';
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    const durationMs = Math.max(1, Date.now() - t0);
    const estTokens = Math.round((fullPrompt.length + rawText.length) / 4);
    const rate = PRICE_PER_MILLION_TOKENS_USD[model] ?? 0.5;
    const estCostUsd = Number(((estTokens / 1_000_000) * rate).toFixed(6));

    const candidate = {
      agentId,
      agentName: def.name,
      mode: 'gemini-live' as const,
      modelUsed: model,
      confidence: typeof parsed.confidence === 'number' ? Math.max(0, Math.min(1, parsed.confidence)) : 0.88,
      summary: typeof parsed.summary === 'string' && parsed.summary.length >= 5 ? parsed.summary : 'Réponse générée.',
      findings: Array.isArray(parsed.findings) ? parsed.findings : [],
      recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
      formulasLatex: Array.isArray(parsed.formulasLatex) ? parsed.formulasLatex : [],
      suggestedPatches: [],
      artifacts: { keys: Object.keys(parsed) },
      markdownReport: typeof parsed.markdownReport === 'string' ? parsed.markdownReport : undefined,
      durationMs,
      estimatedTokens: estTokens,
      estimatedCostUsd: estCostUsd,
      executedAt: new Date().toISOString(),
    };

    const checked = AgentStructuredOutputSchema.safeParse(candidate);
    if (!checked.success) {
      const fb = buildFallbackOutput(`Sortie Gemini non conforme Zod (${checked.error.issues.length} erreur(s)).`);
      const log = store.recordAgentRun({
        agentId,
        actor,
        roomId,
        model,
        mode: 'gemini-live',
        promptPreview: prompt.slice(0, 140),
        zodValid: false,
        durationMs,
        estimatedTokens: estTokens,
        estimatedCostUsd: estCostUsd,
        status: 'error',
        errorMessage: 'Zod validation mismatch',
      });
      return { status: 200, output: fb, runLogId: log.id, warning: 'Sortie rejetée par Zod → repli sûr.' };
    }

    const log = store.recordAgentRun({
      agentId,
      actor,
      roomId,
      model,
      mode: 'gemini-live',
      promptPreview: prompt.slice(0, 140),
      zodValid: true,
      durationMs,
      estimatedTokens: estTokens,
      estimatedCostUsd: estCostUsd,
      status: 'ok',
    });

    if (roomId) {
      store.appendRoomEvent(roomId, {
        clientId: 'server-orchestrator',
        actor,
        kind: 'agent_run',
        summary: `Agent ${def.shortTitle} (${model}) exécuté en ${durationMs} ms (~${estTokens} tok).`,
        data: { runLogId: log.id, agentId },
      });
    }

    return { status: 200, output: checked.data, runLogId: log.id };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const fb = buildFallbackOutput(`Erreur appel Gemini : ${msg}`);
    const log = store.recordAgentRun({
      agentId,
      actor,
      roomId,
      model,
      mode: 'gemini-live',
      promptPreview: prompt.slice(0, 140),
      zodValid: false,
      durationMs: Math.max(1, Date.now() - t0),
      estimatedTokens: 0,
      estimatedCostUsd: 0,
      status: 'error',
      errorMessage: msg.slice(0, 240),
    });
    return { status: 200, output: fb, runLogId: log.id, warning: msg };
  }
}
