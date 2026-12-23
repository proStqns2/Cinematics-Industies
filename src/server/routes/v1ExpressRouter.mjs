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
  probeLlmProvider,
  routeLlmCompletion,
} from '../llmProviderGateway.mjs';
import { runSysmlCopilotServer } from '../sysmlCopilotEngine.mjs';
import { createRateLimiter } from '../middleware/security.mjs';
import { createPremiumCadIdeRouter } from './premiumCadIdeRouter.mjs';
import { createProjectsRouter } from './projectsRouter.mjs';
import { forwardHfWorker, hfWorkerStatus, verifyHuggingFaceToken } from '../hfWorkerGateway.mjs';

/**
 * Catalogue miroir (métadonnées stables) des 12 agents SI-SPARK.
 * Source unique de vérité côté client : src/spark/siSparkAgents.ts (SI_SPARK_AGENTS).
 * Ici on n'expose que les champs non sensibles (id, nom, rôle, capacités) pour
 * l'endpoint /api/v1/spark/agents, et on valide agentId contre cette liste.
 */
const SPARK_AGENTS = [
  { id: 'cinematique', name: "Agent Cinématique ISO 3952", category: 'core', role: "Structuration des classes d'équivalence Sᵢ, repères galiléens, mouvements et schématisation normalisée ISO 3952.", capabilities: ["Classes d'équivalence Sᵢ", 'Repères orthonormés Rᵢ', 'Symboles ISO 3952', 'Paramétrage entrée/sortie'] },
  { id: 'liaisons', name: 'Agent Liaisons & Hyperstatisme', category: 'core', role: "Audit du graphe des liaisons, torseurs cinématique/statique, cycles BFS (γ), mobilité (m) et hyperstatisme (h).", capabilities: ['Nombre cyclomatique γ', 'Torseurs {V} & {T}', 'Mobilités mᵤ + mᵢ', 'Hyperstatisme 3D & plan'] },
  { id: 'auditeur', name: 'Auditeur SysML (REQ)', category: 'core', role: 'Vérification de la complétude, mesurabilité, testabilité et traçabilité des exigences.', capabilities: ['Audit SMART des REQ', 'Couverture <<satisfy>>', 'Liens <<deriveReqt>>', 'Validation stricte'] },
  { id: 'architecte', name: 'Architecte SysML (BDD / IBD)', category: 'core', role: 'Structuration des blocs BDD, ports typés et flux Énergie / Matière / Information (IBD).', capabilities: ['Hiérarchie BDD', 'Chaînes Énergie & Info', 'Ports FlowPort/ProxyPort', 'Passerelle ISO 3952'] },
  { id: 'visionnaire', name: 'Visionnaire Multimédia', category: 'core', role: "Analyse structurée d'images CAO, pages PDF techniques et keyframes vidéo avant modélisation.", capabilities: ['Extraction keyframes', 'Différence inter-images', 'Calibration échelle', 'Préparation PDF'] },
  { id: 'simulateur', name: 'Simulateur Cinématique & Dynamique', category: 'core', role: "Paramétrage des lois d'entrée/sortie, calcul des vitesses/accélérations et vérifications dynamiques.", capabilities: ['Balayage (θ, ω, α)', 'Critère de Grashof', 'Newton-Raphson', 'Scénarios 3D'] },
  { id: 'orchestre', name: "Chef d'Orchestre Gemini (Manager)", category: 'core', role: 'Routage intelligent, décomposition de tâches multi-agents, fusion de rapports et contrôle qualité global.', capabilities: ['Planification DAG', 'Fusion structurée', 'Contrôle qualité', 'Arbitrage'] },
  { id: 'singularites', name: 'Détecteur de Butées, Interférences & Singularités', category: 'advanced', role: "Signale les configurations critiques, points morts, angles de transmission extrêmes et pertes de rang jacobien.", capabilities: ['Points morts & |det(J)|', 'Angle de transmission μ', 'Interférences 3D', 'Butées mécaniques'] },
  { id: 'tipe', name: "Synthèse TIPE / Rapport d'Ingénieur", category: 'advanced', role: 'Compile problématique, hypothèses, calculs et bilan critique en Markdown/LaTeX.', capabilities: ['Dossier TIPE / CPGE', 'Formules LaTeX', 'Écarts modèle/réel', 'Export Markdown'] },
  { id: 'optimiseur', name: "Optimiseur d'Architecture", category: 'advanced', role: 'Propose des variantes de liaisons ou de découpage selon sobriété, coût et isostatisme (h → 0).', capabilities: ['Réduction hyperstatisme', 'Sobriété', 'Variantes de liaisons', 'Compromis rigidité/jeu'] },
  { id: 'collisions', name: 'Détecteur Collisions & Interférences', category: 'advanced', role: 'Analyse les enveloppes géométriques, proximités entre centres de liaisons et jeux fonctionnels minimaux.', capabilities: ['Proximité liaisons', 'Enveloppes balayées', 'Jeux fonctionnels ISO', 'Auto-intersection'] },
  { id: 'tuteur', name: 'Tuteur Ingénierie SI & Résolveur', category: 'advanced', role: 'Accompagne pas-à-pas en Sciences de l’Ingénieur : graphe, torseurs, mobilité, PFS, fermeture géométrique.', capabilities: ['Méthodologie CPGE', 'Formule h & m', 'Correction PFS', 'Questions de soutenance'] },
];
const SPARK_AGENT_IDS = new Set(SPARK_AGENTS.map((a) => a.id));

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
    'x-arena-key': 'arena',
    'x-gemini-key': 'gemini',
    'x-openai-key': 'openai',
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
    if (typeof val === 'string' && val.trim().length > 0 && val.trim().length <= 512) keys[prop] = val.trim();
  }
  const bundle = req.headers?.['x-provider-keys'];
  if (typeof bundle === 'string' && bundle.length <= 8192) {
    try {
      const entries = JSON.parse(bundle);
      const allowed = new Set(['arena', 'gemini', 'openai', 'groq', 'openrouter', 'huggingface']);
      if (Array.isArray(entries)) for (const entry of entries.slice(0, 5)) {
        if (entry && allowed.has(entry.provider) && typeof entry.key === 'string' && entry.key.trim().length <= 512 && !keys[entry.provider]) keys[entry.provider] = entry.key.trim();
      }
    } catch { /* Ignore malformed optional BYOK bundle; named headers remain usable. */ }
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

const TrellisRequestSchema = z.object({
  prompt: z.string().trim().max(4000).default(''),
  imageDataUrl: z.string().max(12_000_000).regex(/^data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/]+=*$/i).optional(),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']).optional(),
}).refine((value) => Boolean(value.prompt || value.imageDataUrl), { message: 'Fournir un prompt ou une image.' });

