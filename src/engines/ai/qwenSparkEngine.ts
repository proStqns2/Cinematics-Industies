import { z } from 'zod';

export type SparkTarget = 'auto' | 'kinematics' | 'sysml' | 'systemDesign' | 'cad3d';
export type SparkQwenModel = 'qwen-coder' | 'qwen-vl' | 'ollama' | 'gemini';
export type SparkQwenProvider = 'openrouter' | 'huggingface' | 'ollama';

const SparkEnvelopeSchema = z.object({
  type: z.enum(['kinematics', 'sysml', 'systemDesign', 'cad3d']),
  summary: z.string().min(1).max(4000),
  data: z.unknown(),
  code: z.string().max(30000).optional(),
});
export type SparkEnvelope = z.infer<typeof SparkEnvelopeSchema>;

const MODEL_CONFIG: Record<SparkQwenModel, { provider: string; model: string }> = {
  'qwen-coder': { provider: 'openrouter', model: 'qwen/qwen-2.5-coder-32b-instruct:free' },
  'qwen-vl': { provider: 'openrouter', model: 'qwen/qwen2.5-vl-72b-instruct:free' },
  ollama: { provider: 'ollama', model: 'qwen2.5-coder:7b' },
  gemini: { provider: 'gemini', model: 'gemini-2.5-flash' },
};

const SYSTEM_PROMPT = `Tu es un ingénieur système MBSE et mécanique. Réponds uniquement avec un objet JSON conforme à {type, summary, data, code?}. N'invente pas de mesures absentes: signale les hypothèses dans summary. Utilise des unités SI, et des identifiants stables. Le type doit correspondre à la cible demandée.`;

function parseEnvelope(raw: string, target: SparkTarget): SparkEnvelope {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('La réponse IA ne contient pas de JSON exploitable.');
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  }
  const envelope = SparkEnvelopeSchema.parse(parsed);
  if (target !== 'auto' && envelope.type !== target) {
    return { ...envelope, type: target };
  }
  return envelope;
}

export interface QwenSparkRequest {
  prompt: string;
  target: SparkTarget;
  model: SparkQwenModel;
  provider?: SparkQwenProvider;
  imageDataUrl?: string;
  signal?: AbortSignal;
  onStage?: (stage: 'analysis' | 'generation' | 'validation' | 'repair') => void;
}

/**
 * Calls SI-Studio's protected multi-provider gateway. Provider credentials are
 * only read by the server; no API key is embedded in browser code or storage.
 * The endpoint currently returns a completed response (stage callbacks provide
 * honest progress, not token-level SSE streaming).
 */
export async function generateQwenSparkEnvelope(request: QwenSparkRequest): Promise<{
  envelope: SparkEnvelope;
  provider: string;
  model: string;
  latencyMs: number;
}> {
  const cfg = request.model === 'gemini'
    ? MODEL_CONFIG.gemini
    : request.provider === 'ollama' || request.model === 'ollama'
      ? { provider: 'ollama', model: request.imageDataUrl ? 'qwen2.5vl:7b' : 'qwen2.5-coder:7b' }
      : request.provider === 'huggingface'
        ? { provider: 'huggingface', model: request.imageDataUrl ? 'Qwen/Qwen2.5-VL-72B-Instruct' : 'Qwen/Qwen2.5-Coder-32B-Instruct' }
        : request.imageDataUrl
          ? MODEL_CONFIG['qwen-vl']
          : MODEL_CONFIG[request.model];
  const requestedType = request.target === 'auto' ? 'kinematics' : request.target;
  const userPrompt = [
    `Cible: ${requestedType}.`,
    'Génère un résultat d’ingénierie structuré et exploitable.',
    request.imageDataUrl ? 'Analyse aussi le croquis joint via la capacité vision du fournisseur.' : '',
    `Demande: ${request.prompt}`,
  ].filter(Boolean).join('\n\n');

  const call = async (repairText?: string) => {
    const response = await fetch('/api/v1/llm/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: request.signal,
      body: JSON.stringify({
        systemInstruction: repairText
          ? `${SYSTEM_PROMPT}\nRépare strictement la réponse ci-dessous. Retourne un JSON valide seulement.\n${repairText.slice(0, 12000)}`
          : SYSTEM_PROMPT,
        userPrompt,
        expectJson: true,
        temperature: 0.2,
        preferredProvider: cfg.provider,
        preferredModel: cfg.model,
        ...(request.imageDataUrl ? { imageDataUrl: request.imageDataUrl } : {}),
      }),
    });
    const body = await response.json().catch(() => ({})) as {
      ok?: boolean; text?: string; provider?: string; providerName?: string;
      model?: string; latencyMs?: number; error?: string;
    };
    if (!response.ok || !body.ok || !body.text) {
      throw new Error(body.error || `Passerelle IA indisponible (HTTP ${response.status}).`);
    }
    return body;
  };

  const started = performance.now();
  request.onStage?.('analysis');
  request.onStage?.('generation');
  let body = await call();
  request.onStage?.('validation');
  try {
    return {
      envelope: parseEnvelope(body.text!, request.target),
      provider: body.providerName || body.provider || cfg.provider,
      model: body.model || cfg.model,
      latencyMs: body.latencyMs || Math.round(performance.now() - started),
    };
  } catch {
    request.onStage?.('repair');
    body = await call(body.text);
    request.onStage?.('validation');
    return {
      envelope: parseEnvelope(body.text!, request.target),
      provider: body.providerName || body.provider || cfg.provider,
      model: body.model || cfg.model,
      latencyMs: body.latencyMs || Math.round(performance.now() - started),
    };
  }
}

