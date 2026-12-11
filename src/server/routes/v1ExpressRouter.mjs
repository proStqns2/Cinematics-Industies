import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import {
  auditSystemDesign,
  computeHyperstatism,
  computeVarignonTransport,
  ISO_20_JOINTS,
  solveKinematicLoop,
  validateSysmlBundle,
} from '../expressCore.mjs';
import {
  getGatewayUsageSnapshot,
  listPublicProviders,
  routeLlmCompletion,
} from '../llmProviderGateway.mjs';
import { runSysmlCopilotServer } from '../sysmlCopilotEngine.mjs';
import { createRateLimiter } from '../middleware/security.mjs';
import { createPremiumCadIdeRouter } from './premiumCadIdeRouter.mjs';
import { createProjectsRouter } from './projectsRouter.mjs';

const LlmRouteSchema = z.object({
  systemInstruction: z.string().max(12000).default(''),
  userPrompt: z.string().trim().min(1).max(20000),
  expectJson: z.boolean().default(true),
  temperature: z.number().min(0).max(2).optional(),
  preferredProvider: z.string().max(40).default('auto'),
  preferredModel: z.string().max(120).default(''),
  imageDataUrl: z.string()
    .max(4_200_000)
    .regex(/^data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/]+=*$/i)
    .optional(),
});

function readTransientByokHeaders(req) {
  // Optional per-request BYOK headers forwarded strictly in-memory — never logged or returned.
  const keys = {};
  const map = {
    'x-gemini-key': 'gemini',
    'x-groq-key': 'groq',
    'x-openrouter-key': 'openrouter',
    'x-cerebras-key': 'cerebras',
    'x-sambanova-key': 'sambanova',
    'x-mistral-key': 'mistral',
    'x-github-models-token': 'github',
    'x-hf-token': 'huggingface',
    'x-nvidia-key': 'nvidia',
    'x-together-key': 'together',
    'x-fireworks-key': 'fireworks',
    'x-cohere-key': 'cohere',
    'x-deepseek-key': 'deepseek',
    'x-freellmapi-key': 'freellmapi',
    'x-freellmapi-base-url': 'freellmapiBaseUrl',
  };
  for (const [hdr, prop] of Object.entries(map)) {
    const val = req.headers?.[hdr];
    if (typeof val === 'string' && val.trim().length > 0 && val.trim().length <= 512) {
      keys[prop] = val.trim();
    }
  }
  return keys;
}

const HyperstatismSchema = z.object({
  N: z.number().int().min(1).max(200).optional(),
  L: z.number().int().min(0).max(400).optional(),
  mu: z.number().int().min(0).max(50).optional(),
  mi: z.number().int().min(0).max(50).optional(),
  Ic: z.number().min(0).max(1200).optional(),
  mode: z.enum(['spatial', 'planar']).optional(),
  joints: z
    .array(
      z.object({
        id: z.string().optional(),
        type: z.string(),
        ddl: z.number().min(0).max(6).optional(),
        axis: z.string().optional(),
      })
    )
    .optional(),
});

const LoopSolveSchema = z.object({
  kind: z.enum(['four_bar', 'slider_crank']).default('four_bar'),
  thetaDeg: z.number().min(-720).max(720).default(35),
  a: z.number().positive().optional(),
  b: z.number().positive().optional(),
  c: z.number().positive().optional(),
  d: z.number().positive().optional(),
  r: z.number().positive().optional(),
  l: z.number().positive().optional(),
  e: z.number().optional(),
  omega: z.number().optional(),
  branch: z.union([z.literal(1), z.literal(-1)]).optional(),
});

const VarignonSchema = z.object({
  A: z.tuple([z.number(), z.number(), z.number()]),
  P: z.tuple([z.number(), z.number(), z.number()]),
  R: z.tuple([z.number(), z.number(), z.number()]),
  Ma: z.tuple([z.number(), z.number(), z.number()]),
  units: z.enum(['mm', 'm']).default('mm'),
});

const ProjectCreateSchema = z.object({
  id: z.string().min(2).max(80).optional(),
  name: z.string().min(1).max(160),
  description: z.string().max(1000).default(''),
  owner: z.string().max(100).default('RYAD YAZIDI'),
  payload: z.record(z.string(), z.unknown()).default({}),
});

