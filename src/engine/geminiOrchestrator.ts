import { callServerMultiProviderLlm } from './freeLlmGateway';
import type {
  AmbiguityFlag,
  AxisName,
  GeminiConfig,
  IngestedPayload,
  JointType,
  KinematicJoint,
  MechaProject,
  SolidClass,
  SysMLBddBlock,
  SysMLBddRelation,
  SysMLIbdModel,
  SysMLRequirement,
  TelemetryAgent,
  TelemetryLevel,
  VisionDetection,
} from '../types/mecha';
import {
  buildJointWithType,
  computeMechanicalAnalysis,
  JOINT_CATALOG,
  SOLID_PALETTE,
} from '../utils/mechanicalCalc';
import { burnAnnotationsOnImage, stripDataUrlPrefix } from './mediaPipeline';
import { burnTrackedTrajectoriesOnFrame, EVENT_TAG_LABELS } from './videoTracker';

export interface TelemetryEmitter {
  (agent: TelemetryAgent, level: TelemetryLevel, message: string, detail?: string): void;
}

export interface PipelineCallbacks {
  onLog: TelemetryEmitter;
  onStep: (stepIndex: number, label: string, pct: number) => void;
}

export interface ApiTestResult {
  ok: boolean;
  latencyMs: number;
  resolvedSurface: 'ai-studio' | 'vertex-express' | 'custom';
  message: string;
  availableModels?: string[];
  statusCode?: number;
}

export const RECOMMENDED_MODELS = [
  {
    id: 'gemini-4-hydrogen',
    mode: 'flash' as const,
    label: 'Gemini 4 Hydrogen',
    badge: 'RECOMMANDÉ',
    desc: 'Modèle courant Google — texte + vision + JSON structuré (Interactions API)',
  },
  {
    id: 'gemini-2.5-flash',
    mode: 'flash' as const,
    label: 'Gemini 2.5 Flash (Universel)',
    badge: 'STABLE',
    desc: 'Auto-routé sur Google AI Studio — compatibilité maximale texte + vision',
  },
  {
    id: 'gemini-3.5-flash-lite',
    mode: 'lite' as const,
    label: 'Gemini 3.5 Flash-Lite',
    badge: 'ÉCLAIR',
    desc: 'Ultra-rapide & multimodal — remplaçant officiel 2.5 Flash',
  },
  {
    id: 'gemini-2.5-flash-lite',
    mode: 'lite' as const,
    label: 'Gemini 2.5 Flash-Lite (Stable)',
    badge: 'STABLE',
    desc: 'Modèle stable haute vitesse & quota généreux',
  },
  {
    id: 'gemini-4-argon',
    mode: 'pro' as const,
    label: 'Gemini 4 Argon (Pro)',
    badge: 'RAISONNEMENT',
    desc: 'Raisonnement approfondi sur mécanismes multi-boucles complexes',
  },
  {
    id: 'gemini-2.5-pro',
    mode: 'pro' as const,
    label: 'Gemini 2.5 Pro',
    badge: 'PRO',
    desc: 'Haute précision JSON structuré & SysML',
  },
];

export const MODEL_FALLBACK_CHAIN = [
  'gemini-4-hydrogen',
  'gemini-4-argon',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite',
];

/** Normalizes unavailable or legacy model IDs to a working candidate list */
export function buildCandidateModels(requested: string): string[] {
  const clean = (requested || '').replace(/^models\//, '').trim();
  const list: string[] = [];
  if (clean && clean !== 'gemini-3.8-flash') list.push(clean);
  for (const m of MODEL_FALLBACK_CHAIN) {
    if (!list.includes(m)) list.push(m);
  }
  return list;
}

type ContentPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

function buildGenerateUrl(
  surface: 'ai-studio' | 'vertex-express' | 'custom',
  model: string,
  apiKey: string,
  customBaseUrl?: string
): { url: string; headers: Record<string, string> } {
  const cleanModel = model.replace(/^models\//, '').trim();
  const encodedKey = encodeURIComponent(apiKey.trim());

  if (surface === 'vertex-express') {
    return {
      url: `https://aiplatform.googleapis.com/v1beta1/publishers/google/models/${cleanModel}:generateContent?key=${encodedKey}`,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey.trim(),
      },
    };
  }
  if (surface === 'custom' && customBaseUrl?.trim()) {
    const base = customBaseUrl.trim().replace(/\/+$/, '');
    const isVertexStyle = base.includes('aiplatform.googleapis.com');
    const path = isVertexStyle
      ? `${base}/publishers/google/models/${cleanModel}:generateContent?key=${encodedKey}`
      : `${base}/models/${cleanModel}:generateContent?key=${encodedKey}`;
    return {
      url: path,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey.trim(),
      },
    };
  }
  // Google AI Studio default
  return {
    url: `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent`,
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey.trim(),
    },
  };
}

function extractTextFromGeminiResponse(json: unknown): string {
  const data = json as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string; thought?: boolean }> };
      finishReason?: string;
    }>;
    error?: { message?: string; code?: number };
  };
  if (data?.error?.message) {
    throw new Error(data.error.message);
  }
  const parts = data?.candidates?.[0]?.content?.parts || [];
  // Prefer non-thought text parts if reasoning tokens are present
  const nonThought = parts.filter((p) => p.text && !p.thought).map((p) => p.text!);
  if (nonThought.length > 0) return nonThought.join('\n').trim();
  const anyText = parts.filter((p) => p.text).map((p) => p.text!);
  if (anyText.length > 0) return anyText.join('\n').trim();
  throw new Error(
    `Réponse Gemini vide (finishReason=${data?.candidates?.[0]?.finishReason ?? 'inconnu'}).`
  );
}

function parseJsonRobust<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Attempt extracting outermost JSON object
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first >= 0 && last > first) {
      return JSON.parse(cleaned.slice(first, last + 1)) as T;
    }
    throw new Error('JSON structuré invalide retourné par Gemini.');
  }
}