const WorldDitRequestSchema = z.object({
  observationImages: z.array(z.string().max(2_500_000).regex(/^data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/]+=*$/i)).min(1).max(2),
  robotJointState: z.array(z.number().finite()).min(7).max(8),
  languageInstruction: z.string().trim().min(1).max(2000),
  flowSteps: z.literal(20).default(20),
  actionChunkSize: z.literal(7).default(7),
  executeCount: z.literal(3).default(3),
});

const GraphPfnRequestSchema = z.object({
  taskType: z.enum(['binclass', 'multiclass', 'regression']),
  nodes: z.array(z.object({ id: z.string().min(1).max(128), features: z.array(z.number().finite()).min(1).max(128) })).min(2).max(5000),
  edges: z.array(z.object({ source: z.string().min(1).max(128), target: z.string().min(1).max(128) })).max(50_000),
  targets: z.array(z.number().finite().nullable()).min(2).max(5000),
  trainIndices: z.array(z.number().int().min(0)).min(1).max(5000),
}).superRefine((value, ctx) => {
  if (value.targets.length !== value.nodes.length) ctx.addIssue({ code: 'custom', message: 'targets doit contenir une entrée par nœud.', path: ['targets'] });
  const width = value.nodes[0]?.features.length;
  if (value.nodes.some((node) => node.features.length !== width)) ctx.addIssue({ code: 'custom', message: 'Toutes les features doivent avoir la même dimension.', path: ['nodes'] });
  const ids = new Set(value.nodes.map((node) => node.id));
  if (ids.size !== value.nodes.length) ctx.addIssue({ code: 'custom', message: 'Les identifiants de nœuds doivent être uniques.', path: ['nodes'] });
  for (const edge of value.edges) if (!ids.has(edge.source) || !ids.has(edge.target)) ctx.addIssue({ code: 'custom', message: `Arête avec un nœud inconnu: ${edge.source} → ${edge.target}.`, path: ['edges'] });
  for (const index of value.trainIndices) {
    if (index >= value.nodes.length || value.targets[index] === null) ctx.addIssue({ code: 'custom', message: 'Chaque index d’entraînement doit viser une cible étiquetée existante.', path: ['trainIndices'] });
  }
  if (new Set(value.trainIndices).size !== value.trainIndices.length) ctx.addIssue({ code: 'custom', message: 'trainIndices ne peut pas contenir de doublons.', path: ['trainIndices'] });
});