const VisionSchema = z.object({
  prompt: z.string().max(4000).default(''),
  imageName: z.string().max(240).optional(),
  mimeType: z.string().max(120).optional(),
  imageBase64: z.string().max(12_000_000).optional(),
});

/** Build modular Express 5 `/api/v1` router (safe for both standalone Node & Serverless) */
export function createV1ExpressRouter(options = {}) {
  const router = Router();
  const geminiApiKey = (options.geminiApiKey ?? process.env.GEMINI_API_KEY ?? '').trim();

  const persistFile = options.persistFile || null;

  // Lightweight project store (in-memory + optional JSON persistence)
  const projects = new Map();
  if (persistFile && fs.existsSync(persistFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(persistFile, 'utf8'));
      if (Array.isArray(parsed?.projects)) {
        for (const p of parsed.projects) projects.set(p.id, p);
      }
    } catch {
      // ignore corrupted file
    }
  }
  const flushStore = () => {
    if (!persistFile) return;
    try {
      fs.mkdirSync(path.dirname(persistFile), { recursive: true });
      fs.writeFileSync(
        persistFile,
        JSON.stringify({ updatedAt: new Date().toISOString(), projects: Array.from(projects.values()) }, null, 2)
      );
    } catch {
      // ignore read-only fs (e.g. serverless)
    }
  };

  // Real-time SSE room subscribers for 2+ user collaborative editing relay
  const roomStreams = new Map();

  /* ── Health & Capabilities ─────────────────────────────────────────────── */
  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'si-studio-api-v6',
      framework: 'express@5',
      node: process.version,
      author: 'RYAD YAZIDI',
      geminiProxyConfigured: geminiApiKey.length > 0,
      isoJointCount: ISO_20_JOINTS.length,
      sysmlDiagrams: ['req', 'bdd', 'ibd', 'stm', 'seq', 'uc', 'act'],
      activeCollabRooms: roomStreams.size,
      storedProjects: projects.size,
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/pyspark/health', async (_req, res) => {
    const configuredOrigin = (process.env.PYSPARK_ENGINE_URL || '').trim();
    if (!configuredOrigin) {
      return res.json({
        ok: true,
        configured: false,
        active: false,
        engine: 'browser-typescript-simulator',
        message: 'PYSPARK_ENGINE_URL absent; les notebooks utilisent le runtime TypeScript local, pas Apache PySpark.',
      });
    }
    let healthUrl;
    try {
      const origin = new URL(configuredOrigin);
      if (!['http:', 'https:'].includes(origin.protocol)) throw new Error('protocol');
      healthUrl = `${origin.toString().replace(/\/$/, '')}/health`;
    } catch {
      return res.json({ ok: true, configured: true, active: false, engine: 'unknown', message: 'PYSPARK_ENGINE_URL invalide.' });
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch(healthUrl, { signal: controller.signal, headers: { Accept: 'application/json' } });
      const payload = response.ok ? await response.json() : null;
      const isPySpark = /pyspark|apache.spark/i.test(String(payload?.engine || payload?.service || ''));
      const active = Boolean(response.ok && isPySpark && payload?.sparkSessionActive === true);
      return res.json({
        ok: true,
        configured: true,
        active,
        engine: active ? 'apache-pyspark' : 'pyspark-sidecar',
        sparkVersion: active ? String(payload?.sparkVersion || '') : undefined,
        master: active ? String(payload?.master || '') : undefined,
        message: active
          ? 'Session Apache Spark active et confirmée par le service Python.'
          : 'Service PySpark non confirmé actif; le notebook du navigateur reste en mode simulateur.',
      });
    } catch {
      return res.json({ ok: true, configured: true, active: false, engine: 'unreachable', message: 'Service PySpark configuré mais injoignable.' });
    } finally {
      clearTimeout(timeout);
    }
  });

  router.get('/catalog/joints', (_req, res) => {
    res.json({
      ok: true,
      standard: 'ISO 3952',
      count: ISO_20_JOINTS.length,
      joints: ISO_20_JOINTS,
    });
  });

  /* ── Mechanical Solvers ────────────────────────────────────────────────── */
  router.post('/solve/hyperstatism', (req, res) => {
    const parsed = HyperstatismSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Payload invalide', details: parsed.error.issues });
    }
    return res.json({ ok: true, ...computeHyperstatism(parsed.data) });
  });

  router.post('/solve/loop', (req, res) => {
    const parsed = LoopSolveSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Payload invalide', details: parsed.error.issues });
    }
    const result = solveKinematicLoop(parsed.data);
    return res.status(result.ok ? 200 : 422).json(result);
  });

  router.post('/solve/varignon', (req, res) => {
    const parsed = VarignonSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Payload invalide', details: parsed.error.issues });
    }
    return res.json({ ok: true, ...computeVarignonTransport(parsed.data) });
  });

  /* ── SysML v1.6 7-Diagram Validator & System Design Auditor ───────────── */
  router.post('/sysml/validate', (req, res) => {
    const report = validateSysmlBundle(req.body ?? {});
    return res.json({ ok: true, ...report });
  });

  router.post('/system-design/audit', (req, res) => {
    const report = auditSystemDesign(req.body ?? {});
    return res.json({ ok: true, ...report });
  });

  /* ── SI-SPARK Multimodal Vision-to-Schema Proxy ───────────────────────── */
  router.post('/spark/vision-to-schema', async (req, res) => {
    const parsed = VisionSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Payload vision invalide', details: parsed.error.issues });
    }
    const { prompt, imageName, mimeType, imageBase64 } = parsed.data;

    if (geminiApiKey && imageBase64 && mimeType) {
      const serverModels = ['gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'];
      for (const mId of serverModels) {
        try {
          const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${mId}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;
          const gRes = await fetch(apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: `Analyse ce système mécanique ou schéma pour Doom Spark (norme ISO 3952 : 20 liaisons). Décris en français concis : (1) le type de mécanisme, (2) les classes d'équivalence S0..Sn, (3) les liaisons ISO exactes. Contexte utilisateur : ${prompt || imageName || 'image fournie'}.`,
                    },
                    { inlineData: { mimeType, data: imageBase64 } },
                  ],
                },
              ],
            }),
          });
          if (gRes.ok) {
            const data = await gRes.json();
            const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n').trim();
            if (text) {
              return res.json({
                ok: true,
                mode: 'gemini-server-vision',
                modelUsed: mId,
                hintPrompt: `${prompt ? prompt + ' — ' : ''}${text.slice(0, 700)}`,
                summary: text,
              });
            }
          }
        } catch {
          // try next model
        }
      }
    }

    const hintSource = `${prompt} ${imageName || ''}`.trim();
    return res.json({
      ok: true,
      mode: 'deterministic-proxy-fallback',
      hintPrompt: hintSource || 'Mécanisme bielle-manivelle avec pivot moteur, bielle et piston guidé en glissière',
      note: geminiApiKey
        ? 'Réponse heuristique locale (aucune image base64 ou appel amont indisponible).'
        : 'Variable serveur GEMINI_API_KEY non définie : configurez-la dans .env ou Vercel, ou entrez votre clé dans la modale API.',
    });
  });

  /* ── Projects CRUD ─────────────────────────────────────────────────────── */
  router.get('/projects', (_req, res) => {
    res.json({ ok: true, count: projects.size, projects: Array.from(projects.values()) });
  });

  router.post('/projects', (req, res) => {
    const parsed = ProjectCreateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Projet invalide', details: parsed.error.issues });
    }
    const id = parsed.data.id || `proj-${Date.now().toString(36)}`;
    const now = new Date().toISOString();
    const record = { ...parsed.data, id, createdAt: now, updatedAt: now };
    projects.set(id, record);
    flushStore();
    return res.status(201).json({ ok: true, project: record });
  });

  router.get('/projects/:id', (req, res) => {
    const row = projects.get(req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: 'Projet introuvable' });
    return res.json({ ok: true, project: row });
  });

  router.delete('/projects/:id', (req, res) => {
    if (!projects.delete(req.params.id)) {
      return res.status(404).json({ ok: false, error: 'Projet introuvable' });
    }
    flushStore();
    return res.json({ ok: true, deleted: req.params.id });
  });

  /* ── User-scoped Supabase project API; kept separate during migration ── */
  router.use('/workspace-projects', createProjectsRouter({
    env: options.env || process.env,
    createSupabaseClient: options.createSupabaseClient,
    resolveSupabaseContext: options.resolveSupabaseContext,
  }));

  /* ── Real-Time 2-User SSE Collaboration Relay ─────────────────────────── */
  router.get('/collab/:room/stream', (req, res) => {
    const room = String(req.params.room || 'DEFAULT').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ room, connectedAt: Date.now() })}\n\n`);

    let set = roomStreams.get(room);
    if (!set) {
      set = new Set();
      roomStreams.set(room, set);
    }
    set.add(res);

    const ping = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(ping);
      }
    }, 20_000);

    req.on('close', () => {
      clearInterval(ping);
      set.delete(res);
      if (set.size === 0) roomStreams.delete(room);
    });
  });

  router.post('/collab/:room/push', (req, res) => {
    const room = String(req.params.room || 'DEFAULT').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
    const set = roomStreams.get(room);
    const payload = JSON.stringify(req.body ?? {});
    let delivered = 0;
    if (set) {
      for (const client of set) {
        try {
          client.write(`data: ${payload}\n\n`);
          delivered += 1;
        } catch {
          set.delete(client);
        }
      }
    }
    return res.json({ ok: true, room, delivered });
  });

  /* ── V8 AI-Scoped Rate Limiter (stricter window for LLM routes) ───────── */
  const aiRateLimit = createRateLimiter({
    windowMs: 60_000,
    max: Number(options.aiRateLimitMax || process.env.SI_SPARK_AI_RPM || 45),
  });

  /* ── V8 Multi-Provider FreeLLMAPI Registry & Smart Failover Router ─────── */
  router.get('/llm/providers', (_req, res) => {
    const providers = listPublicProviders(process.env);
    const configuredCount = providers.filter((p) => p.serverConfigured).length;
    return res.json({
      ok: true,
      configuredCount,
      totalProviders: providers.length,
      activeGeminiModel: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
      referenceRepo: 'https://github.com/tashfeenahmed/freellmapi',
      providers,
    });
  });

  router.get('/llm/usage', (_req, res) => {
    return res.json({ ok: true, usage: getGatewayUsageSnapshot() });
  });

  router.post('/llm/route', aiRateLimit, async (req, res) => {
    const parsed = LlmRouteSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: 'Charge utile /llm/route invalide.',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    const transientKeys = readTransientByokHeaders(req);
    const result = await routeLlmCompletion({
      ...parsed.data,
      transientKeys,
      env: process.env,
    });
    if (!result.ok) {
      const code = result.reason === 'no_provider_configured' ? 503 : 502;
      return res.status(code).json({
        ok: false,
        reason: result.reason,
        error: result.error,
        attempts: result.attempts,
      });
    }
    return res.json({
      ok: true,
      text: result.text,
      provider: result.provider,
      providerName: result.providerName,
      model: result.model,
      keySource: result.keySource,
      latencyMs: result.latencyMs,
      failovers: result.failovers,
    });
  });

  /* ── V8 SYSML COPILOT — POWERED BY GEMINI (server-side protected) ─────── */
  router.post('/sysml-copilot', aiRateLimit, async (req, res) => {
    const transientKeys = readTransientByokHeaders(req);
    const out = await runSysmlCopilotServer(req.body ?? {}, {
      env: process.env,
      transientKeys,
      customFetchImpl: options.customCopilotFetchImpl || null,
    });
    return res.status(out.statusCode).json(out.body);
  });

  /* ── HYBRID HUGGING FACE / TRELLIS / WORLDIT / GRAPHPFN ───────────────── */
  const hfRateLimit = createRateLimiter({ max: 30, windowMs: 60_000 });

  async function callHfWorker(endpoint, body, timeoutMs = 15000) {
    const workerUrl = String(process.env.HF_GPU_WORKER_URL || '').trim();
    if (!workerUrl) return null;
    let url;
    try {
      url = new URL(`${workerUrl.replace(/\/$/, '')}/${endpoint}`);
      if (!['http:', 'https:'].includes(url.protocol)) return null;
    } catch {
      return null;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) return null;
      return await response.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  router.post('/hf/trellis', hfRateLimit, async (req, res) => {
    const schema = z.object({
      imageBase64: z.string().max(4_200_000).optional(),
      prompt: z.string().trim().max(4000).optional(),
    }).refine((value) => value.imageBase64 || value.prompt, { message: 'Image or prompt required' });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'invalid_payload', issues: parsed.error.issues });
    const worker = await callHfWorker('trellis2', parsed.data);
    if (worker) return res.json({ ok: true, engine: 'HF_GPU_WORKER', model: 'microsoft/TRELLIS.2-4B', ...worker });
    return res.json({
      ok: true,
      engine: 'LOCAL_DETERMINISTIC',
      model: 'microsoft/TRELLIS.2-4B',
      modelUrl: 'https://huggingface.co/microsoft/TRELLIS.2-4B',
      textModelUrl: 'https://huggingface.co/microsoft/TRELLIS-text-xlarge',
      glbUrl: null,
      reconstructed: true,
      note: 'Worker unavailable; structured parametric CAD reconstruction remains available.',
    });
  });

  router.post('/hf/worlddit', hfRateLimit, async (req, res) => {
    const schema = z.object({
      observationImages: z.array(z.string()).max(8).default([]),
      robotJointState: z.array(z.number()).length(7),
      languageInstruction: z.string().trim().min(1).max(4000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'invalid_payload', issues: parsed.error.issues });
    const worker = await callHfWorker('worlddit', parsed.data);
    if (worker) return res.json({ ok: true, engine: 'HF_GPU_WORKER', model: 'bageldotcom/worlddit', ...worker });
    const actionChunk = parsed.data.robotJointState.map((q, index) =>
      Number((q + Math.sin(index * 0.9) * 7 + (index % 2 ? 4 : -3)).toFixed(3)),
    );
    return res.json({
      ok: true,
      engine: 'LOCAL_KINEMATIC_FALLBACK',
      model: 'bageldotcom/worlddit',
      modelUrl: 'https://huggingface.co/bageldotcom/worlddit',
      actionChunk,
      executedActions: actionChunk.slice(0, 3),
      velocityField: actionChunk.map((value, index) => [index + 1, value - parsed.data.robotJointState[index]]),
      flowSteps: 20,
    });
  });

  router.post('/hf/graphpfn', hfRateLimit, async (req, res) => {
    const schema = z.object({
      nodes: z.array(z.object({ id: z.string(), label: z.string().optional(), kind: z.string().optional() })).max(500),
      edges: z.array(z.object({ source: z.string(), target: z.string(), kind: z.string().optional() })).max(2000),
      features: z.record(z.string(), z.array(z.number())).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'invalid_payload', issues: parsed.error.issues });
    const worker = await callHfWorker('graphpfn', parsed.data);
    if (worker) return res.json({ ok: true, engine: 'GRAPH_PFN_GPU', repository: 'https://github.com/yandex-research/graphpfn', ...worker });
    const degree = new Map(parsed.data.nodes.map((node) => [node.id, 0]));
    for (const edge of parsed.data.edges) {
      degree.set(edge.source, (degree.get(edge.source) || 0) + 1);
      degree.set(edge.target, (degree.get(edge.target) || 0) + 1);
    }
    const maxDegree = Math.max(1, ...degree.values());
    const analysis = parsed.data.nodes.map((node) => {
      const centrality = (degree.get(node.id) || 0) / maxDegree;
      return { id: node.id, label: node.label || node.id, centrality, criticality: Number(centrality.toFixed(3)), bottleneck: centrality >= 0.7 };
    });
    return res.json({ ok: true, engine: 'LOCAL_GRAPH_ANALYTICS', repository: 'https://github.com/yandex-research/graphpfn', analysis });
  });

  router.get('/hf/whoami', async (req, res) => {
    const token = String(req.headers['x-hf-token'] || process.env.HF_TOKEN || '').trim();
    if (!token) return res.json({ ok: true, configured: false, active: false });
    try {
      const response = await fetch('https://huggingface.co/api/whoami-v2', { headers: { Authorization: `Bearer ${token}` } });
      return res.status(response.status).json({ ok: response.ok, configured: true, active: response.ok, ...(await response.json().catch(() => ({}))) });
    } catch {
      return res.status(502).json({ ok: false, configured: true, active: false, error: 'huggingface_unreachable' });
    }
  });

  /* ── V10 PREMIUM SI-CAD & IDE PRO 3D (lazy isolated sub-router) ───────── */
  router.use(
    createPremiumCadIdeRouter({
      readTransientByokHeaders,
      aiRateLimit,
      env: process.env,
      customFetchImpl: options.customCopilotFetchImpl || null,
    })
  );

  return router;
}
