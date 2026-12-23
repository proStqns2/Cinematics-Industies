/**
 * SI-Spark V8 — Client Multi-Provider FreeLLMAPI Gateway & Encrypted Token Vault
 * Inspired by https://github.com/tashfeenahmed/freellmapi
 *
 * - Queries real server-side configured providers (`GET /api/v1/llm/providers`, zero secret exposure).
 * - Allows optional BYOK free-tier API tokens stored AES-GCM encrypted locally OR
 *   recommended server-side Vercel env vars (`GEMINI_API_KEY`, `GROQ_API_KEY`, etc.).
 * - Routes structured completions via `POST /api/v1/llm/route` with automatic multi-provider failover.
 */

export interface FreeLlmProviderInfo {
  id: string;
  name: string;
  protocol: 'gemini-sdk' | 'openai-compat';
  envKey: string;
  baseUrl: string;
  defaultModel: string;
  fallbackModels: string[];
  /** Full list of real models exposed for this provider (AI resources catalog). */
  models?: string[];
  freeQuotaNote: string;
  signupUrl: string;
  supportsJson: boolean;
  supportsVision: boolean;
  priority: number;
  serverConfigured: boolean;
}

export interface FreeLlmProvidersSnapshot {
  configuredCount: number;
  totalProviders: number;
  activeGeminiModel: string;
  referenceRepo: string;
  providers: FreeLlmProviderInfo[];
  serverReachable: boolean;
  serverError?: string;
}

export interface FreeLlmRouteResult {
  ok: boolean;
  text?: string;
  provider?: string;
  providerName?: string;
  model?: string;
  keySource?: 'server-env' | 'byok-header' | 'none';
  latencyMs?: number;
  failovers?: number;
  error?: string;
  reason?: string;
}

export const PROVIDER_HEADER_MAP: Record<string, string> = {
  arena: 'x-arena-key',
  gemini: 'x-gemini-key',
  openai: 'x-openai-key',
  groq: 'x-groq-key',
  openrouter: 'x-openrouter-key',
  cerebras: 'x-cerebras-key',
  sambanova: 'x-sambanova-key',
  mistral: 'x-mistral-key',
  github: 'x-github-models-token',
  huggingface: 'x-hf-token',
  nvidia: 'x-nvidia-key',
  together: 'x-together-key',
  fireworks: 'x-fireworks-key',
  cohere: 'x-cohere-key',
  deepseek: 'x-deepseek-key',
  freellmapi: 'x-freellmapi-key',
  freellmapiBaseUrl: 'x-freellmapi-base-url',
};

const VAULT_KEY = 'si_spark_freellm_vault_enc_v1';
const SALT_KEY = 'si_spark_freellm_salt_v1';
const PREF_KEY = 'si_spark_freellm_pref_v1';

