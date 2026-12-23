/**
 * SI-Spark V8 — Multi-Provider Free LLM & Gemini Server Gateway
 * Architecture inspired by https://github.com/tashfeenahmed/freellmapi
 *
 * SECURITY CONTRACT:
 *  - Reads provider tokens strictly from server-side `process.env.*` (or an optional
 *    transient per-request header from an authenticated BYOK user — NEVER logged,
 *    NEVER persisted to disk, NEVER returned in any API response).
 *  - Zero hardcoded API keys or third-party credentials.
 *  - Automatic failover across configured providers on HTTP 400/401/403/404/429/5xx.
 *  - Bounded upstream body reading, AbortController timeout, transient retry & usage counters.
 */

import { GoogleGenAI } from '@google/genai';

const MAX_RESPONSE_BYTES = 1_048_576; // 1 MB hard cap
const DEFAULT_TIMEOUT_MS = 22_000;

export const GEMINI_MODEL_CASCADE = [
  'gemini-4-hydrogen',
  'gemini-4-argon',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite',
];

/**
 * Curated registry of free-tier LLM API providers + self-hosted `freellmapi` /v1 gateway.
 * Every entry declares its official server env var, OpenAI-compatible base URL, default free model,
 * and free-tier reference link — zero embedded tokens.
 */