/** Calls Gemini generateContent with smart AI Studio / Vertex AI Express fallback & exponential backoff retries */
export async function callGeminiStructured<T>(
  config: GeminiConfig,
  systemInstruction: string,
  parts: ContentPart[],
  responseSchema?: Record<string, unknown>,
  onLog?: TelemetryEmitter
): Promise<{ data: T; resolvedSurface: 'ai-studio' | 'vertex-express' | 'custom' }> {
  const apiKey = config.apiKey.trim();
  const hasBinaryPart = parts.some((p) => 'inlineData' in p);
  const joinedTextPrompt = parts
    .map((p) => ('text' in p ? p.text : ''))
    .filter(Boolean)
    .join('\n\n');

  // If no browser Gemini key is set, transparently attempt the server-side
  // multi-provider gateway (Vercel GEMINI_API_KEY, FreeLLMAPI /v1, or BYOK session tokens)
  if (!apiKey) {
    if (!hasBinaryPart && joinedTextPrompt.trim()) {
      onLog?.(
        'SYSTEM',
        'info',
        'Aucune clé Gemini locale — tentative via passerelle serveur multi-fournisseurs (FreeLLMAPI / Gemini env)…'
      );
      const routed = await callServerMultiProviderLlm({
        systemInstruction,
        userPrompt: joinedTextPrompt,
        expectJson: true,
        preferredModel: config.model,
      });
      if (routed.ok && routed.text) {
        onLog?.(
          'SYSTEM',
          'success',
          `Réponse structurée via ${routed.providerName || routed.provider} (${routed.model}, ${routed.latencyMs ?? 0} ms).`
        );
        return { data: parseJsonRobust<T>(routed.text), resolvedSurface: 'custom' };
      }
    }
    throw new Error(
      'Aucune clé API configurée. Ajoutez GEMINI_API_KEY côté serveur ou configurez un fournisseur gratuit dans Doom Spark → API Router.'
    );
  }

  const candidateSurfaces: Array<'ai-studio' | 'vertex-express' | 'custom'> =
    config.surface === 'auto'
      ? config.resolvedSurface === 'vertex-express'
        ? ['vertex-express', 'ai-studio']
        : ['ai-studio', 'vertex-express']
      : [config.surface];

  const candidateModels = buildCandidateModels(config.model);

  let lastError: Error = new Error('Échec d’appel Gemini inconnu.');
  const maxRetries = Math.max(0, Math.min(3, config.maxRetries));

  for (const surface of candidateSurfaces) {
    let surfaceDenied = false;
    for (const modelId of candidateModels) {
      if (surfaceDenied) break;
      const body: Record<string, unknown> = {
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          responseMimeType: 'application/json',
          ...(modelId.startsWith('gemini-3.5') || modelId.startsWith('gemini-4')
            ? {}
            : { temperature: config.temperature }),
          ...(responseSchema ? { responseSchema } : {}),
        },
      };

      const { url, headers } = buildGenerateUrl(surface, modelId, apiKey, config.customBaseUrl);
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          const res = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
          });

          if (res.ok) {
            const json = await res.json();
            const text = extractTextFromGeminiResponse(json);
            const parsed = parseJsonRobust<T>(text);
            if (modelId !== config.model) {
              onLog?.('SYSTEM', 'info', `Modèle auto-basculé avec succès sur ${modelId} (${surface}).`);
            }
            return { data: parsed, resolvedSurface: surface };
          }

          const errText = await res.text();
          let errMsg = `HTTP ${res.status}`;
          try {
            const parsedErr = JSON.parse(errText) as { error?: { message?: string } };
            if (parsedErr.error?.message) errMsg += ` — ${parsedErr.error.message}`;
          } catch {
            if (errText) errMsg += ` — ${errText.slice(0, 180)}`;
          }
          lastError = new Error(`[${surface} · ${modelId}] ${errMsg}`);

          // 401/403 in auto mode -> try alternate surface
          if ((res.status === 401 || res.status === 403) && candidateSurfaces.length > 1) {
            onLog?.(
              'SYSTEM',
              'warn',
              `Surface ${surface} refusée (${res.status}) — bascule automatique vers la surface alternative…`
            );
            surfaceDenied = true;
            break;
          }

          // 404 model not found / unsupported -> immediately try next fallback model!
          if (res.status === 404) {
            onLog?.('SYSTEM', 'warn', `Modèle ${modelId} indisponible (404) — essai du modèle suivant…`);
            break;
          }

          // 400 Invalid Argument -> strip responseSchema & sampling params and retry once
          if (res.status === 400 && attempt === 0) {
            const gc = body.generationConfig as Record<string, unknown>;
            const hadStrict = Boolean(gc.responseSchema || gc.temperature !== undefined);
            delete gc.responseSchema;
            delete gc.temperature;
            if (hadStrict) {
              onLog?.('SYSTEM', 'warn', `Adaptation des paramètres JSON pour ${modelId}…`);
              continue;
            }
            break;
          }

          // 429 quota or 5xx transient -> brief backoff then try next model if exhausted
          if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
            const delay = 600 * Math.pow(2, attempt);
            onLog?.('SYSTEM', 'warn', `Temporisation (${res.status} sur ${modelId}), nouvelle tentative dans ${delay} ms…`);
            await new Promise((r) => setTimeout(r, delay));
            continue;
          }
          break;
        } catch (err) {
          lastError = err instanceof Error ? err : new Error(String(err));
          if (attempt < maxRetries && !lastError.message.includes('HTTP 40')) {
            const delay = 500 * Math.pow(2, attempt);
            await new Promise((r) => setTimeout(r, delay));
            continue;
          }
          break;
        }
      }
    }
  }
  // Automatic multi-provider failover (FreeLLMAPI / Groq / OpenRouter / Cerebras / etc.) on text calls
  if (!hasBinaryPart && joinedTextPrompt.trim()) {
    onLog?.(
      'SYSTEM',
      'warn',
      'Cascade Gemini directe épuisée — bascule automatique vers le routeur FreeLLMAPI (/api/v1/llm/route)…'
    );
    const routed = await callServerMultiProviderLlm({
      systemInstruction,
      userPrompt: joinedTextPrompt,
      expectJson: true,
    });
    if (routed.ok && routed.text) {
      onLog?.(
        'SYSTEM',
        'success',
        `Failover réussi via ${routed.providerName || routed.provider} (${routed.model}).`
      );
      return { data: parseJsonRobust<T>(routed.text), resolvedSurface: 'custom' };
    }
  }
  throw lastError;
}

