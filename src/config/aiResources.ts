/**
 * SI-STUDIO — Registre central des ressources IA (modèles) exposées par le site.
 *
 * Source de vérité unique pour le catalogue de modèles « ressources IA » affiché
 * dans le routeur SI-Spark et consommable par tous les ateliers (SysML Copilot,
 * analyse de mécanisme, SI-CAD, Spark). Les identifiants correspondent aux vrais
 * modèles routables via la passerelle multi-fournisseurs (`FREE_LLM_PROVIDERS`).
 *
 * Aucune clé API ici (R6) : le routage réel lit `process.env.*` côté serveur.
 */

export type AiCapability =
  | 'chat'
  | 'code'
  | 'vision'
  | 'reasoning'
  | 'long-context'
  | 'multimodal'
  | 'web-search'
  | 'fast';

export interface AiModelResource {
  /** Identifiant exact routé par le fournisseur (ex. `gemini-2.5-pro`). */
  id: string;
  /** Nom lisible. */
  label: string;
  /** id de fournisseur (cf. `FREE_LLM_PROVIDERS` / `STATIC_PROVIDER_CATALOG`). */
  provider: string;
  /** Capacités fonctionnelles. */
  capability: AiCapability[];
  /** Fenêtre de contexte en milliers de tokens (approximatif). */
  contextWindowK?: number;
  supportsJson: boolean;
  supportsVision: boolean;
  /** Disponible via un quota gratuit documenté. */
  free: boolean;
}

export const AI_RESOURCE_CAPABILITIES: { id: AiCapability; label: string }[] = [
  { id: 'chat', label: 'Conversation' },
  { id: 'code', label: 'Code' },
  { id: 'reasoning', label: 'Raisonnement' },
  { id: 'vision', label: 'Vision' },
  { id: 'multimodal', label: 'Multimodal' },
  { id: 'long-context', label: 'Long contexte' },
  { id: 'web-search', label: 'Web / recherche' },
  { id: 'fast', label: 'Ultra-rapide' },
];