export const FREE_LLM_PROVIDERS = [
  {
    id: 'gemini',
    name: 'Google Gemini (AI Studio)',
    protocol: 'gemini-sdk',
    envKey: 'GEMINI_API_KEY',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    fallbackModels: GEMINI_MODEL_CASCADE,
    freeQuotaNote: 'Free tier via Google AI Studio (RPM/RPD limits)',
    signupUrl: 'https://aistudio.google.com/apikey',
    supportsJson: true,
    supportsVision: true,
    priority: 1,
  },
  {
    id: 'arena',
    name: 'Arena API',
    protocol: 'openai-compat',
    envKey: 'ARENA_API_KEY',
    baseUrl: 'https://api.arena.ai/v1',
    defaultModel: 'coding-router-preview',
    fallbackModels: [],
    freeQuotaNote: 'Payant selon le solde workspace Arena; aucune gratuité garantie. Jamais sélectionné en mode Auto.',
    signupUrl: 'https://platform.arena.ai/',
    supportsJson: false,
    // Model-level vision support and strict JSON mode are not guaranteed by the verified docs.
    supportsVision: false,
    priority: 2,
  },
  {
    id: 'openai',
    name: 'OpenAI API',
    protocol: 'openai-compat',
    envKey: 'OPENAI_API_KEY',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    fallbackModels: ['gpt-4o-mini', 'gpt-4.1-mini'],
    freeQuotaNote: 'BYOK · facturation selon le compte OpenAI',
    signupUrl: 'https://platform.openai.com/api-keys',
    supportsJson: true,
    supportsVision: true,
    priority: 2,
  },
  {
    id: 'freellmapi',
    name: 'FreeLLMAPI Unified Router (/v1)',
    protocol: 'openai-compat',
    envKey: 'FREELMMAPI_API_KEY',
    baseUrlEnv: 'FREELMMAPI_BASE_URL',
    baseUrl: 'http://127.0.0.1:3000/v1',
    defaultModel: 'auto',
    fallbackModels: ['auto', 'free/best'],
    freeQuotaNote: 'Aggregates 87 free providers behind one /v1 router (self-hosted)',
    signupUrl: 'https://github.com/tashfeenahmed/freellmapi',
    supportsJson: true,
    supportsVision: false,
    priority: 2,
  },
  {
    id: 'groq',
    name: 'Groq Cloud (LPU)',
    protocol: 'openai-compat',
    envKey: 'GROQ_API_KEY',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    fallbackModels: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'qwen/qwen3-32b'],
    freeQuotaNote: 'Ultra-fast free tier (tokens/day capped)',
    signupUrl: 'https://console.groq.com/keys',
    supportsJson: true,
    supportsVision: false,
    priority: 3,
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (:free models)',
    protocol: 'openai-compat',
    envKey: 'OPENROUTER_API_KEY',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    fallbackModels: [
      'meta-llama/llama-3.3-70b-instruct:free',
      'google/gemma-3-27b-it:free',
      'qwen/qwen-2.5-72b-instruct:free',
    ],
    freeQuotaNote: 'Free `:free` community endpoints',
    signupUrl: 'https://openrouter.ai/keys',
    supportsJson: true,
    // OpenRouter is an OpenAI-compatible gateway; vision is model-dependent,
    // and the selected model (for example Qwen2.5-VL) receives the image payload.
    supportsVision: true,
    priority: 4,
  },
  {
    id: 'cerebras',
    name: 'Cerebras Inference',
    protocol: 'openai-compat',
    envKey: 'CEREBRAS_API_KEY',
    baseUrl: 'https://api.cerebras.ai/v1',
    defaultModel: 'llama-3.3-70b',
    fallbackModels: ['llama-3.3-70b', 'llama3.1-8b'],
    freeQuotaNote: 'High-speed wafer-scale free tier',
    signupUrl: 'https://cloud.cerebras.ai/',
    supportsJson: true,
    supportsVision: false,
    priority: 5,
  },
  {
    id: 'sambanova',
    name: 'SambaNova Cloud',
    protocol: 'openai-compat',
    envKey: 'SAMBANOVA_API_KEY',
    baseUrl: 'https://api.sambanova.ai/v1',
    defaultModel: 'Meta-Llama-3.3-70B-Instruct',
    fallbackModels: ['Meta-Llama-3.3-70B-Instruct', 'Meta-Llama-3.1-8B-Instruct'],
    freeQuotaNote: 'Free developer tier API access',
    signupUrl: 'https://cloud.sambanova.ai/apis',
    supportsJson: true,
    supportsVision: false,
    priority: 6,
  },
  {
    id: 'mistral',
    name: 'Mistral La Plateforme',
    protocol: 'openai-compat',
    envKey: 'MISTRAL_API_KEY',
    baseUrl: 'https://api.mistral.ai/v1',
    defaultModel: 'mistral-small-latest',
    fallbackModels: ['mistral-small-latest', 'open-mistral-nemo'],
    freeQuotaNote: 'Experiment plan free tier',
    signupUrl: 'https://console.mistral.ai/api-keys/',
    supportsJson: true,
    supportsVision: false,
    priority: 7,
  },
  {
    id: 'github',
    name: 'GitHub Models',
    protocol: 'openai-compat',
    envKey: 'GITHUB_MODELS_TOKEN',
    baseUrl: 'https://models.inference.ai.azure.com',
    defaultModel: 'gpt-4o-mini',
    fallbackModels: ['gpt-4o-mini', 'Meta-Llama-3.1-70B-Instruct'],
    freeQuotaNote: 'Free prototyping tier via GitHub PAT',
    signupUrl: 'https://github.com/marketplace/models',
    supportsJson: true,
    supportsVision: false,
    priority: 8,
  },
  {
    id: 'huggingface',
    name: 'Hugging Face Router',
    protocol: 'openai-compat',
    envKey: 'HF_TOKEN',
    baseUrl: 'https://router.huggingface.co/v1',
    defaultModel: 'Qwen/Qwen2.5-72B-Instruct',
    fallbackModels: ['Qwen/Qwen2.5-72B-Instruct', 'meta-llama/Llama-3.3-70B-Instruct'],
    freeQuotaNote: 'Free monthly inference credits',
    signupUrl: 'https://huggingface.co/settings/tokens',
    supportsJson: false,
    supportsVision: false,
    priority: 9,
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM API',
    protocol: 'openai-compat',
    envKey: 'NVIDIA_API_KEY',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'meta/llama-3.3-70b-instruct',
    fallbackModels: ['meta/llama-3.3-70b-instruct', 'mistralai/mistral-small-24b-instruct'],
    freeQuotaNote: 'Free developer credits via build.nvidia.com',
    signupUrl: 'https://build.nvidia.com/',
    supportsJson: true,
    supportsVision: false,
    priority: 10,
  },
  {
    id: 'together',
    name: 'Together AI',
    protocol: 'openai-compat',
    envKey: 'TOGETHER_API_KEY',
    baseUrl: 'https://api.together.xyz/v1',
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo-Free',
    fallbackModels: ['meta-llama/Llama-3.3-70B-Instruct-Turbo-Free'],
    freeQuotaNote: 'Free trial / free serverless endpoints',
    signupUrl: 'https://api.together.xyz/settings/api-keys',
    supportsJson: true,
    supportsVision: false,
    priority: 11,
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    protocol: 'openai-compat',
    envKey: 'FIREWORKS_API_KEY',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    defaultModel: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
    fallbackModels: ['accounts/fireworks/models/llama-v3p3-70b-instruct'],
    freeQuotaNote: 'Developer starter credits',
    signupUrl: 'https://fireworks.ai/account/api-keys',
    supportsJson: true,
    supportsVision: false,
    priority: 12,
  },
  {
    id: 'cohere',
    name: 'Cohere Compatibility v1',
    protocol: 'openai-compat',
    envKey: 'COHERE_API_KEY',
    baseUrl: 'https://api.cohere.ai/compatibility/v1',
    defaultModel: 'command-r-plus',
    fallbackModels: ['command-r-plus', 'command-r'],
    freeQuotaNote: 'Trial API key (non-commercial)',
    signupUrl: 'https://dashboard.cohere.com/api-keys',
    supportsJson: true,
    supportsVision: false,
    priority: 13,
  },
  {
    id: 'deepseek',
    name: 'DeepSeek OpenAI-Compat',
    protocol: 'openai-compat',
    envKey: 'DEEPSEEK_API_KEY',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    fallbackModels: ['deepseek-chat'],
    freeQuotaNote: 'Low-cost / trial key',
    signupUrl: 'https://platform.deepseek.com/api_keys',
    supportsJson: true,
    supportsVision: false,
    priority: 14,
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    protocol: 'openai-compat',
    envKey: 'XAI_API_KEY',
    baseUrl: 'https://api.x.ai/v1',
    defaultModel: 'grok-3',
    fallbackModels: ['grok-3', 'grok-3-mini', 'grok-2'],
    freeQuotaNote: 'BYOK · facturation selon le compte xAI',
    signupUrl: 'https://console.x.ai/',
    supportsJson: true,
    supportsVision: true,
    priority: 15,
  },
  {
    id: 'perplexity',
    name: 'Perplexity Sonar',
    protocol: 'openai-compat',
    envKey: 'PERPLEXITY_API_KEY',
    baseUrl: 'https://api.perplexity.ai',
    defaultModel: 'sonar',
    fallbackModels: ['sonar', 'sonar-pro'],
    freeQuotaNote: 'Recherche web temps réel · clé BYOK',
    signupUrl: 'https://www.perplexity.ai/settings/api',
    supportsJson: true,
    supportsVision: false,
    priority: 16,
  },
];