export const STATIC_PROVIDER_CATALOG: FreeLlmProviderInfo[] = [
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
    supportsVision: false,
    priority: 2,
    serverConfigured: false,
  },
  {
    id: 'gemini',
    name: 'Google Gemini (AI Studio)',
    protocol: 'gemini-sdk',
    envKey: 'GEMINI_API_KEY',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-4-hydrogen',
    fallbackModels: ['gemini-4-hydrogen', 'gemini-4-argon', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'],
    freeQuotaNote: 'Free tier Google AI Studio (Vision + Texte + JSON)',
    signupUrl: 'https://aistudio.google.com/apikey',
    supportsJson: true,
    supportsVision: true,
    priority: 1,
    serverConfigured: false,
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
    serverConfigured: false,
  },
  {
    id: 'freellmapi',
    name: 'FreeLLMAPI Unified Router (/v1)',
    protocol: 'openai-compat',
    envKey: 'FREELMMAPI_API_KEY',
    baseUrl: 'http://127.0.0.1:3000/v1',
    defaultModel: 'auto',
    fallbackModels: ['auto', 'free/best'],
    freeQuotaNote: '87 fournisseurs gratuits derrière un seul /v1 (auto-hébergé)',
    signupUrl: 'https://github.com/tashfeenahmed/freellmapi',
    supportsJson: true,
    supportsVision: false,
    priority: 2,
    serverConfigured: false,
  },
  {
    id: 'groq',
    name: 'Groq Cloud (LPU)',
    protocol: 'openai-compat',
    envKey: 'GROQ_API_KEY',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    fallbackModels: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
    freeQuotaNote: 'Inférence LPU ultra-rapide (quota gratuit quotidien)',
    signupUrl: 'https://console.groq.com/keys',
    supportsJson: true,
    supportsVision: false,
    priority: 3,
    serverConfigured: false,
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (:free)',
    protocol: 'openai-compat',
    envKey: 'OPENROUTER_API_KEY',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    fallbackModels: ['meta-llama/llama-3.3-70b-instruct:free', 'google/gemma-3-27b-it:free'],
    freeQuotaNote: 'Modèles communautaires gratuits (:free)',
    signupUrl: 'https://openrouter.ai/keys',
    // OpenRouter supports multimodal models; actual image support depends on the selected model.
    supportsJson: true,
    supportsVision: true,
    priority: 4,
    serverConfigured: false,
  },
  {
    id: 'cerebras',
    name: 'Cerebras Inference',
    protocol: 'openai-compat',
    envKey: 'CEREBRAS_API_KEY',
    baseUrl: 'https://api.cerebras.ai/v1',
    defaultModel: 'llama-3.3-70b',
    fallbackModels: ['llama-3.3-70b', 'llama3.1-8b'],
    freeQuotaNote: 'Quota développeur gratuit haute vitesse',
    signupUrl: 'https://cloud.cerebras.ai/',
    supportsJson: true,
    supportsVision: false,
    priority: 5,
    serverConfigured: false,
  },
  {
    id: 'sambanova',
    name: 'SambaNova Cloud',
    protocol: 'openai-compat',
    envKey: 'SAMBANOVA_API_KEY',
    baseUrl: 'https://api.sambanova.ai/v1',
    defaultModel: 'Meta-Llama-3.3-70B-Instruct',
    fallbackModels: ['Meta-Llama-3.3-70B-Instruct'],
    freeQuotaNote: 'Palier gratuit développeur',
    signupUrl: 'https://cloud.sambanova.ai/apis',
    supportsJson: true,
    supportsVision: false,
    priority: 6,
    serverConfigured: false,
  },
  {
    id: 'mistral',
    name: 'Mistral La Plateforme',
    protocol: 'openai-compat',
    envKey: 'MISTRAL_API_KEY',
    baseUrl: 'https://api.mistral.ai/v1',
    defaultModel: 'mistral-small-latest',
    fallbackModels: ['mistral-small-latest', 'open-mistral-nemo'],
    freeQuotaNote: 'Plan Expérimentation gratuit',
    signupUrl: 'https://console.mistral.ai/api-keys/',
    supportsJson: true,
    supportsVision: false,
    priority: 7,
    serverConfigured: false,
  },
  {
    id: 'github',
    name: 'GitHub Models',
    protocol: 'openai-compat',
    envKey: 'GITHUB_MODELS_TOKEN',
    baseUrl: 'https://models.inference.ai.azure.com',
    defaultModel: 'gpt-4o-mini',
    fallbackModels: ['gpt-4o-mini'],
    freeQuotaNote: 'Prototypage gratuit via GitHub PAT',
    signupUrl: 'https://github.com/marketplace/models',
    supportsJson: true,
    supportsVision: false,
    priority: 8,
    serverConfigured: false,
  },
  {
    id: 'huggingface',
    name: 'Hugging Face Router',
    protocol: 'openai-compat',
    envKey: 'HF_TOKEN',
    baseUrl: 'https://router.huggingface.co/v1',
    defaultModel: 'Qwen/Qwen2.5-72B-Instruct',
    fallbackModels: ['Qwen/Qwen2.5-72B-Instruct'],
    freeQuotaNote: 'Crédits d’inférence mensuels gratuits',
    signupUrl: 'https://huggingface.co/settings/tokens',
    supportsJson: false,
    supportsVision: false,
    priority: 9,
    serverConfigured: false,
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM API',
    protocol: 'openai-compat',
    envKey: 'NVIDIA_API_KEY',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'meta/llama-3.3-70b-instruct',
    fallbackModels: ['meta/llama-3.3-70b-instruct'],
    freeQuotaNote: 'Crédits gratuits build.nvidia.com',
    signupUrl: 'https://build.nvidia.com/',
    supportsJson: true,
    supportsVision: false,
    priority: 10,
    serverConfigured: false,
  },
  {
    id: 'together',
    name: 'Together AI',
    protocol: 'openai-compat',
    envKey: 'TOGETHER_API_KEY',
    baseUrl: 'https://api.together.xyz/v1',
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo-Free',
    fallbackModels: ['meta-llama/Llama-3.3-70B-Instruct-Turbo-Free'],
    freeQuotaNote: 'Endpoints serverless gratuits / essai',
    signupUrl: 'https://api.together.xyz/settings/api-keys',
    supportsJson: true,
    supportsVision: false,
    priority: 11,
    serverConfigured: false,
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    protocol: 'openai-compat',
    envKey: 'FIREWORKS_API_KEY',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    defaultModel: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
    fallbackModels: ['accounts/fireworks/models/llama-v3p3-70b-instruct'],
    freeQuotaNote: 'Crédits de démarrage développeur',
    signupUrl: 'https://fireworks.ai/account/api-keys',
    supportsJson: true,
    supportsVision: false,
    priority: 12,
    serverConfigured: false,
  },
  {
    id: 'cohere',
    name: 'Cohere Compat v1',
    protocol: 'openai-compat',
    envKey: 'COHERE_API_KEY',
    baseUrl: 'https://api.cohere.ai/compatibility/v1',
    defaultModel: 'command-r-plus',
    fallbackModels: ['command-r-plus'],
    freeQuotaNote: 'Clé d’essai gratuite (non commerciale)',
    signupUrl: 'https://dashboard.cohere.com/api-keys',
    supportsJson: true,
    supportsVision: false,
    priority: 13,
    serverConfigured: false,
  },
  {
    id: 'deepseek',
    name: 'DeepSeek OpenAI-Compat',
    protocol: 'openai-compat',
    envKey: 'DEEPSEEK_API_KEY',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    fallbackModels: ['deepseek-chat'],
    freeQuotaNote: 'API compatible OpenAI',
    signupUrl: 'https://platform.deepseek.com/api_keys',
    supportsJson: true,
    supportsVision: false,
    priority: 14,
    serverConfigured: false,
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    protocol: 'openai-compat',
    envKey: 'XAI_API_KEY',
    baseUrl: 'https://api.x.ai/v1',
    defaultModel: 'grok-3',
    fallbackModels: ['grok-3', 'grok-3-mini', 'grok-2'],
    models: ['grok-3', 'grok-3-mini', 'grok-2'],
    freeQuotaNote: 'Clé BYOK · facturation selon le compte xAI',
    signupUrl: 'https://console.x.ai/',
    supportsJson: true,
    supportsVision: true,
    priority: 15,
    serverConfigured: false,
  },
  {
    id: 'perplexity',
    name: 'Perplexity Sonar',
    protocol: 'openai-compat',
    envKey: 'PERPLEXITY_API_KEY',
    baseUrl: 'https://api.perplexity.ai',
    defaultModel: 'sonar',
    fallbackModels: ['sonar', 'sonar-pro'],
    models: ['sonar', 'sonar-pro'],
    freeQuotaNote: 'Recherche web temps réel · clé BYOK',
    signupUrl: 'https://www.perplexity.ai/settings/api',
    supportsJson: true,
    supportsVision: false,
    priority: 16,
    serverConfigured: false,
  },
];