export const AI_RESOURCES: AiModelResource[] = [
  // ---- Google Gemini ----
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', provider: 'gemini', capability: ['chat', 'code', 'vision', 'reasoning', 'multimodal', 'long-context'], contextWindowK: 1000, supportsJson: true, supportsVision: true, free: true },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', provider: 'gemini', capability: ['chat', 'code', 'vision', 'multimodal', 'fast'], contextWindowK: 1000, supportsJson: true, supportsVision: true, free: true },
  { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite', provider: 'gemini', capability: ['chat', 'fast'], contextWindowK: 1000, supportsJson: true, supportsVision: false, free: true },
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash', provider: 'gemini', capability: ['chat', 'code', 'vision', 'multimodal', 'fast'], contextWindowK: 1000, supportsJson: true, supportsVision: true, free: true },
  { id: 'gemini-2.0-flash-lite', label: 'Gemini 2.0 Flash-Lite', provider: 'gemini', capability: ['chat', 'fast'], contextWindowK: 1000, supportsJson: true, supportsVision: false, free: true },
  { id: 'gemini-1.5-pro', label: 'Gemini 1.5 Pro', provider: 'gemini', capability: ['chat', 'code', 'vision', 'long-context'], contextWindowK: 2000, supportsJson: true, supportsVision: true, free: true },
  { id: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash', provider: 'gemini', capability: ['chat', 'fast', 'long-context'], contextWindowK: 1000, supportsJson: true, supportsVision: true, free: true },

  // ---- OpenAI ----
  { id: 'gpt-4o', label: 'GPT-4o', provider: 'openai', capability: ['chat', 'code', 'vision', 'multimodal'], contextWindowK: 128, supportsJson: true, supportsVision: true, free: false },
  { id: 'gpt-4o-mini', label: 'GPT-4o-mini', provider: 'openai', capability: ['chat', 'code', 'vision', 'fast'], contextWindowK: 128, supportsJson: true, supportsVision: true, free: false },
  { id: 'gpt-4.1', label: 'GPT-4.1', provider: 'openai', capability: ['chat', 'code', 'vision', 'long-context'], contextWindowK: 1000, supportsJson: true, supportsVision: true, free: false },
  { id: 'gpt-4.1-mini', label: 'GPT-4.1-mini', provider: 'openai', capability: ['chat', 'code', 'fast'], contextWindowK: 1000, supportsJson: true, supportsVision: true, free: false },
  { id: 'o3-mini', label: 'OpenAI o3-mini', provider: 'openai', capability: ['reasoning', 'code'], contextWindowK: 200, supportsJson: true, supportsVision: false, free: false },
  { id: 'o4-mini', label: 'OpenAI o4-mini', provider: 'openai', capability: ['reasoning', 'code', 'vision'], contextWindowK: 200, supportsJson: true, supportsVision: true, free: false },

  // ---- Groq (LPU) ----
  { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B (Groq)', provider: 'groq', capability: ['chat', 'code', 'fast'], contextWindowK: 128, supportsJson: true, supportsVision: false, free: true },
  { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant (Groq)', provider: 'groq', capability: ['chat', 'fast'], contextWindowK: 128, supportsJson: true, supportsVision: false, free: true },
  { id: 'qwen-qwq-32b', label: 'Qwen QwQ-32B (Groq)', provider: 'groq', capability: ['reasoning', 'chat'], contextWindowK: 128, supportsJson: true, supportsVision: false, free: true },
  { id: 'deepseek-r1-distill-llama-70b', label: 'DeepSeek-R1-Distill 70B (Groq)', provider: 'groq', capability: ['reasoning', 'code'], contextWindowK: 128, supportsJson: true, supportsVision: false, free: true },

  // ---- Mistral ----
  { id: 'mistral-small-latest', label: 'Mistral Small', provider: 'mistral', capability: ['chat', 'code'], contextWindowK: 32, supportsJson: true, supportsVision: false, free: true },
  { id: 'mistral-large-latest', label: 'Mistral Large', provider: 'mistral', capability: ['chat', 'code', 'reasoning'], contextWindowK: 128, supportsJson: true, supportsVision: false, free: false },
  { id: 'ministral-8b', label: 'Ministral 8B', provider: 'mistral', capability: ['chat', 'fast'], contextWindowK: 128, supportsJson: true, supportsVision: false, free: true },

  // ---- DeepSeek ----
  { id: 'deepseek-chat', label: 'DeepSeek V3', provider: 'deepseek', capability: ['chat', 'code'], contextWindowK: 64, supportsJson: true, supportsVision: false, free: true },
  { id: 'deepseek-reasoner', label: 'DeepSeek R1', provider: 'deepseek', capability: ['reasoning', 'code'], contextWindowK: 64, supportsJson: true, supportsVision: false, free: true },

  // ---- xAI (Grok) ----
  { id: 'grok-3', label: 'Grok 3', provider: 'xai', capability: ['chat', 'code', 'vision', 'reasoning'], contextWindowK: 128, supportsJson: true, supportsVision: true, free: false },
  { id: 'grok-3-mini', label: 'Grok 3 Mini', provider: 'xai', capability: ['chat', 'reasoning', 'fast'], contextWindowK: 128, supportsJson: true, supportsVision: false, free: false },
  { id: 'grok-2', label: 'Grok 2', provider: 'xai', capability: ['chat', 'code', 'vision'], contextWindowK: 128, supportsJson: true, supportsVision: true, free: false },

  // ---- Perplexity ----
  { id: 'sonar', label: 'Sonar', provider: 'perplexity', capability: ['chat', 'web-search', 'fast'], contextWindowK: 128, supportsJson: true, supportsVision: false, free: false },
  { id: 'sonar-pro', label: 'Sonar Pro', provider: 'perplexity', capability: ['chat', 'web-search', 'long-context'], contextWindowK: 200, supportsJson: true, supportsVision: false, free: false },

  // ---- Anthropic (via OpenRouter) ----
  { id: 'anthropic/claude-3.7-sonnet', label: 'Claude 3.7 Sonnet', provider: 'openrouter', capability: ['chat', 'code', 'vision', 'reasoning', 'multimodal'], contextWindowK: 200, supportsJson: true, supportsVision: true, free: false },
  { id: 'anthropic/claude-3.5-sonnet', label: 'Claude 3.5 Sonnet', provider: 'openrouter', capability: ['chat', 'code', 'vision', 'reasoning'], contextWindowK: 200, supportsJson: true, supportsVision: true, free: false },
  { id: 'anthropic/claude-3-opus', label: 'Claude 3 Opus', provider: 'openrouter', capability: ['chat', 'code', 'reasoning', 'long-context'], contextWindowK: 200, supportsJson: true, supportsVision: false, free: false },

  // ---- Meta / Qwen via OpenRouter ----
  { id: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Llama 3.3 70B (free)', provider: 'openrouter', capability: ['chat', 'code', 'fast'], contextWindowK: 128, supportsJson: true, supportsVision: false, free: true },
  { id: 'qwen/qwen2.5-72b-instruct:free', label: 'Qwen2.5 72B (free)', provider: 'openrouter', capability: ['chat', 'code'], contextWindowK: 128, supportsJson: true, supportsVision: false, free: true },
  { id: 'google/gemma-3-27b-it:free', label: 'Gemma 3 27B (free)', provider: 'openrouter', capability: ['chat', 'code'], contextWindowK: 128, supportsJson: true, supportsVision: false, free: true },

  // ---- Hugging Face ----
  { id: 'Qwen/Qwen2.5-72B-Instruct', label: 'Qwen2.5 72B (HF)', provider: 'huggingface', capability: ['chat', 'code'], contextWindowK: 128, supportsJson: false, supportsVision: false, free: true },
  { id: 'meta-llama/Llama-3.3-70B-Instruct', label: 'Llama 3.3 70B (HF)', provider: 'huggingface', capability: ['chat', 'code'], contextWindowK: 128, supportsJson: false, supportsVision: false, free: true },

  // ---- NVIDIA NIM ----
  { id: 'meta/llama-3.3-70b-instruct', label: 'Llama 3.3 70B (NIM)', provider: 'nvidia', capability: ['chat', 'code'], contextWindowK: 128, supportsJson: true, supportsVision: false, free: true },
  { id: 'mistralai/mistral-small-24b-instruct', label: 'Mistral Small 24B (NIM)', provider: 'nvidia', capability: ['chat', 'code'], contextWindowK: 32, supportsJson: true, supportsVision: false, free: true },
];

export function groupResourcesByCapability(): Record<string, AiModelResource[]> {
  const out: Record<string, AiModelResource[]> = {};
  for (const r of AI_RESOURCES) {
    for (const cap of r.capability) {
      (out[cap] ||= []).push(r);
    }
  }
  return out;
}

/** Modèles recommandés par usage (sélection rapide pour les ateliers). */
export const AI_RESOURCE_RECOMMENDED: Record<string, string> = {
  'sysml-copilot': 'gemini-2.5-pro',
  'mechanism-analysis': 'gemini-2.5-flash',
  'si-cad': 'gemini-2.5-pro',
  'spark-chat': 'gemini-2.5-flash',
  reasoning: 'deepseek-reasoner',
  vision: 'gemini-2.5-pro',
  web: 'sonar-pro',
  fast: 'groq-llama-3.3-70b',
};