// In-memory usage telemetry (resets per serverless cold start — zero PII or keys stored)
const usageMetrics = {
  totalRequests: 0,
  totalSuccess: 0,
  totalFailovers: 0,
  totalFallbacks: 0,
  totalErrors: 0,
  byProvider: {},
  lastRequestAt: null,
};

function recordProviderStat(providerId, outcome, latencyMs, statusCode = null) {
  if (!usageMetrics.byProvider[providerId]) {
    usageMetrics.byProvider[providerId] = { attempts: 0, ok: 0, errors: 0, avgLatencyMs: 0, lastStatus: 'never', lastStatusCode: null };
  }
  const s = usageMetrics.byProvider[providerId];
  s.attempts += 1;
  if (outcome === 'ok') s.ok += 1;
  else s.errors += 1;
  s.avgLatencyMs = Math.round((s.avgLatencyMs * (s.attempts - 1) + latencyMs) / s.attempts);
  s.lastStatus = outcome;
  s.lastStatusCode = Number.isFinite(statusCode) && statusCode > 0 ? statusCode : null;
}

export function getGatewayUsageSnapshot() {
  return {
    ...usageMetrics,
    byProvider: { ...usageMetrics.byProvider },
  };
}

/**
 * Returns public-safe metadata for all supported providers (never leaks key values).
 */