async function deriveVaultKey(): Promise<CryptoKey | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
  let saltB64 = window.localStorage.getItem(SALT_KEY);
  let salt: Uint8Array;
  if (!saltB64) {
    salt = window.crypto.getRandomValues(new Uint8Array(16));
    saltB64 = btoa(String.fromCharCode(...salt));
    window.localStorage.setItem(SALT_KEY, saltB64);
  } else {
    salt = Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0));
  }
  const fp = `${window.location.origin}|si-spark-freellm-v8|${navigator.language}`;
  const base = await window.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(fp),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return window.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 120_000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * In-memory runtime token cache (cleared on tab reload unless persisted encrypted via saveByokProviderTokens).
 */
export async function saveByokProviderTokens(tokens: Record<string, string>): Promise<void> {
  if (typeof window === 'undefined') return;
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(tokens)) {
    if (typeof v === 'string' && v.trim()) clean[k] = v.trim();
  }
  if (Object.keys(clean).length === 0) {
    window.sessionStorage.removeItem(VAULT_KEY);
    window.localStorage.removeItem(VAULT_KEY);
    return;
  }
  const key = await deriveVaultKey();
  const payload = JSON.stringify(clean);
  if (!key) {
    // Only keep in volatile sessionStorage when WebCrypto subtle is unavailable
    window.sessionStorage.setItem(VAULT_KEY, payload);
    return;
  }
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const ct = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    new TextEncoder().encode(payload)
  );
  const packed = `${btoa(String.fromCharCode(...iv))}.${btoa(
    String.fromCharCode(...new Uint8Array(ct))
  )}`;
  // Stored encrypted in sessionStorage (zero plaintext API key in localStorage)
  window.sessionStorage.setItem(VAULT_KEY, packed);
}