/** Live connectivity & surface auto-detection test button in Gemini Command Panel */
export async function testGeminiConnection(config: GeminiConfig): Promise<ApiTestResult> {
  const start = performance.now();
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    return {
      ok: false,
      latencyMs: 0,
      resolvedSurface: 'ai-studio',
      message: 'Veuillez saisir une clé API Gemini avant de tester la liaison.',
    };
  }

  const candidateSurfaces: Array<'ai-studio' | 'vertex-express' | 'custom'> =
    config.surface === 'auto' ? ['ai-studio', 'vertex-express'] : [config.surface];

  let lastStatus = 0;
  let lastErr = '';

  for (const surface of candidateSurfaces) {
    const { url, headers } = buildGenerateUrl(surface, config.model, apiKey, config.customBaseUrl);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Réponds uniquement OK.' }] }],
          generationConfig: { maxOutputTokens: 16, temperature: 0 },
        }),
      });
      lastStatus = res.status;
      if (res.ok) {
        const latencyMs = Math.round(performance.now() - start);
        let availableModels: string[] | undefined;
        if (surface === 'ai-studio') {
          try {
            const listRes = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models?pageSize=30`,
              { headers: { 'x-goog-api-key': apiKey.trim() } }
            );
            if (listRes.ok) {
              const listJson = (await listRes.json()) as {
                models?: Array<{ name: string; supportedGenerationMethods?: string[] }>;
              };
              availableModels = (listJson.models || [])
                .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
                .map((m) => m.name.replace(/^models\//, ''))
                .filter((id) => id.includes('gemini'))
                .slice(0, 14);
            }
          } catch {
            // Optional list fetch
          }
        }
        return {
          ok: true,
          latencyMs,
          resolvedSurface: surface,
          availableModels,
          statusCode: res.status,
          message: `Liaison opérationnelle via ${
            surface === 'vertex-express'
              ? 'Vertex AI Express'
              : surface === 'custom'
              ? 'Proxy personnalisé'
              : 'Google AI Studio'
          } (${config.model}) en ${latencyMs} ms.`,
        };
      }
      const txt = await res.text();
      try {
        const j = JSON.parse(txt) as { error?: { message?: string } };
        lastErr = j.error?.message || txt.slice(0, 160);
      } catch {
        lastErr = txt.slice(0, 160);
      }
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }

  const latencyMs = Math.round(performance.now() - start);
  let hint = '';
  if (lastStatus === 403 || lastStatus === 401) {
    hint =
      apiKey.startsWith('AQ.')
        ? ' Conseil : les clés préfixées "AQ." existent pour AI Studio ET Vertex AI Express — vérifiez les droits du projet ou basculez le sélecteur de surface.'
        : ' Conseil : vérifiez que la clé API est active et autorisée pour l’API Gemini.';
  } else if (lastStatus === 404) {
    hint = ` Conseil : le modèle "${config.model}" n’est peut-être pas activé sur votre compte — essayez gemini-4-hydrogen, gemini-4-argon ou un ID personnalisé.`;
  }
  return {
    ok: false,
    latencyMs,
    resolvedSurface: candidateSurfaces[0],
    statusCode: lastStatus || undefined,
    message: `Échec (${lastStatus || 'réseau'}) : ${lastErr}.${hint}`,
  };
}

/* ============================================================================
 * STRICT JSON SCHEMAS FOR THE 4-AGENT PIPELINE
 * ========================================================================== */
const AGENT1_VISION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    systemName: { type: 'STRING' },
    subtitle: { type: 'STRING' },
    domain: { type: 'STRING' },
    sourceClarity: { type: 'INTEGER' },
    motionObserved: { type: 'STRING' },
    detections: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          partName: { type: 'STRING' },
          category: { type: 'STRING' },
          suggestedSolidId: { type: 'STRING' },
          confidence: { type: 'INTEGER' },
          notes: { type: 'STRING' },
        },
        required: ['partName', 'category', 'suggestedSolidId', 'confidence', 'notes'],
      },
    },
  },
  required: ['systemName', 'subtitle', 'domain', 'sourceClarity', 'detections'],
};

const AGENT2_KINEMATICS_SCHEMA = {
  type: 'OBJECT',
  properties: {
    mu: { type: 'INTEGER' },
    mi: { type: 'INTEGER' },
    pedagogicalNotes: { type: 'STRING' },
    loopExplanations: { type: 'ARRAY', items: { type: 'STRING' } },
    inputParam: {
      type: 'OBJECT',
      properties: {
        label: { type: 'STRING' },
        symbol: { type: 'STRING' },
        unit: { type: 'STRING' },
        min: { type: 'NUMBER' },
        max: { type: 'NUMBER' },
        defaultValue: { type: 'NUMBER' },
        drivenJointId: { type: 'STRING' },
      },
      required: ['label', 'symbol', 'unit', 'min', 'max', 'defaultValue'],
    },
    solids: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          name: { type: 'STRING' },
          shortName: { type: 'STRING' },
          isGround: { type: 'BOOLEAN' },
          material: { type: 'STRING' },
          massKg: { type: 'NUMBER' },
          parts: { type: 'ARRAY', items: { type: 'STRING' } },
          role: { type: 'STRING' },
        },
        required: ['id', 'name', 'shortName', 'isGround', 'parts', 'role'],
      },
    },
    joints: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          type: { type: 'STRING' },
          solid1: { type: 'STRING' },
          solid2: { type: 'STRING' },
          centerLabel: { type: 'STRING' },
          x: { type: 'NUMBER' },
          y: { type: 'NUMBER' },
          z: { type: 'NUMBER' },
          axis: { type: 'STRING' },
          pitchMm: { type: 'NUMBER' },
          isAssumed: { type: 'BOOLEAN' },
          confidence: { type: 'INTEGER' },
          geometricCondition: { type: 'STRING' },
          notes: { type: 'STRING' },
        },
        required: ['id', 'type', 'solid1', 'solid2', 'centerLabel', 'x', 'y', 'z', 'axis', 'confidence', 'geometricCondition'],
      },
    },
    segments: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          solidId: { type: 'STRING' },
          x1: { type: 'NUMBER' },
          y1: { type: 'NUMBER' },
          z1: { type: 'NUMBER' },
          x2: { type: 'NUMBER' },
          y2: { type: 'NUMBER' },
          z2: { type: 'NUMBER' },
          label: { type: 'STRING' },
        },
        required: ['solidId', 'x1', 'y1', 'z1', 'x2', 'y2', 'z2'],
      },
    },
  },
  required: ['mu', 'mi', 'pedagogicalNotes', 'solids', 'joints', 'inputParam'],
};

const VALID_JOINT_TYPES = new Set<string>(Object.keys(JOINT_CATALOG));
const VALID_AXES = new Set<string>(['x', 'y', 'z', '-x', '-y', '-z']);

export function sanitizeJointType(raw: string): JointType {
  const key = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s-]+/g, '_')
    .trim();
  if (VALID_JOINT_TYPES.has(key)) return key as JointType;
  if (key.includes('helic') || key.includes('vis')) return 'helicoidale';
  if (key.includes('pivot_gliss') || key.includes('cylindr')) return 'pivot_glissant';
  if (key.includes('gliss') || key.includes('prism')) return 'glissiere';
  if (key.includes('rotule') && key.includes('doigt')) return 'rotule_doigt';
  if (key.includes('rotule') || key.includes('spher')) return 'rotule';
  if (key.includes('appui') || key.includes('plan')) return 'appui_plan';
  if (key.includes('annul')) return 'lineaire_annulaire';
  if (key.includes('rectil')) return 'lineaire_rectiligne';
  if (key.includes('ponct')) return 'ponctuelle';
  if (key.includes('courroie') || key.includes('poulie') || key.includes('belt')) return 'courroie_poulie';
  if (key.includes('chaine') || key.includes('chain') || key.includes('sprocket')) return 'chaine_pignon';
  if (key.includes('came') || key.includes('cam')) return 'came_galet';
  if (key.includes('cremaill') || key.includes('rack')) return 'cremaillere';
  if (key.includes('cardan') || key.includes('hooke') || key.includes('universal')) return 'cardan';
  if (key.includes('ressort') || key.includes('spring')) return 'ressort';
  if (key.includes('amort') || key.includes('damper')) return 'amortisseur';
  if (key.includes('verin') || key.includes('actuator') || key.includes('piston')) return 'verin';
  if (key.includes('engren') || key.includes('gear')) return 'engrenage';
  if (key.includes('encast') || key.includes('fixe') || key.includes('rigid')) return 'encastrement';
  return 'pivot';
}

export function sanitizeAxis(raw: string): AxisName {
  const clean = raw.toLowerCase().replace(/[^xyz-]/g, '');
  if (VALID_AXES.has(clean)) return clean as AxisName;
  if (clean.includes('x')) return 'x';
  if (clean.includes('y')) return 'y';
  return 'z';
}

/* ============================================================================
 * FULL 4-AGENT MULTIMODAL PIPELINE
 * ========================================================================== */
export async function runFourAgentPipeline(
  payload: IngestedPayload,
  config: GeminiConfig,
  callbacks: PipelineCallbacks
): Promise<{ project: MechaProject; resolvedSurface: 'ai-studio' | 'vertex-express' | 'custom' }> {
  const { onLog, onStep } = callbacks;
  const activeFrames = payload.frames.filter((f) => f.selected).slice(0, 8);
  if (activeFrames.length === 0) {
    throw new Error('Sélectionnez au moins une image, page PDF ou keyframe vidéo à analyser.');
  }

  onStep(0, 'Agent 1 — Vision & Extraction Multimodale', 12);
  onLog(
    'VISION',
    'humor',
    'Initialisation du cortex mécanique... Calibration des axes (O, x⃗, y⃗, z⃗)...'
  );
  onLog(
    'VISION',
    'info',
    `Préparation de ${activeFrames.length} vue(s) haute résolution (${payload.kind.toUpperCase()} : ${payload.fileName}).`
  );

  // Build multimodal parts (burning user ROI annotations on images OR measured 2D trajectories on video keyframes)
  const trackedNonEmpty = (payload.trackedSeries || []).filter((s) => s.samples.length > 0);
  const imageParts: ContentPart[] = [];
  for (let i = 0; i < activeFrames.length; i++) {
    const f = activeFrames[i];
    let url = f.dataUrl;
    if (payload.kind === 'image' && i === 0 && payload.annotations.length > 0) {
      url = await burnAnnotationsOnImage(url, payload.annotations);
    } else if (payload.kind === 'video' && trackedNonEmpty.length > 0) {
      url = await burnTrackedTrajectoriesOnFrame(url, trackedNonEmpty, f.id);
    }
    imageParts.push({
      inlineData: {
        mimeType: f.mimeType,
        data: stripDataUrlPrefix(url),
      },
    });
  }

  const trackingSummaryBlock =
    trackedNonEmpty.length > 0
      ? [
          '=== TRAJECTOIRES 2D RÉELLES MESURÉES (TRACKER OPTIQUE CLIENT) ===',
          ...trackedNonEmpty.map((s) => {
            const h = s.geometryHint;
            const pts = s.samples
              .slice(0, 8)
              .map((p) => `t=${p.timeSec.toFixed(2)}s:(${p.xPct.toFixed(1)}%,${p.yPct.toFixed(1)}%)`)
              .join(' → ');
            return `- Point "${s.label}" (${s.samples.length} pts) : ${
              h
                ? `${h.summary} | Hypothèse géométrique : ${h.jointHypothesis} | v_moy=${h.avgSpeedPctPerSec}%/s${
                    h.avgSpeedMmPerSec ? ` (${h.avgSpeedMmPerSec} mm/s)` : ''
                  }, v_max=${h.maxSpeedPctPerSec}%/s`
                : 'suivi partiel'
            }\n  Échantillons : ${pts}`;
          }),
          'IMPORTANT : Utilise ces trajectoires mesurées pour VALIDER ou CORRIGER la nature et l’axe des liaisons cinématiques (et cite explicitement ces validations dans notes / pedagogicalNotes).',
        ].join('\n')
      : '';

  const motionSummaryBlock = payload.motionSummary
    ? `Analyse dynamique vidéo (frame differencing) : pic d'activité à t=${payload.motionSummary.peakTimeSec}s (score ${payload.motionSummary.peakScore}%), ${payload.motionSummary.reversalCount} inversion(s) de sens détectée(s), zone active (${payload.motionSummary.hotspotPct.x}%, ${payload.motionSummary.hotspotPct.y}%, ${payload.motionSummary.hotspotPct.w}%×${payload.motionSummary.hotspotPct.h}%). Instants clés envoyés : ${activeFrames
        .map((f) => `${f.label}${f.eventTag ? ` [${EVENT_TAG_LABELS[f.eventTag].label}]` : ''}`)
        .join(', ')}.`
    : '';

  if (trackedNonEmpty.length > 0) {
    onLog(
      'LABO',
      'success',
      `Injection de ${trackedNonEmpty.length} trajectoire(s) 2D mesurée(s) + annotations optiques dans les keyframes Gemini.`
    );
  }

  const contextBlock = [
    `Type de source : ${payload.kind.toUpperCase()} (${payload.fileName})`,
    payload.userContextPrompt ? `Instructions utilisateur : ${payload.userContextPrompt}` : '',
    payload.annotations.length > 0
      ? `Zones annotées manuellement : ${payload.annotations
          .map((a, i) => `#${i + 1} "${a.label}"`)
          .join(', ')}`
      : '',
    motionSummaryBlock,
    trackingSummaryBlock,
    payload.extractedText
      ? `Extrait texte technique PDF (tronqué à 6000 car.) :\n${payload.extractedText.slice(0, 6000)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  /* --- AGENT 1: VISION & EXTRACTION --- */
  type VisionOut = {
    systemName: string;
    subtitle: string;
    domain: string;
    sourceClarity: number;
    motionObserved?: string;
    detections: VisionDetection[];
  };

  const agent1Res = await callGeminiStructured<VisionOut>(
    config,
    `Tu es l'Agent 1 (Vision & Extraction Multimodale) de MECHA-CORE, un ingénieur mécanicien senior CPGE/aérospatiale.
Analyse rigoureusement les images/pages PDF/keyframes vidéo fournies pour identifier le mécanisme, chaque pièce, bâti (S0), actionneur, capteur, organe de transmission et effecteur.
Si plusieurs keyframes vidéo sont présentes, décris le mouvement réel observé entre les instants.
Réponds STRICTEMENT en JSON valide en français. category doit être parmi: bati, actionneur, capteur, transmission, effecteur, liaison.`,
    [
      ...imageParts,
      {
        text: `Identifie intégralement le mécanisme et ses composants.\n${contextBlock}`,
      },
    ],
    AGENT1_VISION_SCHEMA,
    onLog
  );

  const vision = agent1Res.data;
  const resolvedSurface = agent1Res.resolvedSurface;
  const effectiveConfig: GeminiConfig = { ...config, resolvedSurface };

  onLog(
    'VISION',
    'success',
    `Système identifié : "${vision.systemName}" — ${vision.detections.length} composants extraits (clarté ${vision.sourceClarity}%).`
  );

  /* --- AGENT 2: CINÉMATICIEN & TOPOLOGUE --- */
  onStep(1, 'Agent 2 — Cinématicien & Topologue ISO 3952', 40);
  onLog(
    'CINÉMATIQUE',
    'humor',
    'Chasse aux classes d’équivalence cinématique en cours — les vis et roulements n’ont qu’à bien se tenir.'
  );

  type KinOut = {
    mu: number;
    mi: number;
    pedagogicalNotes: string;
    loopExplanations?: string[];
    inputParam: {
      label: string;
      symbol: string;
      unit: string;
      min: number;
      max: number;
      defaultValue: number;
      drivenJointId?: string;
    };
    solids: Array<{
      id: string;
      name: string;
      shortName: string;
      isGround: boolean;
      material?: string;
      massKg?: number;
      parts: string[];
      role: string;
    }>;
    joints: Array<{
      id: string;
      type: string;
      solid1: string;
      solid2: string;
      centerLabel: string;
      x: number;
      y: number;
      z: number;
      axis: string;
      pitchMm?: number;
      isAssumed?: boolean;
      confidence: number;
      geometricCondition: string;
      notes?: string;
    }>;
    segments?: Array<{
      solidId: string;
      x1: number;
      y1: number;
      z1: number;
      x2: number;
      y2: number;
      z2: number;
      label?: string;
    }>;
  };

  const agent2Res = await callGeminiStructured<KinOut>(
    effectiveConfig,
    `Tu es l'Agent 2 (Cinématicien & Topologue ISO 3952, niveau CPGE PSI/PT).
Regroupe les pièces en classes d'équivalence cinématique (S0 bâti isGround=true, S1, S2, ... max 8 classes).
Détermine chaque liaison normalisée ISO 3952 avec type EXACT parmi:
encastrement, pivot, glissiere, helicoidale, pivot_glissant, rotule, rotule_doigt, appui_plan, lineaire_annulaire, lineaire_rectiligne, ponctuelle, engrenage, courroie_poulie, chaine_pignon, came_galet, cremaillere, cardan, ressort, amortisseur, verin.
Donne des coordonnées 3D (x, y, z) cohérentes dans [-120, 180] pour que le schéma cinématique 2D/3D soit lisible et bien espacé, et fournis les segments (x1,y1,z1 -> x2,y2,z2) reliant les liaisons de chaque solide.
Estime mu (mobilité utile ≥ 1) et mi (mobilité interne ≥ 0) et explique les boucles et l'hyperstatisme h = m - Ic + 6γ.
axis doit être exactement parmi: x, y, z, -x, -y, -z. Réponds STRICTEMENT en JSON valide en français.`,
    [
      ...imageParts.slice(0, 3),
      {
        text: `Extraction Agent 1 :\n${JSON.stringify(vision, null, 2)}\n\n${contextBlock}`,
      },
    ],
    AGENT2_KINEMATICS_SCHEMA,
    onLog
  );

  const kin = agent2Res.data;

  // Normalize solids with circular graph positions
  const solids: SolidClass[] = (kin.solids || []).map((s, idx) => {
    const count = Math.max(1, kin.solids.length);
    const angle = (idx / count) * 2 * Math.PI - Math.PI;
    return {
      id: s.id || `S${idx}`,
      name: s.name || `Solide ${idx}`,
      shortName: s.shortName || s.id || `S${idx}`,
      color: SOLID_PALETTE[idx % SOLID_PALETTE.length],
      isGround: idx === 0 ? true : Boolean(s.isGround),
      material: s.material || 'Acier mécanique',
      massKg: typeof s.massKg === 'number' ? s.massKg : undefined,
      parts: Array.isArray(s.parts) && s.parts.length > 0 ? s.parts : [s.name],
      role: s.role || '',
      graphPos: {
        x: Math.round(450 + Math.cos(angle) * 265),
        y: Math.round(265 + Math.sin(angle) * 165),
      },
    };
  });

  if (solids.length === 0) {
    solids.push(
      { id: 'S0', name: 'Bâti fixe', shortName: 'Bâti', color: '#64748B', isGround: true, parts: ['Châssis'], role: 'Référentiel', graphPos: { x: 220, y: 265 } },
      { id: 'S1', name: 'Organe mobile', shortName: 'Mobile', color: '#00F5D4', isGround: false, parts: ['Arbre'], role: 'Actionneur', graphPos: { x: 640, y: 265 } }
    );
  }

  const solidIdSet = new Set(solids.map((s) => s.id));
  const joints: KinematicJoint[] = (kin.joints || []).map((j, idx) => {
    const jType = sanitizeJointType(j.type);
    const axis = sanitizeAxis(j.axis);
    const entry = JOINT_CATALOG[jType];
    const s1 = solidIdSet.has(j.solid1) ? j.solid1 : solids[0].id;
    const s2 = solidIdSet.has(j.solid2) ? j.solid2 : solids[Math.min(1, solids.length - 1)].id;
    return {
      id: j.id || `L${idx + 1}`,
      name: `${entry.shortLabel} (${j.centerLabel || `P${idx}`}, ${axis}⃗)`,
      type: jType,
      solid1: s1,
      solid2: s2,
      centerLabel: j.centerLabel || String.fromCharCode(65 + (idx % 26)),
      position: {
        x: Number.isFinite(j.x) ? j.x : idx * 60 - 60,
        y: Number.isFinite(j.y) ? j.y : (idx % 2 === 0 ? 0 : 40),
        z: Number.isFinite(j.z) ? j.z : 0,
      },
      axis,
      dof: entry.getDof(axis),
      ddl: entry.ddl,
      pitchMm: j.pitchMm,
      isAssumed: Boolean(j.isAssumed),
      confidence: Math.max(20, Math.min(100, Math.round(j.confidence ?? 80))),
      geometricCondition: j.geometricCondition || 'Alignement géométrique nominal.',
      notes: j.notes,
    };
  });

  onLog(
    'CINÉMATIQUE',
    'humor',
    `Calcul du degré d’hyperstatisme : si h > 0, on prévient le bureau des méthodes avant que ça grippe !`
  );
  const tempIc = joints.reduce((a, b) => a + b.ddl, 0);
  const tempGamma = Math.max(0, joints.length - solids.length + 1);
  const tempH = (kin.mu ?? 1) + (kin.mi ?? 0) - tempIc + 6 * tempGamma;
  onLog(
    'CINÉMATIQUE',
    tempH === 0 ? 'success' : 'warn',
    `${solids.length} classes, ${joints.length} liaisons ISO 3952, γ = ${tempGamma}, Ic = ${tempIc}, h = ${tempH}.`
  );

  /* --- AGENT 3: ARCHITECTE SYSTÈME SYSML --- */
  onStep(2, 'Agent 3 — Architecte Système SysML (req / bdd / ibd)', 68);
  onLog(
    'SYSML',
    'humor',
    'Génération des diagrammes SysML (req, bdd, ibd) — traçabilité à 100%, même le jury de TIPE approuverait.'
  );

  type SysmlOut = {
    requirements: SysMLRequirement[];
    bddBlocks: SysMLBddBlock[];
    bddRelations: SysMLBddRelation[];
    ibd: {
      systemFrameName: string;
      externalInputs: Array<{ id: string; label: string; nature: 'energy' | 'matter' | 'information' }>;
      externalOutputs: Array<{ id: string; label: string; nature: 'energy' | 'matter' | 'information' }>;
      parts: Array<{
        id: string;
        name: string;
        typeName: string;
        blockId: string;
        solidIds: string[];
        chain: 'energie' | 'information';
        chainRole: string;
      }>;
      connectors: Array<{
        id: string;
        fromPartId: string;
        toPartId: string;
        nature: 'energy' | 'matter' | 'information';
        label: string;
        subType: string;
      }>;
    };
  };

  const agent3Res = await callGeminiStructured<SysmlOut>(
    effectiveConfig,
    `Tu es l'Agent 3 (Architecte Système OMG SysML v1.6).
Produis un modèle SysML 100% cohérent et tracé entre ses 3 vues pour le système analysé :
1. "requirements" (5 à 7 exigences) : id ("REQ-1.0"...), title, text (commençant par "Le système doit..."), type ("Fonctionnelle"|"Performance"|"Contrainte"|"Sécurité"), criterion, status ("Vérifié"|"Partiel"|"À vérifier"), parentId (optionnel vers REQ-1.0), satisfiedBy (liste d'IDs de bddBlocks), verifiedBy.
2. "bddBlocks" (4 à 7 blocs) : id ("BLK-SYS"...), name (Camel_Snake sans espace), stereotype ("system"|"subsystem"|"actuator"|"sensor"|"mechanical"|"controller"|"power"), solidIds (IDs des solides S0,S1... correspondants), values ([{name, value (nombre si possible), unit, editable: true}]), operations (["fct()"]), parts (["nom: Type"]).
3. "bddRelations" : id, from ("BLK-SYS"), to, type ("composition"|"aggregation"|"generalization"), multiplicity ("1"|"2"...).
4. "ibd" : systemFrameName, externalInputs ([{id, label, nature}]), externalOutputs ([{id, label, nature}]), parts (4 à 6 parts : 2 en chain="information" et 3-4 en chain="energie", avec chainRole parmi alimenter|distribuer|convertir|transmettre|agir|acquerir|traiter|communiquer), connectors ([{id, fromPartId, toPartId, nature ("energy"|"matter"|"information"), label, subType}]).
Réponds STRICTEMENT en JSON valide en français.`,
    [
      {
        text: `Système : ${vision.systemName} (${vision.subtitle})\nSolides : ${JSON.stringify(
          solids.map((s) => ({ id: s.id, name: s.name, role: s.role }))
        )}\nLiaisons : ${JSON.stringify(
          joints.map((j) => ({ id: j.id, name: j.name, s1: j.solid1, s2: j.solid2 }))
        )}\nBilan : h = ${tempH}, γ = ${tempGamma}\nContexte :\n${contextBlock.slice(0, 2500)}`,
      },
    ],
    undefined,
    onLog
  );

  const sysml = agent3Res.data;
  const requirements = layoutRequirements(sysml.requirements || []);
  const bddBlocks = layoutBddBlocks(sysml.bddBlocks || [], solids);
  const bddRelations = (sysml.bddRelations || []).filter(
    (r) =>
      bddBlocks.some((b) => b.id === r.from) && bddBlocks.some((b) => b.id === r.to)
  );
  const ibd = buildCleanIbdModel(vision.systemName, sysml.ibd, bddBlocks);

  onLog(
    'SYSML',
    'success',
    `Vues SysML générées : ${requirements.length} exigences, ${bddBlocks.length} blocs BDD, ${ibd.parts.length} parts & ${ibd.connectors.length} flux IBD.`
  );

  /* --- AGENT 4: AUDITEUR CRITIQUE --- */
  onStep(3, 'Agent 4 — Auditeur Critique & Détection d’Ambiguïtés', 88);
  onLog('AUDITEUR', 'info', 'Vérification croisée des hypothèses, vues manquantes et risques d’hyperstatisme...');

  type AuditOut = {
    ambiguities: Array<{
      id: string;
      severity: 'info' | 'warning' | 'critical';
      title: string;
      description: string;
      targetIds: string[];
      suggestedPrompt: string;
    }>;
  };

  let ambiguities: AmbiguityFlag[] = [];
  try {
    const agent4Res = await callGeminiStructured<AuditOut>(
      effectiveConfig,
      `Tu es l'Agent 4 (Auditeur Critique Mécanique & SysML).
Identifie 2 à 5 zones d'ambiguïté concrètes (liaisons supposées faute de vue de côté, hyperstatisme h=${tempH}, jeux fonctionnels, exigences non chiffrées).
Pour chaque ambiguïté, propose un "suggestedPrompt" en français naturel que l'utilisateur peut cliquer pour corriger le modèle.
Réponds STRICTEMENT en JSON : { "ambiguities": [{ id, severity ("info"|"warning"|"critical"), title, description, targetIds: [...], suggestedPrompt }] }.`,
      [
        {
          text: `Système : ${vision.systemName}\nSolides : ${solids.map((s) => `${s.id}:${s.shortName}`).join(', ')}\nLiaisons : ${joints
            .map((j) => `${j.id}=${j.type}(${j.solid1}/${j.solid2}, axe ${j.axis}, conf=${j.confidence}%)`)
            .join('; ')}\nHyperstatisme h = ${tempH}, γ = ${tempGamma}, Ic = ${tempIc}.`,
        },
      ],
      undefined,
      onLog
    );
    ambiguities = (agent4Res.data.ambiguities || []).map((a, i) => ({
      id: a.id || `AMB-${i + 1}`,
      severity: a.severity === 'critical' || a.severity === 'warning' ? a.severity : 'info',
      title: a.title || 'Hypothèse à confirmer',
      description: a.description || '',
      targetIds: Array.isArray(a.targetIds) ? a.targetIds : [],
      suggestedPrompt: a.suggestedPrompt || 'Précise la nature de cette liaison.',
    }));
  } catch {
    ambiguities = [
      {
        id: 'AMB-AUTO-1',
        severity: 'warning',
        title: 'Audit de vue orthogonale recommandé',
        description:
          'Certaines mobilités hors-plan (axe z⃗) ont été déduites par raisonnement géométrique. Utilisez le Copilote pour affiner une liaison si besoin.',
        targetIds: joints.slice(0, 2).map((j) => j.id),
        suggestedPrompt: `Confirme que ${joints[0]?.id ?? 'L1'} est bien une liaison pivot d’axe z.`,
      },
    ];
  }

  const nowIso = new Date().toISOString();
  const project: MechaProject = {
    id: `ai-${Date.now()}`,
    version: '1.0.0',
    name: vision.systemName || payload.fileName,
    subtitle: vision.subtitle || 'Modèle reconstruit par pipeline Gemini 4-Agents',
    domain: vision.domain || 'Ingénierie Mécanique',
    sourceType: payload.kind,
    sourceSummary: `${payload.fileName} (${activeFrames.length} vue(s) analysée(s) via ${config.model})`,
    createdAt: nowIso,
    updatedAt: nowIso,
    sourceClarity: Math.max(30, Math.min(100, Math.round(vision.sourceClarity ?? 82))),
    mu: Math.max(0, Math.round(kin.mu ?? 1)),
    mi: Math.max(0, Math.round(kin.mi ?? 0)),
    pedagogicalNotes: kin.pedagogicalNotes || 'Analyse cinématique générée automatiquement par Gemini.',
    loopExplanations: kin.loopExplanations || [],
    visionDetections: vision.detections || [],
    solids,
    joints,
    kinematics: {
      preset: 'generic',
      inputParam: {
        id: 'q_in',
        label: kin.inputParam?.label || 'Paramètre d’entrée q',
        symbol: kin.inputParam?.symbol || 'q',
        unit: kin.inputParam?.unit || '°',
        min: Number.isFinite(kin.inputParam?.min) ? kin.inputParam.min : 0,
        max: Number.isFinite(kin.inputParam?.max) ? kin.inputParam.max : 360,
        defaultValue: Number.isFinite(kin.inputParam?.defaultValue) ? kin.inputParam.defaultValue : 30,
        step: 1,
        drivenJointId: kin.inputParam?.drivenJointId || joints[0]?.id,
      },
      dimensions: {},
      segments: (kin.segments || []).map((sg) => ({
        solidId: solidIdSet.has(sg.solidId) ? sg.solidId : solids[0].id,
        from: { x: sg.x1, y: sg.y1, z: sg.z1 },
        to: { x: sg.x2, y: sg.y2, z: sg.z2 },
        kind: 'bar',
        label: sg.label,
      })),
      description: vision.motionObserved || 'Chaîne cinématique reconstruite automatiquement.',
    },
    requirements,
    bddBlocks,
    bddRelations,
    ibd,
    ambiguities,
  };

  onStep(4, 'Pipeline terminé — Tous les ateliers synchronisés', 100);
  onLog(
    'AUDITEUR',
    'success',
    `Reconstruction complète validée ! ${ambiguities.length} point(s) d’attention transmis au Copilote.`
  );

  return { project, resolvedSurface };
}

/* ============================================================================
 * LAYOUT HELPERS FOR CLEAN AI-GENERATED SYSML DIAGRAMS
 * ========================================================================== */
function layoutRequirements(raw: SysMLRequirement[]): SysMLRequirement[] {
  if (raw.length === 0) return [];
  const roots = raw.filter((r) => !r.parentId);
  const children = raw.filter((r) => r.parentId);
  const ordered = [...roots, ...children];
  return ordered.map((r, i) => {
    const isRoot = !r.parentId && i < 2;
    const row = isRoot ? 0 : i < 5 ? 1 : 2;
    const col = isRoot ? i : row === 1 ? i - Math.max(1, roots.length) : i - 5;
    return {
      id: r.id || `REQ-${i + 1}`,
      title: r.title || 'Exigence système',
      text: r.text || 'Le système doit satisfaire la fonction spécifiée.',
      type: (['Fonctionnelle', 'Performance', 'Contrainte', 'Sécurité'].includes(r.type)
        ? r.type
        : 'Fonctionnelle') as SysMLRequirement['type'],
      criterion: r.criterion || 'À quantifier',
      status: (['Vérifié', 'Partiel', 'À vérifier', 'Non conforme'].includes(r.status)
        ? r.status
        : 'À vérifier') as SysMLRequirement['status'],
      parentId: r.parentId,
      satisfiedBy: Array.isArray(r.satisfiedBy) ? r.satisfiedBy : [],
      verifiedBy: r.verifiedBy || 'Simulation / Essai',
      pos: isRoot
        ? { x: 350 + col * 300, y: 32 }
        : { x: 40 + Math.max(0, col % 3) * 310, y: 215 + (row - 1) * 180 },
    };
  });
}

function layoutBddBlocks(raw: SysMLBddBlock[], solids: SolidClass[]): SysMLBddBlock[] {
  const list = raw.length > 0 ? raw : [
    {
      id: 'BLK-SYS',
      name: 'Systeme_Mecanique',
      stereotype: 'system' as const,
      solidIds: solids.map((s) => s.id),
      values: [{ name: 'nb_solides', value: solids.length, unit: '', editable: false }],
      operations: ['fonctionner()'],
      parts: solids.map((s) => `${s.id.toLowerCase()}: ${s.shortName}`),
    },
  ];
  return list.map((b, i) => {
    const isTop = i === 0 || b.stereotype === 'system';
    const subIdx = isTop ? 0 : i - 1;
    const row = isTop ? 0 : subIdx < 4 ? 1 : 2;
    const col = subIdx % 4;
    return {
      ...b,
      id: b.id || `BLK-${i}`,
      name: b.name || `Bloc_${i}`,
      stereotype: b.stereotype || (isTop ? 'system' : 'mechanical'),
      solidIds: Array.isArray(b.solidIds) ? b.solidIds : [],
      values: Array.isArray(b.values)
        ? b.values.map((v) => ({
            name: v.name || 'param',
            value: v.value ?? 0,
            unit: v.unit || '',
            editable: typeof v.value === 'number',
          }))
        : [],
      operations: Array.isArray(b.operations) ? b.operations : [],
      parts: Array.isArray(b.parts) ? b.parts : [],
      pos: isTop
        ? { x: 365, y: 28 }
        : { x: 35 + col * 238, y: row === 1 ? 265 : 495 },
    };
  });
}

function buildCleanIbdModel(
  systemName: string,
  raw: {
    systemFrameName?: string;
    externalInputs?: Array<{ id: string; label: string; nature: 'energy' | 'matter' | 'information' }>;
    externalOutputs?: Array<{ id: string; label: string; nature: 'energy' | 'matter' | 'information' }>;
    parts?: Array<{
      id: string;
      name: string;
      typeName: string;
      blockId: string;
      solidIds: string[];
      chain: 'energie' | 'information';
      chainRole: string;
    }>;
    connectors?: Array<{
      id: string;
      fromPartId: string;
      toPartId: string;
      nature: 'energy' | 'matter' | 'information';
      label: string;
      subType: string;
    }>;
  } | undefined,
  bddBlocks: SysMLBddBlock[]
): SysMLIbdModel {
  const rawParts = raw?.parts?.length ? raw.parts : bddBlocks.slice(1, 5).map((b, i) => ({
    id: `P-${i + 1}`,
    name: b.name.toLowerCase().slice(0, 10),
    typeName: b.name,
    blockId: b.id,
    solidIds: b.solidIds,
    chain: (b.stereotype === 'sensor' || b.stereotype === 'controller' ? 'information' : 'energie') as 'energie' | 'information',
    chainRole: b.stereotype === 'sensor' ? 'acquerir' : b.stereotype === 'controller' ? 'traiter' : 'transmettre',
  }));

  const infoParts = rawParts.filter((p) => p.chain === 'information');
  const energyParts = rawParts.filter((p) => p.chain !== 'information');

  const laidOutParts: SysMLIbdModel['parts'] = [];

  infoParts.forEach((p, i) => {
    const gap = Math.min(260, 760 / Math.max(1, infoParts.length));
    laidOutParts.push({
      id: p.id,
      name: p.name,
      typeName: p.typeName,
      blockId: p.blockId,
      solidIds: Array.isArray(p.solidIds) ? p.solidIds : [],
      chain: 'information',
      chainRole: (p.chainRole as SysMLIbdModel['parts'][0]['chainRole']) || 'traiter',
      x: Math.round(140 + i * gap),
      y: 68,
      width: 185,
      height: 98,
      ports: [
        { id: 'in', name: 'in', kind: 'ProxyPort', side: 'left', offsetPct: 50, direction: 'in', nature: 'information' },
        { id: 'out', name: 'out', kind: 'ProxyPort', side: 'right', offsetPct: 50, direction: 'out', nature: 'information' },
        { id: 'bot', name: 'io', kind: 'FlowPort', side: 'bottom', offsetPct: 50, direction: 'inout', nature: 'information' },
      ],
    });
  });

  energyParts.forEach((p, i) => {
    const gap = Math.min(225, 860 / Math.max(1, energyParts.length));
    laidOutParts.push({
      id: p.id,
      name: p.name,
      typeName: p.typeName,
      blockId: p.blockId,
      solidIds: Array.isArray(p.solidIds) ? p.solidIds : [],
      chain: 'energie',
      chainRole: (p.chainRole as SysMLIbdModel['parts'][0]['chainRole']) || 'transmettre',
      x: Math.round(65 + i * gap),
      y: 270,
      width: 175,
      height: 110,
      ports: [
        { id: 'in', name: 'in', kind: 'FlowPort', side: 'left', offsetPct: 48, direction: 'in', nature: 'energy' },
        { id: 'out', name: 'out', kind: 'FlowPort', side: 'right', offsetPct: 48, direction: 'out', nature: 'energy' },
        { id: 'top', name: 'cmd', kind: 'ProxyPort', side: 'top', offsetPct: 50, direction: 'inout', nature: 'information' },
      ],
    });
  });

  const partMap = new Map(laidOutParts.map((p) => [p.id, p]));
  const connectors: SysMLIbdModel['connectors'] = (raw?.connectors || [])
    .filter((c) => partMap.has(c.fromPartId) && partMap.has(c.toPartId) && c.fromPartId !== c.toPartId)
    .map((c, idx) => {
      const fp = partMap.get(c.fromPartId)!;
      const tp = partMap.get(c.toPartId)!;
      const crossChain = fp.chain !== tp.chain;
      const fromPortId = crossChain
        ? fp.chain === 'information' ? 'bot' : 'top'
        : fp.x <= tp.x ? 'out' : 'in';
      const toPortId = crossChain
        ? tp.chain === 'information' ? 'bot' : 'top'
        : fp.x <= tp.x ? 'in' : 'out';
      return {
        id: c.id || `C-${idx + 1}`,
        fromPartId: c.fromPartId,
        fromPortId,
        toPartId: c.toPartId,
        toPortId,
        nature: c.nature === 'matter' || c.nature === 'information' ? c.nature : 'energy',
        label: c.label || 'Flux',
        subType: c.subType || '',
      };
    });

  return {
    systemFrameName: raw?.systemFrameName || `ibd [block] ${systemName.replace(/\s+/g, '_')}`,
    externalInputs: (raw?.externalInputs || [{ id: 'EI-1', label: 'Énergie Entrée', nature: 'energy' }]).map((e, i) => ({
      ...e,
      y: e.nature === 'information' ? 118 : 315 + i * 52,
    })),
    externalOutputs: (raw?.externalOutputs || [{ id: 'EO-1', label: 'Action Sortie', nature: 'energy' }]).map((e, i) => ({
      ...e,
      y: e.nature === 'information' ? 118 : 315 + i * 52,
    })),
    parts: laidOutParts,
    connectors,
  };
}

/* ============================================================================
 * AGENT 4B: INTERACTIVE COPILOT NATURAL-LANGUAGE CORRECTION
 * Works with live Gemini API when configured, AND provides an accurate local
 * engineering command interpreter when running in offline/demo mode!
 * ========================================================================== */
export interface CopilotPatchResult {
  updatedProject: MechaProject;
  reply: string;
  appliedChanges: string[];
  mode: 'gemini' | 'local';
}

export async function applyCopilotCorrection(
  project: MechaProject,
  userMessage: string,
  config: GeminiConfig,
  onLog: TelemetryEmitter
): Promise<CopilotPatchResult> {
  if (config.apiKey.trim()) {
    onLog('COPILOTE', 'info', `Transmission de l’hypothèse corrigée à Gemini (${config.model})...`);
    try {
      type PatchResponse = {
        explanation: string;
        appliedChanges: string[];
        jointUpdates?: Array<{ id: string; type?: string; axis?: string; notes?: string }>;
        newMu?: number;
        newMi?: number;
        bddValueUpdates?: Array<{ blockId: string; valueName: string; newValue: number }>;
        newRequirements?: Array<{
          id: string;
          title: string;
          text: string;
          type: 'Fonctionnelle' | 'Performance' | 'Contrainte' | 'Sécurité';
          criterion: string;
          satisfiedBy: string[];
        }>;
        requirementStatusUpdates?: Array<{ id: string; status: SysMLRequirement['status'] }>;
        resolvedAmbiguityIds?: string[];
      };

      const res = await callGeminiStructured<PatchResponse>(
        config,
        `Tu es l'Agent 4 Copilote Ingénieur de MECHA-CORE.
L'utilisateur te demande de modifier une hypothèse cinématique ou SysML sur le projet actif.
Retourne UNIQUEMENT un patch JSON structuré qui met à jour les liaisons, mobilités (mu/mi), paramètres BDD, exigences ou résout des ambiguïtés.
Types de liaisons autorisés: encastrement, pivot, glissiere, helicoidale, pivot_glissant, rotule, rotule_doigt, appui_plan, lineaire_annulaire, lineaire_rectiligne, ponctuelle, engrenage, courroie_poulie, chaine_pignon, came_galet, cremaillere, cardan, ressort, amortisseur, verin.
Axes autorisés: x, y, z, -x, -y, -z.
Format JSON:
{
  "explanation": "réponse pédagogique concise en français avec impact sur h = m - Ic + 6γ",
  "appliedChanges": ["changement 1", "changement 2"],
  "jointUpdates": [{"id": "L12", "type": "pivot", "axis": "z", "notes": "..."}],
  "newMu": 1,
  "newMi": 0,
  "bddValueUpdates": [{"blockId": "BLK-SUN", "valueName": "dents_Z1", "newValue": 21}],
  "newRequirements": [],
  "requirementStatusUpdates": [{"id": "REQ-2.1", "status": "Vérifié"}],
  "resolvedAmbiguityIds": ["AMB-1"]
}`,
        [
          {
            text: `Projet actuel : ${project.name} (mu=${project.mu}, mi=${project.mi})
Solides : ${project.solids.map((s) => `${s.id} (${s.name})`).join(', ')}
Liaisons : ${project.joints.map((j) => `${j.id}: ${j.type} entre ${j.solid1}/${j.solid2}, axe ${j.axis}, ddl=${j.ddl}`).join(' | ')}
Blocs BDD & valeurs : ${project.bddBlocks
              .map((b) => `${b.id}[${b.values.map((v) => `${v.name}=${v.value}${v.unit}`).join(',')}]`)
              .join(' | ')}
Exigences : ${project.requirements.map((r) => `${r.id}:${r.title}(${r.status})`).join(' | ')}
Ambiguïtés ouvertes : ${project.ambiguities
              .filter((a) => !a.resolved)
              .map((a) => `${a.id}:${a.title}`)
              .join(' | ')}

Demande utilisateur : "${userMessage}"`,
          },
        ],
        undefined,
        onLog
      );

      const patch = res.data;
      const next: MechaProject = JSON.parse(JSON.stringify(project));
      const changes: string[] = [...(patch.appliedChanges || [])];

      if (Array.isArray(patch.jointUpdates)) {
        for (const ju of patch.jointUpdates) {
          const idx = next.joints.findIndex((j) => j.id.toLowerCase() === ju.id.toLowerCase());
          if (idx >= 0) {
            const jType = ju.type ? sanitizeJointType(ju.type) : next.joints[idx].type;
            const axis = ju.axis ? sanitizeAxis(ju.axis) : next.joints[idx].axis;
            next.joints[idx] = {
              ...buildJointWithType(next.joints[idx], jType, axis),
              isAssumed: false,
              confidence: 99,
              notes: ju.notes ?? next.joints[idx].notes,
            };
          }
        }
      }
      if (typeof patch.newMu === 'number') next.mu = Math.max(0, Math.round(patch.newMu));
      if (typeof patch.newMi === 'number') next.mi = Math.max(0, Math.round(patch.newMi));

      if (Array.isArray(patch.bddValueUpdates)) {
        for (const bu of patch.bddValueUpdates) {
          const blk = next.bddBlocks.find((b) => b.id === bu.blockId);
          const val = blk?.values.find((v) => v.name === bu.valueName);
          if (val) val.value = bu.newValue;
        }
      }

      if (Array.isArray(patch.newRequirements)) {
        for (const nr of patch.newRequirements) {
          next.requirements.push({
            id: nr.id || `REQ-${next.requirements.length + 1}.0`,
            title: nr.title,
            text: nr.text,
            type: nr.type || 'Performance',
            criterion: nr.criterion || 'À vérifier',
            status: 'À vérifier',
            parentId: next.requirements[0]?.id,
            satisfiedBy: nr.satisfiedBy?.length ? nr.satisfiedBy : [next.bddBlocks[0]?.id || 'BLK-SYS'],
            verifiedBy: 'Revue Copilote IA',
            pos: { x: 120 + (next.requirements.length % 3) * 300, y: 550 },
          });
        }
      }

      if (Array.isArray(patch.requirementStatusUpdates)) {
        for (const ru of patch.requirementStatusUpdates) {
          const req = next.requirements.find((r) => r.id === ru.id);
          if (req) req.status = ru.status;
        }
      }

      if (Array.isArray(patch.resolvedAmbiguityIds)) {
        for (const aid of patch.resolvedAmbiguityIds) {
          const amb = next.ambiguities.find((a) => a.id === aid);
          if (amb) {
            amb.resolved = true;
            amb.resolutionNote = userMessage;
          }
        }
      }

      next.updatedAt = new Date().toISOString();
      const post = computeMechanicalAnalysis(next);
      onLog(
        'COPILOTE',
        'success',
        `Recalcul instantané effectué via Gemini : Ic = ${post.Ic}, γ = ${post.gamma}, h = ${post.h}.`
      );
      return {
        updatedProject: next,
        reply: patch.explanation,
        appliedChanges: changes.length ? changes : ['Modèle recalculé.'],
        mode: 'gemini',
      };
    } catch (err) {
      onLog(
        'COPILOTE',
        'warn',
        `API Gemini indisponible (${err instanceof Error ? err.message : 'erreur'}) — bascule sur le moteur de règles local.`
      );
    }
  }

  return applyLocalHeuristicCorrection(project, userMessage, onLog);
}

/** Deterministic local mechanical command parser so interactive corrections work even offline/without key */
function applyLocalHeuristicCorrection(
  project: MechaProject,
  rawMsg: string,
  onLog: TelemetryEmitter
): CopilotPatchResult {
  const next: MechaProject = JSON.parse(JSON.stringify(project));
  const msg = rawMsg.toLowerCase();
  const norm = msg.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const changes: string[] = [];

  // 0. Local SysML coherence & mechanical audit command
  if (norm.includes('audit') || (norm.includes('verifi') && norm.includes('coheren'))) {
    const a = computeMechanicalAnalysis(project);
    const blockIds = new Set(project.bddBlocks.map((b) => b.id));
    const untraced = project.requirements.filter(
      (r) => !r.satisfiedBy.some((id) => blockIds.has(id))
    );
    const nonConform = project.requirements.filter((r) => r.status === 'Non conforme');
    const toVerify = project.requirements.filter(
      (r) => r.status === 'À vérifier' || r.status === 'Partiel'
    );
    const openAmb = project.ambiguities.filter((am) => !am.resolved);
    const findings: string[] = [
      `Traçabilité req→bdd : ${project.requirements.length - untraced.length}/${project.requirements.length} exigences reliées.`,
      nonConform.length > 0
        ? `ALERTE : ${nonConform.length} exigence(s) non conforme(s) (${nonConform.map((r) => r.id).join(', ')}).`
        : 'Aucune exigence non conforme détectée.',
      toVerify.length > 0
        ? `${toVerify.length} exigence(s) en attente de validation (${toVerify.map((r) => r.id).join(', ')}).`
        : nonConform.length > 0
        ? 'Aucune autre exigence en attente de vérification.'
        : 'Toutes les exigences sont vérifiées.',
      `Bilan hyperstatisme : h = ${a.h} (plan : ${a.hPlanar}), γ = ${a.gamma}, Ic = ${a.Ic}.`,
      `${openAmb.length} ambiguïté(s) cinématique(s) ouverte(s).`,
    ];
    onLog('AUDITEUR', nonConform.length > 0 ? 'warn' : 'success', `Audit SysML local terminé : ${findings[1]}`);
    return {
      updatedProject: project,
      mode: 'local',
      appliedChanges: findings,
      reply: `Audit de cohérence SysML & Cinématique exécuté sur "${project.name}". ${
        nonConform.length > 0
          ? `Action prioritaire recommandée sur ${nonConform.map((r) => `${r.id} (${r.title})`).join(', ')}.`
          : 'La cohérence globale req / bdd / ibd / ISO 3952 est satisfaisante !'
      }`,
    };
  }

  // 1. Special planetary gear tooth update: Z1=21, Z2=21, Z0=63
  const z1Match = norm.match(/z1\s*=\s*(\d+)/);
  const z2Match = norm.match(/z2\s*=\s*(\d+)/);
  const z0Match = norm.match(/z0\s*=\s*(\d+)/);
  if (z1Match || z2Match || z0Match) {
    const sun = next.bddBlocks.find((b) => b.id === 'BLK-SUN')?.values.find((v) => v.name === 'dents_Z1');
    const sat = next.bddBlocks.find((b) => b.id === 'BLK-SAT')?.values.find((v) => v.name === 'dents_Z2');
    const ring = next.bddBlocks.find((b) => b.id === 'BLK-RING')?.values.find((v) => v.name === 'dents_Z0');
    if (z1Match && sun) {
      sun.value = Number(z1Match[1]);
      next.kinematics.dimensions.Z1 = sun.value;
      changes.push(`Solaire Z₁ → ${sun.value} dents`);
    }
    if (z2Match && sat) {
      sat.value = Number(z2Match[1]);
      next.kinematics.dimensions.Z2 = sat.value;
      changes.push(`Satellite Z₂ → ${sat.value} dents`);
    }
    if (z0Match && ring) {
      ring.value = Number(z0Match[1]);
      next.kinematics.dimensions.Z0 = ring.value;
      changes.push(`Couronne Z₀ → ${ring.value} dents`);
    }
    const z1v = Number(sun?.value ?? 20);
    const z0v = Number(ring?.value ?? 60);
    const ratioVal = Number((z1v / (z1v + z0v)).toFixed(4));
    const rBlk = next.bddBlocks.find((b) => b.id === 'BLK-GEAR')?.values.find((v) => v.name === 'rapport_r');
    if (rBlk) rBlk.value = ratioVal;
    const req21 = next.requirements.find((r) => r.id === 'REQ-2.1');
    if (req21 && (z1v + z0v) % 3 === 0) {
      req21.status = 'Vérifié';
      req21.verifiedBy = `AUDIT-GEO-02 ((${z1v}+${z0v})/3 = ${(z1v + z0v) / 3} ∈ ℕ ✓)`;
      changes.push(`REQ-2.1 passée en "Vérifié" (${z1v}+${z0v} divisible par 3)`);
      const amb = next.ambiguities.find((a) => a.id === 'PAMB-1');
      if (amb) amb.resolved = true;
    }
  }

  // 2. Joint type edits (supports multiple joint mentions like "L12 en pivot d'axe z et L30 en glissière d'axe x")
  const clauses = norm.split(/\bet\b|,|;/);
  const jointKeywords: Array<[RegExp, JointType]> = [
    [/pivot\s*gliss|cylindr/, 'pivot_glissant'],
    [/rotule\s*a?\s*doigt/, 'rotule_doigt'],
    [/lineaire\s*annul/, 'lineaire_annulaire'],
    [/lineaire\s*rectil/, 'lineaire_rectiligne'],
    [/appui\s*plan/, 'appui_plan'],
    [/ponctuel/, 'ponctuelle'],
    [/helicoid/, 'helicoidale'],
    [/encast|bloque|fixe|rigide/, 'encastrement'],
    [/glissier/, 'glissiere'],
    [/engren/, 'engrenage'],
    [/rotule|spher/, 'rotule'],
    [/pivot/, 'pivot'],
  ];

  const extractTargetType = (text: string): JointType | undefined => {
    const beforePour = text.split(/\bpour\b/)[0] || text;
    const afterArrow = beforePour.match(/\b(?:en|par)\s+(?:une?\s+|des\s+|la\s+|le\s+)?(.+)$/)?.[1] ?? beforePour;
    return (
      jointKeywords.find(([rx]) => rx.test(afterArrow))?.[1] ??
      jointKeywords.find(([rx]) => rx.test(beforePour))?.[1]
    );
  };

  // Track fallback target type for multi-joint phrases like "L23 et L35 en pivots"
  const globalType = extractTargetType(norm);
  const touchedJointIds = new Set<string>();

  for (const clause of clauses) {
    const idsInClause = next.joints.filter((j) =>
      new RegExp(`\\b${j.id.toLowerCase()}\\b`).test(clause)
    );
    const localType = extractTargetType(clause) ?? globalType;
    const axisMatch = clause.match(/axe\s*([xyz])|normale\s*([xyz])/);
    const axis = (axisMatch?.[1] || axisMatch?.[2]) as AxisName | undefined;

    if (idsInClause.length > 0 && localType) {
      for (const j of idsInClause) {
        if (touchedJointIds.has(j.id)) continue;
        touchedJointIds.add(j.id);
        const idx = next.joints.findIndex((item) => item.id === j.id);
        const oldName = next.joints[idx].name;
        next.joints[idx] = {
          ...buildJointWithType(next.joints[idx], localType, axis),
          isAssumed: false,
          confidence: 99,
        };
        changes.push(`${j.id} : ${oldName} → ${next.joints[idx].name} (${next.joints[idx].ddl} DDL)`);
        // Mark matching ambiguities resolved
        next.ambiguities.forEach((a) => {
          if (a.targetIds.includes(j.id)) {
            a.resolved = true;
            a.resolutionNote = rawMsg;
          }
        });
      }
    }
  }

  // Also check solid-pair phrasing e.g. "S2 encastré sur S1" or "S2 avec bâti glissière"
  if (touchedJointIds.size === 0 && globalType) {
    const mentionedSolids = next.solids
      .filter((s) => new RegExp(`\\b${s.id.toLowerCase()}\\b`).test(norm))
      .map((s) => s.id);
    if (norm.includes('bati') && !mentionedSolids.includes('S0')) {
      mentionedSolids.push('S0');
    }
    if (mentionedSolids.length >= 2) {
      const targetJ = next.joints.find(
        (j) =>
          (j.solid1 === mentionedSolids[0] && j.solid2 === mentionedSolids[1]) ||
          (j.solid1 === mentionedSolids[1] && j.solid2 === mentionedSolids[0])
      );
      if (targetJ) {
        const axisMatch = norm.match(/axe\s*([xyz])|normale\s*([xyz])/);
        const axis = (axisMatch?.[1] || axisMatch?.[2]) as AxisName | undefined;
        const idx = next.joints.findIndex((item) => item.id === targetJ.id);
        const oldName = targetJ.name;
        next.joints[idx] = {
          ...buildJointWithType(targetJ, globalType, axis),
          isAssumed: false,
          confidence: 99,
        };
        changes.push(`${targetJ.id} : ${oldName} → ${next.joints[idx].name}`);
      }
    }
  }

  // 3. Explicit mobility adjustments: mi = 1, mu = 2
  const miMatch = norm.match(/\bmi\b\s*(?:=|a|à)\s*(\d+)/);
  if (miMatch) {
    next.mi = Number(miMatch[1]);
    changes.push(`Mobilité interne m_i → ${next.mi}`);
  }
  const muMatch = norm.match(/\bmu\b\s*(?:=|a|à)\s*(\d+)/);
  if (muMatch) {
    next.mu = Number(muMatch[1]);
    changes.push(`Mobilité utile m_u → ${next.mu}`);
  }

  // 4. Add a new SysML requirement
  if (norm.includes('ajoute') && (norm.includes('exigence') || norm.includes('req'))) {
    const newId = `REQ-${next.requirements.length + 1}.0`;
    const isSec = norm.includes('securit');
    const isPerf = norm.includes('perform') || norm.includes('vibrat') || norm.includes('effort');
    next.requirements.push({
      id: newId,
      title: rawMsg.replace(/^.*?exigence\s*(de\s*\w+\s*)?/i, '').slice(0, 44).trim() || 'Nouvelle exigence',
      text: `Le système doit respecter la contrainte suivante : ${rawMsg.trim()}.`,
      type: isSec ? 'Sécurité' : isPerf ? 'Performance' : 'Contrainte',
      criterion: rawMsg.match(/\d+[\s.,\w/°%]*/)?.[0]?.trim() || 'À qualifier sur banc',
      status: 'À vérifier',
      parentId: next.requirements[0]?.id,
      satisfiedBy: [next.bddBlocks[0]?.id || 'BLK-SYS'],
      verifiedBy: 'Essai / Simulation à planifier',
      pos: { x: 180 + (next.requirements.length % 3) * 280, y: 545 },
    });
    changes.push(`Exigence SysML ${newId} ajoutée et tracée vers ${next.bddBlocks[0]?.name ?? 'BLK-SYS'}`);
    next.ambiguities.forEach((a) => {
      if (a.suggestedPrompt.toLowerCase().includes('exigence')) a.resolved = true;
    });
  }

  next.updatedAt = new Date().toISOString();
  const before = computeMechanicalAnalysis(project);
  const after = computeMechanicalAnalysis(next);

  if (changes.length === 0) {
    return {
      updatedProject: project,
      mode: 'local',
      appliedChanges: [],
      reply:
        'Mode local (sans clé API Gemini active) : essayez une formulation explicite comme « Passe L12 en pivot d’axe z », « Remplace L02 par une ponctuelle de normale y », « Ajoute une exigence de sécurité effort max 150 N », ou configurez votre clé API Gemini pour le raisonnement libre complet.',
    };
  }

  onLog(
    'COPILOTE',
    'success',
    `Correction locale appliquée : h passe de ${before.h} à ${after.h} (Ic : ${before.Ic} → ${after.Ic}).`
  );

  return {
    updatedProject: next,
    mode: 'local',
    appliedChanges: changes,
    reply: `Hypothèse recalculée instantanément ! Bilan cinématique mis à jour : N = ${after.N}, L = ${after.L}, γ = ${after.gamma}, Ic = ${after.Ic}, m = ${after.m} (m_u=${after.mu}, m_i=${after.mi}) ⇒ h = ${after.h} (avant : ${before.h}). ${after.pedagogicalSummary}`,
  };
}