export function listPublicProviders(env = process.env) {
  return FREE_LLM_PROVIDERS.map((p) => {
    const rawKey = (env[p.envKey] || '').trim();
    const customBase = p.baseUrlEnv ? (env[p.baseUrlEnv] || '').trim() : '';
    const configured = p.id === 'freellmapi' ? Boolean(customBase) : rawKey.length > 0;
    return {
      id: p.id,
      name: p.name,
      protocol: p.protocol,
      envKey: p.envKey,
      baseUrl: customBase || p.baseUrl,
      defaultModel: p.id === 'gemini' && env.GEMINI_MODEL ? env.GEMINI_MODEL.trim() : p.defaultModel,
      fallbackModels: p.fallbackModels,
      freeQuotaNote: p.freeQuotaNote,
      signupUrl: p.signupUrl,
      supportsJson: p.supportsJson,
      supportsVision: p.supportsVision,
      priority: p.priority,
      serverConfigured: configured,
    };
  });
}

const PROVIDER_PROBE_TIMEOUT_MS = 3_000;

/** Make one explicit, bounded completion against one configured provider (no model/provider failover). */
export async function probeLlmProvider({ providerId, env = process.env, fetchImpl = fetch, timeoutMs = PROVIDER_PROBE_TIMEOUT_MS } = {}) {
  const provider = FREE_LLM_PROVIDERS.find((item) => item.id === providerId);
  if (!provider) return { provider: providerId || 'unknown', status: 'error', message: 'Fournisseur inconnu.' };

  const metadata = listPublicProviders(env).find((item) => item.id === provider.id);
  if (!metadata?.serverConfigured) {
    return { provider: provider.id, name: provider.name, status: 'missing_key', message: 'Clé ou URL de fournisseur non configurée côté serveur.' };
  }

  const startedAt = Date.now();
  const boundedTimeoutMs = Number.isFinite(timeoutMs) ? Math.min(5_000, Math.max(1, timeoutMs)) : PROVIDER_PROBE_TIMEOUT_MS;
  try {
    const baseUrl = provider.baseUrlEnv ? String(env[provider.baseUrlEnv] || '').trim() : provider.baseUrl;
    const model = provider.id === 'gemini' && env.GEMINI_MODEL
      ? String(env.GEMINI_MODEL).trim()
      : provider.defaultModel;
    const common = {
      model,
      systemInstruction: 'Health check. Reply with exactly OK.',
      userPrompt: 'Reply OK.',
      imageDataUrl: '',
      expectJson: false,
      temperature: 0,
      timeoutMs: boundedTimeoutMs,
      signal: null,
    };

    if (provider.protocol === 'gemini-sdk') {
      await callGeminiSdk({ ...common, apiKey: String(env[provider.envKey] || '') });
    } else {
      await callOpenAiCompat({
        ...common,
        baseUrl,
        apiKey: String(env[provider.envKey] || ''),
        extraHeaders: provider.id === 'openrouter'
          ? { 'HTTP-Referer': 'https://cinematics-industies.vercel.app', 'X-Title': 'SI-Studio provider health check' }
          : {},
        fetchImpl,
        retryTransient: false,
      });
    }
    return { provider: provider.id, name: provider.name, status: 'ok', latencyMs: Date.now() - startedAt };
  } catch (error) {
    const statusCode = Number(error?.status || error?.code || 0) || null;
    const timedOut = error?.name === 'AbortError'
      || error?.name === 'TimeoutError'
      || /délai fournisseur dépassé|timeout|timed out/i.test(String(error?.message || ''));
    const status = statusCode === 429
      ? 'quota'
      : timedOut || statusCode === 408 || statusCode === 504
        ? 'timeout'
        : statusCode === 401 || statusCode === 403
          ? 'invalid_key'
          : statusCode >= 500 || error instanceof TypeError
            ? 'unavailable'
            : 'error';
    const message = status === 'quota'
      ? 'Quota ou limite fournisseur atteint.'
      : status === 'timeout'
        ? 'Le fournisseur a dépassé le délai de vérification.'
        : status === 'invalid_key'
          ? 'Clé refusée par le fournisseur.'
          : status === 'unavailable'
            ? 'Fournisseur indisponible ou erreur réseau.'
            : 'La vérification du fournisseur a échoué.';
    return { provider: provider.id, name: provider.name, status, statusCode, latencyMs: Date.now() - startedAt, message };
  }
}