/** Build modular Express 5 `/api/v1` router (safe for both standalone Node & Serverless) */
export function createV1ExpressRouter(options = {}) {
  const router = Router();
  const env = options.env || process.env;
  const upstreamFetch = options.customCopilotFetchImpl || globalThis.fetch;
  const geminiApiKey = (options.geminiApiKey ?? env.GEMINI_API_KEY ?? '').trim();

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
    const gatewayUsage = getGatewayUsageSnapshot();
    const configuredProviders = listPublicProviders(env);
    const llmProviders = configuredProviders.map((provider) => {
      const latest = gatewayUsage.byProvider[provider.id];
      return {
        id: provider.id,
        keyPresent: provider.serverConfigured === true,
        lastStatus: latest?.lastStatus ?? (provider.serverConfigured ? 'never' : 'not_configured'),
        lastStatusCode: latest?.lastStatusCode ?? null,
      };
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      service: 'si-studio-api-v6',
      llmProviders,
      configuredProviderCount: configuredProviders.filter((provider) => provider.serverConfigured).length,
      totalProviders: configuredProviders.length,
      llmLastRequestAt: gatewayUsage.lastRequestAt,
      rateLimiterScope: 'mémoire de chaque instance; non partagé entre fonctions serverless',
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

  // Canary (Phase 0) : expose build identity for proof-of-deploy (R1 /api/version).
  router.get('/version', (_req, res) => {
    const sha =
      process.env.VERCEL_GIT_COMMIT_SHA ||
      process.env.GIT_SHA ||
      (process.env.VERCEL ? 'vercel-unknown' : 'local');
    const branch =
      process.env.VERCEL_GIT_COMMIT_REF ||
      process.env.VERCEL_GIT_PULL_REQUEST_REF ||
      'local';
    const environment =
      process.env.VERCEL_ENV || (process.env.NODE_ENV === 'production' ? 'production' : 'development');
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      service: 'si-studio-web',
      sha,
      shortSha: typeof sha === 'string' ? sha.slice(0, 7) : sha,
      branch,
      environment,
      buildDate: new Date().toISOString(),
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
      const serverModels = ['gemini-4-hydrogen', 'gemini-4-argon', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'];
      for (const mId of serverModels) {
        try {
          const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${mId}:generateContent`;
          const gRes = await fetch(apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiApiKey },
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
    max: Number(options.aiRateLimitMax || env.SI_SPARK_AI_RPM || 45),
  });
  // Provider probes may incur upstream usage; require explicit operator auth and throttle them separately.
  const providerHealthRateLimit = createRateLimiter({ windowMs: 60_000, max: 1 });

  /* ── Hugging Face identity and optional GPU inference bridge ───────────── */
  router.get('/hf/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ok: true, worker: hfWorkerStatus(env) });
  });

  router.post('/hf/whoami', aiRateLimit, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const transient = typeof req.headers['x-hf-token'] === 'string' ? req.headers['x-hf-token'].trim() : '';
    const result = await verifyHuggingFaceToken({ token: transient || env.HF_TOKEN, fetchImpl: upstreamFetch });
    return res.status(result.status).json(result.body);
  });

  const forwardModelRequest = (operation, schema) => [aiRateLimit, async (req, res) => {
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Payload IA invalide.', issues: parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })) });
    const transient = typeof req.headers['x-hf-token'] === 'string' ? req.headers['x-hf-token'].trim() : '';
    const result = await forwardHfWorker({ operation, payload: parsed.data, token: transient || env.HF_TOKEN || '', env, fetchImpl: upstreamFetch });
    res.setHeader('Cache-Control', 'no-store');
    return res.status(result.status).json(result.body);
  }];
  router.post('/hf/trellis', ...forwardModelRequest('trellis2', TrellisRequestSchema));
  router.post('/hf/worlddit', ...forwardModelRequest('worlddit', WorldDitRequestSchema));
  router.post('/hf/graphpfn', ...forwardModelRequest('graphpfn', GraphPfnRequestSchema));

  /* ── V8 Multi-Provider FreeLLMAPI Registry & Smart Failover Router ─────── */
  router.get('/llm/providers', (_req, res) => {
    const providers = listPublicProviders(env);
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

  router.post('/ai/health', (req, res, next) => {
    const operatorToken = String(env.AI_PROVIDER_HEALTH_TOKEN || '').trim();
    if (!operatorToken) {
      return res.status(503).json({
        ok: false,
        error: 'Les vérifications IA à la demande sont désactivées : configurez AI_PROVIDER_HEALTH_TOKEN côté serveur.',
      });
    }
    if (String(req.headers.authorization || '') !== `Bearer ${operatorToken}`) {
      return res.status(401).json({ ok: false, error: 'Authentification opérateur requise.' });
    }
    return providerHealthRateLimit(req, res, next);
  }, async (_req, res) => {
    const providers = listPublicProviders(env);
    const configured = providers.filter((provider) => provider.serverConfigured);
    const checks = await Promise.all(providers.map((provider) => probeLlmProvider({
      providerId: provider.id,
      env,
      fetchImpl: options.customCopilotFetchImpl || fetch,
    })));
    const healthyCount = checks.filter((check) => check.status === 'ok').length;
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      configuredCount: configured.length,
      totalProviders: providers.length,
      checkedCount: checks.length,
      probedCount: configured.length,
      healthyCount,
      providers: checks,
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
    const requestAbort = new AbortController();
    const abortWhenClientLeaves = () => requestAbort.abort(new Error('Requête client annulée.'));
    const abortWhenResponseCloses = () => { if (!res.writableEnded) abortWhenClientLeaves(); };
    req.once('aborted', abortWhenClientLeaves);
    res.once('close', abortWhenResponseCloses);
    const result = await routeLlmCompletion({
      ...parsed.data,
      signal: requestAbort.signal,
      transientKeys,
      env: process.env,
      customFetchImpl: options.customCopilotFetchImpl || null,
    }).finally(() => { req.removeListener('aborted', abortWhenClientLeaves); res.removeListener('close', abortWhenResponseCloses); });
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

  /* ── V8 SI-SPARK AGENTS — catalogue + exécution réelle (multi-provider) ── */
  router.get('/spark/agents', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    return res.json({ ok: true, count: SPARK_AGENTS.length, agents: SPARK_AGENTS });
  });

  const SparkExecuteSchema = z.object({
    agentId: z.string().max(40).refine((v) => SPARK_AGENT_IDS.has(v), { message: 'agentId inconnu' }),
    userPrompt: z.string().trim().min(1).max(20000),
    preferredProvider: z.string().max(40).default('auto'),
    preferredModel: z.string().max(120).default(''),
    expectJson: z.boolean().default(true),
    temperature: z.number().min(0).max(2).optional(),
  });

  router.post('/spark/execute', aiRateLimit, async (req, res) => {
    const parsed = SparkExecuteSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Payload /spark/execute invalide.', issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
    }
    const agent = SPARK_AGENTS.find((a) => a.id === parsed.data.agentId);
    if (!agent) return res.status(400).json({ ok: false, error: 'agentId introuvable.' });
    const transientKeys = readTransientByokHeaders(req);
    const systemInstruction =
      `${agent.role}\n\n` +
      `Tu es l'agent SI-SPARK « ${agent.name} » de SI-Studio (ingénierie mécanique, normes ISO 3952 / SysML). ` +
      `Réponds en français, avec rigueur et structure.` +
      (parsed.data.expectJson
        ? ' Renvoie STRICTEMENT un objet JSON (sans bloc de code) contenant au minimum { "summary": string, "findings": string[], "recommendations": string[] }.'
        : '');
    const requestAbort = new AbortController();
    const abortWhenClientLeaves = () => requestAbort.abort(new Error('Requête client annulée.'));
    req.once('aborted', abortWhenClientLeaves);
    res.once('close', () => { if (!res.writableEnded) abortWhenClientLeaves(); });
    try {
      const result = await routeLlmCompletion({
        systemInstruction,
        userPrompt: parsed.data.userPrompt,
        expectJson: parsed.data.expectJson,
        preferredProvider: parsed.data.preferredProvider,
        preferredModel: parsed.data.preferredModel,
        temperature: parsed.data.temperature,
        signal: requestAbort.signal,
        transientKeys,
        env: process.env,
        customFetchImpl: options.customCopilotFetchImpl || null,
      });
      if (!result.ok) {
        const code = result.reason === 'no_provider_configured' ? 503 : 502;
        return res.status(code).json({ ok: false, reason: result.reason, error: result.error, attempts: result.attempts });
      }
      return res.json({
        ok: true,
        agentId: agent.id,
        agentName: agent.name,
        text: result.text,
        provider: result.provider,
        providerName: result.providerName,
        model: result.model,
        keySource: result.keySource,
        latencyMs: result.latencyMs,
        failovers: result.failovers,
      });
    } finally {
      req.removeListener('aborted', abortWhenClientLeaves);
      res.removeListener('close', abortWhenClientLeaves);
    }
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