export async function loadByokProviderTokens(): Promise<Record<string, string>> {
  if (typeof window === 'undefined') return {};
  const packed = window.sessionStorage.getItem(VAULT_KEY);
  if (!packed) return {};
  const key = await deriveVaultKey();
  if (!key) {
    try {
      return JSON.parse(packed) as Record<string, string>;
    } catch {
      return {};
    }
  }
  const parts = packed.split('.');
  if (parts.length !== 2) return {};
  try {
    const iv = Uint8Array.from(atob(parts[0]), (c) => c.charCodeAt(0));
    const ct = Uint8Array.from(atob(parts[1]), (c) => c.charCodeAt(0));
    const plain = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ct as BufferSource
    );
    const parsed = JSON.parse(new TextDecoder().decode(plain)) as Record<string, string>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function purgeByokProviderTokens(): void {
  if (typeof window === 'undefined') return;
  window.sessionStorage.removeItem(VAULT_KEY);
  window.localStorage.removeItem(VAULT_KEY);
}

export function savePreferredProvider(providerId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREF_KEY, providerId || 'auto');
  } catch {
    // ignore
  }
}

export function loadPreferredProvider(): string {
  if (typeof window === 'undefined') return 'auto';
  try {
    return window.localStorage.getItem(PREF_KEY) || 'auto';
  } catch {
    return 'auto';
  }
}

export async function buildTransientProviderHeaders(
  extraGeminiKey?: string
): Promise<Record<string, string>> {
  const tokens = await loadByokProviderTokens();
  const headers: Record<string, string> = {};
  for (const [id, val] of Object.entries(tokens)) {
    const h = PROVIDER_HEADER_MAP[id];
    if (h && val.trim()) headers[h] = val.trim();
  }
  if (extraGeminiKey && extraGeminiKey.trim() && !headers['x-gemini-key']) {
    headers['x-gemini-key'] = extraGeminiKey.trim();
  }
  return headers;
}

export async function fetchServerLlmProviders(): Promise<FreeLlmProvidersSnapshot> {
  try {
    const res = await fetch('/api/v1/llm/providers', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as FreeLlmProvidersSnapshot & { ok: boolean };
    if (data?.ok && Array.isArray(data.providers)) {
      return {
        configuredCount: data.configuredCount ?? 0,
        totalProviders: data.totalProviders ?? data.providers.length,
        activeGeminiModel: data.activeGeminiModel || 'gemini-4-hydrogen',
        referenceRepo: data.referenceRepo || 'https://github.com/tashfeenahmed/freellmapi',
        providers: data.providers,
        serverReachable: true,
      };
    }
    return {
      configuredCount: 0,
      totalProviders: STATIC_PROVIDER_CATALOG.length,
      activeGeminiModel: 'gemini-4-hydrogen',
      referenceRepo: 'https://github.com/tashfeenahmed/freellmapi',
      providers: STATIC_PROVIDER_CATALOG,
      serverReachable: false,
      serverError: 'API IA accessible mais réponse fournisseur invalide.',
    };
  } catch (error) {
    const serverError = error instanceof Error && error.message.startsWith('HTTP ')
      ? `API IA indisponible (${error.message}).`
      : 'API IA injoignable; catalogue statique affiché, aucun fournisseur serveur confirmé.';
    return {
      configuredCount: 0,
      totalProviders: STATIC_PROVIDER_CATALOG.length,
      activeGeminiModel: 'gemini-4-hydrogen',
      referenceRepo: 'https://github.com/tashfeenahmed/freellmapi',
      providers: STATIC_PROVIDER_CATALOG,
      serverReachable: false,
      serverError,
    };
  }
}

export async function callServerMultiProviderLlm(opts: {
  systemInstruction: string;
  userPrompt: string;
  expectJson?: boolean;
  temperature?: number;
  preferredProvider?: string;
  preferredModel?: string;
  extraGeminiKey?: string;
  signal?: AbortSignal;
}): Promise<FreeLlmRouteResult> {
  const byokHeaders = await buildTransientProviderHeaders(opts.extraGeminiKey);
  try {
    const res = await fetch('/api/v1/llm/route', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...byokHeaders,
      },
      body: JSON.stringify({
        systemInstruction: opts.systemInstruction,
        userPrompt: opts.userPrompt,
        expectJson: opts.expectJson ?? true,
        temperature: opts.temperature,
        preferredProvider: opts.preferredProvider || loadPreferredProvider() || 'auto',
        preferredModel: opts.preferredModel || '',
      }),
      signal: opts.signal,
    });
    const data = (await res.json()) as FreeLlmRouteResult;
    return data;
  } catch (err) {
    return {
      ok: false,
      reason: 'network_error',
      error: err instanceof Error ? err.message : 'Erreur réseau passerelle FreeLLM.',
    };
  }
}