/**
 * Strip markdown code fences and isolate the outermost JSON object if present.
 */
export function extractJsonObjectText(rawText) {
  const cleaned = String(rawText || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first >= 0 && last > first) {
    return cleaned.slice(first, last + 1);
  }
  return cleaned;
}

/**
 * Redact potential bearer tokens / Google API keys from upstream error messages.
 */
export function sanitizeErrorMessage(raw) {
  return String(raw || 'Upstream error')
    .replace(/AIza[0-9A-Za-z_-]{16,}/g, '[REDACTED_KEY]')
    .replace(/sk-[0-9A-Za-z_-]{12,}/g, '[REDACTED_KEY]')
    .replace(/gsk_[0-9A-Za-z_-]{12,}/g, '[REDACTED_KEY]')
    .replace(/hf_[0-9A-Za-z_-]{12,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[0-9A-Za-z._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 320);
}

async function readBoundedText(res, maxBytes = MAX_RESPONSE_BYTES) {
  if (!res.body || typeof res.body.getReader !== 'function') {
    const txt = await res.text();
    return txt.slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        chunks.push(value.slice(0, Math.max(0, maxBytes - (total - value.byteLength))));
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock?.();
  }
  const decoder = new TextDecoder('utf-8', { fatal: false });
  return chunks.map((c) => decoder.decode(c, { stream: true })).join('') + decoder.decode();
}

function shouldRetryStatus(status) {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

function validateCustomBaseUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    // Block cloud metadata SSRF targets
    const host = u.hostname.toLowerCase();
    if (host === '169.254.169.254' || host === 'metadata.google.internal' || host.endsWith('.internal')) {
      return null;
    }
    return u.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function buildGeminiContents(userPrompt, imageDataUrl = '') {
  if (!imageDataUrl) return userPrompt;
  const imageMatch = imageDataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/i);
  if (!imageMatch) throw new Error('Image Gemini invalide ou format non pris en charge.');
  return [{ role: 'user', parts: [{ text: userPrompt }, { inlineData: { mimeType: imageMatch[1], data: imageMatch[2] } }] }];
}

/**
 * Endpoint Interactions (POST /v1beta/interactions) — shape documenté :
 *   { model, input } avec en-tête x-goog-api-key (la clé ne passe JAMAIS en URL, R6).
 * Réponse tolérante : plusieurs formats de texte possibles (extractInteractionsText).
 */
export function extractInteractionsText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    const t = parts.map((p) => p?.text || '').join('\n').trim();
    if (t) return t;
  }
  const candidates = [data?.output, data?.response, data];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) return c.trim();
    if (c && typeof c === 'object') {
      if (typeof c.text === 'string' && c.text.trim()) return c.text.trim();
      if (typeof c.outputText === 'string' && c.outputText.trim()) return c.outputText.trim();
      const inner = c.parts ?? c.content?.parts;
      if (Array.isArray(inner)) {
        const t = inner.map((p) => p?.text || '').join('\n').trim();
        if (t) return t;
      }
    }
  }
  return '';
}

async function callGeminiInteractions({ apiKey, model, systemInstruction, userPrompt, timeoutMs, signal }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Délai fournisseur dépassé.')), timeoutMs);
  const abortFromCaller = () => controller.abort(signal?.reason);
  if (signal?.aborted) abortFromCaller();
  else signal?.addEventListener('abort', abortFromCaller, { once: true });
  try {
    const input = systemInstruction ? `${systemInstruction}\n\n${userPrompt}` : userPrompt;
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': String(apiKey || '').trim() },
      body: JSON.stringify({ model, input }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      const err = new Error(`Interactions HTTP ${res.status} (${model})${bodyText ? ` : ${bodyText.slice(0, 180)}` : ''}`);
      err.status = res.status;
      throw err;
    }
    const json = await res.json();
    const text = extractInteractionsText(json).trim();
    if (!text) throw new Error(`Réponse Interactions vide (${model}).`);
    return text;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abortFromCaller);
  }
}

async function callGeminiSdk({ apiKey, model, systemInstruction, userPrompt, imageDataUrl = '', expectJson, temperature, timeoutMs, signal }) {
  const ai = new GoogleGenAI({ apiKey });
  const omitTemp = model.startsWith('gemini-3.5') || model.startsWith('gemini-4');
  const contents = buildGeminiContents(userPrompt, imageDataUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Délai fournisseur dépassé.')), timeoutMs);
  const abortFromCaller = () => controller.abort(signal?.reason);
  if (signal?.aborted) abortFromCaller();
  else signal?.addEventListener('abort', abortFromCaller, { once: true });
  try {
    const run = async (withTemp, withMime) =>
      ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          ...(withTemp && !omitTemp && typeof temperature === 'number' ? { temperature } : {}),
          ...(withMime && expectJson ? { responseMimeType: 'application/json' } : {}),
          abortSignal: controller.signal,
        },
      });

    let response;
    try {
      response = await run(true, true);
    } catch (err) {
      if (signal?.aborted) throw err;
      const status = Number(err?.status || err?.code || 0);
      const msg = String(err?.message || '');
      if (status === 400 || msg.includes('INVALID_ARGUMENT') || msg.includes('temperature')) {
        response = await run(false, false);
      } else {
        throw err;
      }
    }
    const text = String(response?.text || '').trim();
    if (!text) throw new Error(`Réponse Gemini vide (${model}).`);
    return text;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abortFromCaller);
  }
}

async function callOpenAiCompat({
  baseUrl,
  apiKey,
  model,
  systemInstruction,
  userPrompt,
  imageDataUrl,
  expectJson,
  temperature,
  timeoutMs,
  extraHeaders = {},
  fetchImpl = fetch,
  retryTransient = true,
  signal,
}) {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const attempt = async (withJsonFormat) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Délai fournisseur dépassé.')), timeoutMs);
    const abortFromCaller = () => controller.abort(signal?.reason);
    if (signal?.aborted) abortFromCaller();
    else signal?.addEventListener('abort', abortFromCaller, { once: true });
    try {
      const headers = {
        'Content-Type': 'application/json',
        ...extraHeaders,
      };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

      const body = {
        model,
        messages: [
          ...(systemInstruction ? [{ role: 'system', content: systemInstruction }] : []),
          {
            role: 'user',
            content: imageDataUrl
              ? [
                  { type: 'text', text: userPrompt },
                  { type: 'image_url', image_url: { url: imageDataUrl } },
                ]
              : userPrompt,
          },
        ],
        ...(typeof temperature === 'number' ? { temperature } : {}),
        ...(withJsonFormat && expectJson ? { response_format: { type: 'json_object' } } : {}),
      };

      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      const raw = await readBoundedText(res, res.ok ? MAX_RESPONSE_BYTES : 8192);
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}: ${sanitizeErrorMessage(raw)}`);
        err.status = res.status;
        throw err;
      }
      const parsed = JSON.parse(raw);
      const text = String(parsed?.choices?.[0]?.message?.content || '').trim();
      if (!text) throw new Error(`Réponse vide de ${model}.`);
      return text;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abortFromCaller);
    }
  };

  try {
    return await attempt(true);
  } catch (err) {
    if (signal?.aborted) throw err;
    if (err?.status === 400 && expectJson) {
      return await attempt(false);
    }
    if (retryTransient && shouldRetryStatus(err?.status)) {
      await new Promise((r) => setTimeout(r, 450));
      return await attempt(false);
    }
    throw err;
  }
}

/**
 * Smart multi-provider completion router with automatic failover.
 * Checks server-side `process.env.*` first; accepts optional transient BYOK overrides
 * (strictly in-memory for the single request lifecycle).
 */
export async function routeLlmCompletion({
  systemInstruction = '',
  userPrompt = '',
  imageDataUrl = '',
  expectJson = true,
  temperature = 0.25,
  preferredProvider = 'auto',
  preferredModel = '',
  timeoutMs = DEFAULT_TIMEOUT_MS,
  env = process.env,
  transientKeys = {}, // optional per-request BYOK { gemini?, groq?, openrouter?, freellmapi?, customBaseUrl?, ... }
  customFetchImpl = null, // optional hook for deterministic testing
  signal = null,
}) {
  usageMetrics.totalRequests += 1;
  usageMetrics.lastRequestAt = new Date().toISOString();

  const attempts = [];
  const ordered = [...FREE_LLM_PROVIDERS]
    .filter((provider) => preferredProvider !== 'arena' || provider.id === 'arena')
    .sort((a, b) => {
      if (preferredProvider && preferredProvider !== 'auto') {
        if (a.id === preferredProvider) return -1;
        if (b.id === preferredProvider) return 1;
      }
      return a.priority - b.priority;
    });

  // Collect configured candidates
  const candidates = [];
  for (const provider of ordered) {
    // Arena is a paid workspace API. Never invoke it as a hidden Auto/failover choice;
    // a user must explicitly select Arena for this request.
    if (provider.id === 'arena' && preferredProvider !== 'arena') continue;
    const serverKey = (env[provider.envKey] || '').trim();
    const byokKey = typeof transientKeys[provider.id] === 'string' ? transientKeys[provider.id].trim() : '';
    const effectiveKey = serverKey || byokKey;
    const keySource = serverKey ? 'server-env' : byokKey ? 'byok-header' : 'none';

    let baseUrl = provider.baseUrl;
    if (provider.id === 'freellmapi') {
      const envBase = (env.FREELMMAPI_BASE_URL || '').trim();
      const hdrBase = typeof transientKeys.freellmapiBaseUrl === 'string' ? transientKeys.freellmapiBaseUrl.trim() : '';
      const valid = validateCustomBaseUrl(envBase || hdrBase);
      if (!valid) continue;
      baseUrl = valid;
    } else if (!effectiveKey) {
      continue;
    }

    const envModel = provider.id === 'gemini' ? (env.GEMINI_MODEL || '').trim() : '';
    const requestedModel =
      preferredModel && (preferredProvider === 'auto' || preferredProvider === provider.id)
        ? preferredModel.trim()
        : '';
    const modelList = Array.from(
      new Set(
        [
          ...(requestedModel && requestedModel !== 'gemini-3.8-flash' ? [requestedModel] : []),
          ...(envModel && envModel !== 'gemini-3.8-flash' ? [envModel] : []),
          provider.defaultModel,
          ...provider.fallbackModels,
        ].filter(Boolean)
      )
    );

    candidates.push({ provider, effectiveKey, keySource, baseUrl, modelList });
  }

  // Optional self-hosted Ollama gateway. The URL is server configuration only and
  // restricted to loopback; browser clients never call localhost directly.
  if (preferredProvider === 'ollama') {
    const configured = (env.OLLAMA_BASE_URL || '').trim();
    try {
      const url = new URL(configured);
      if (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
        candidates.unshift({
          provider: { id: 'ollama', name: 'Ollama Local', protocol: 'openai-compat' },
          effectiveKey: '',
          keySource: 'server-env',
          baseUrl: configured.replace(/\/+$/, ''),
          modelList: [preferredModel || 'qwen2.5-coder:7b'],
        });
      }
    } catch {
      // Invalid or non-loopback configuration is ignored by design.
    }
  }

  if (candidates.length === 0) {
    usageMetrics.totalFallbacks += 1;
    return {
      ok: false,
      reason: 'no_provider_configured',
      error:
        'Aucune clé API IA configurée côté serveur (GEMINI_API_KEY ou fournisseur FreeLLMAPI). Le mode analytique local reste pleinement actif.',
      attempts: [],
    };
  }

  const eligibleCandidates = imageDataUrl
    ? candidates.filter((cand) => cand.provider.supportsVision === true)
    : candidates;
  if (imageDataUrl && eligibleCandidates.length === 0) {
    usageMetrics.totalFallbacks += 1;
    return {
      ok: false,
      reason: 'no_vision_provider_configured',
      error: 'Aucun fournisseur configuré ne déclare la prise en charge de l’image; analyse visuelle non exécutée.',
      attempts: [],
    };
  }

  let failovers = 0;
  for (const cand of eligibleCandidates) {
    if (signal?.aborted) throw signal.reason ?? new Error('Requête annulée.');
    const modelsToTry = cand.provider.id === 'gemini'
      ? cand.modelList.slice(0, 4)
      : cand.provider.id === 'arena'
        ? cand.modelList.slice(0, 1)
        : cand.modelList.slice(0, 2);
    for (const model of modelsToTry) {
      const t0 = Date.now();
      try {
        let text = '';
        if (typeof customFetchImpl === 'function' && cand.provider.protocol === 'gemini-sdk') {
          const mockOut = await customFetchImpl({
            provider: cand.provider.id,
            model,
            systemInstruction,
            userPrompt,
            imageDataUrl,
          });
          text = typeof mockOut === 'string' ? mockOut : String(mockOut ?? '');
        } else if (cand.provider.protocol === 'gemini-sdk') {
          const sdkArgs = {
            apiKey: cand.effectiveKey,
            model,
            systemInstruction,
            userPrompt,
            imageDataUrl,
            expectJson,
            temperature,
            timeoutMs,
            signal,
          };
          if (!imageDataUrl) {
            // Primaire : endpoint Interactions (documenté par l'utilisateur),
            // repli : generateContent sur le même modèle si l'Interactions API échoue.
            try {
              text = await callGeminiInteractions({
                apiKey: cand.effectiveKey,
                model,
                systemInstruction,
                userPrompt,
                timeoutMs,
                signal,
              });
            } catch {
              text = await callGeminiSdk(sdkArgs);
            }
          } else {
            text = await callGeminiSdk(sdkArgs);
          }
        } else {
          const extraHeaders =
            cand.provider.id === 'openrouter'
              ? {
                  'HTTP-Referer': 'https://cinematics-industies.vercel.app',
                  'X-Title': 'SI-Spark Engineering Studio',
                }
              : {};
          text = await callOpenAiCompat({
            baseUrl: cand.baseUrl,
            apiKey: cand.effectiveKey,
            model,
            systemInstruction,
            userPrompt,
            imageDataUrl,
            expectJson: expectJson && cand.provider.supportsJson !== false,
            temperature,
            timeoutMs,
            extraHeaders,
            fetchImpl: typeof customFetchImpl === 'function' ? customFetchImpl : fetch,
            retryTransient: cand.provider.id !== 'arena',
            signal,
          });
        }

        const latencyMs = Date.now() - t0;
        recordProviderStat(cand.provider.id, 'ok', latencyMs, 200);
        usageMetrics.totalSuccess += 1;
        usageMetrics.totalFailovers += failovers;
        attempts.push({ provider: cand.provider.id, model, ok: true, latencyMs, keySource: cand.keySource });
        return {
          ok: true,
          text,
          provider: cand.provider.id,
          providerName: cand.provider.name,
          model,
          keySource: cand.keySource,
          latencyMs,
          failovers,
          attempts,
        };
      } catch (err) {
        const latencyMs = Date.now() - t0;
        const status = Number(err?.status || err?.code || 0);
        const safeMsg = sanitizeErrorMessage(err?.message || 'Erreur fournisseur');
        recordProviderStat(cand.provider.id, 'error', latencyMs, status);
        attempts.push({
          provider: cand.provider.id,
          model,
          ok: false,
          status,
          latencyMs,
          error: safeMsg,
        });
        failovers += 1;
        // Stop trying alternate models on same provider if credential itself is invalid (401)
        if (status === 401) break;
      }
    }
  }

  usageMetrics.totalErrors += 1;
  usageMetrics.totalFailovers += Math.max(0, failovers - 1);
  return {
    ok: false,
    reason: 'all_providers_failed',
    error: `Tous les fournisseurs IA configurés ont échoué (${attempts.map((a) => `${a.provider}/${a.model}: ${a.status || 'err'}`).join(' · ')}).`,
    attempts,
  };
}
