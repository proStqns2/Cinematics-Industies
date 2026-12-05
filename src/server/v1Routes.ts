import { z } from 'zod';
import type { JointType, MechaProject } from '../types/mecha';
import {
  ApiAgentRunRequestSchema,
  IsoJointKindSchema,
  UnifiedSysmlPackageSchema,
  validateWithSchema,
} from '../extensions/schemas/siStudioSchemas';
import {
  analyzeMechanismTopology,
  runFourBarKinematicSweep,
} from '../liaisons/advancedJointEngine';
import {
  buildAndAnalyzeKinematicMatrix,
  solvePlanetaryWillis,
  solveScrewNutMechanism,
  solveSliderCrankSweep,
} from '../liaisons/multiChainSolver';
import { SI_SPARK_AGENTS } from '../spark/siSparkAgents';
import { invokeServerGeminiAgent } from './geminiProxyService';
import type { SiStudioMemoryStore } from './storage';
import { SI_SECURITY_HEADERS } from './rateLimiter';

/* ============================================================================
 * SI-STUDIO BACKEND — ROUTES VERSIONNÉES `/api/v1/*` (Master Prompt V5 §9)
 * Réutilise directement les moteurs scientifiques & Zod existants (zéro duplication) :
 *   - POST /api/v1/kinematics/analyze
 *   - POST /api/v1/kinematics/solve-loop
 *   - POST /api/v1/sysml/validate
 *   - POST /api/v1/spark/execute
 *   - GET  /api/v1/spark/agents
 *   - GET  /api/v1/spark/history
 * ========================================================================== */

export const V1KinematicsAnalyzeSchema = z.object({
  projectName: z.string().min(1).max(160).default('Mécanisme SI-Studio'),
  solids: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        name: z.string().min(1).max(120),
        isGround: z.boolean().default(false),
        massKg: z.number().nonnegative().optional(),
      })
    )
    .min(1)
    .max(120),
  joints: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        name: z.string().min(1).max(120).optional(),
        type: IsoJointKindSchema,
        solid1: z.string().min(1).max(40),
        solid2: z.string().min(1).max(40),
        axis: z.enum(['x', 'y', 'z']).default('z'),
        x: z.number().finite().default(0),
        y: z.number().finite().default(0),
      })
    )
    .max(240),
  includeGaussRank: z.boolean().default(true),
});

export const V1SolveLoopSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('four-bar'),
    l0: z.number().positive().max(10_000),
    l1: z.number().positive().max(10_000),
    l2: z.number().positive().max(10_000),
    l3: z.number().positive().max(10_000),
    omega2RadS: z.number().finite().default(10),
    alpha2RadS2: z.number().finite().default(0),
    steps: z.number().int().min(12).max(720).default(72),
  }),
  z.object({
    kind: z.literal('slider-crank'),
    radiusRMm: z.number().positive().max(5000),
    rodLengthLMm: z.number().positive().max(20_000),
    offsetEMm: z.number().finite().default(0),
    omegaRadS: z.number().finite().default(100),
    alphaRadS2: z.number().finite().default(0),
    steps: z.number().int().min(12).max(720).default(72),
  }),
  z.object({
    kind: z.literal('screw-nut'),
    pitchMm: z.number().positive().max(200),
    meanDiameterMm: z.number().positive().max(500),
    frictionCoeff: z.number().min(0).max(1.2),
    threadHalfAngleDeg: z.number().min(0).max(45).default(15),
    axialForceN: z.number().positive().max(1_000_000),
    omegaRpm: z.number().finite().default(300),
  }),
  z.object({
    kind: z.literal('willis'),
    zSun: z.number().int().min(6).max(500),
    zPlanet: z.number().int().min(6).max(500),
    zRing: z.number().int().min(18).max(1500),
    nPlanets: z.number().int().min(1).max(12).default(3),
  }),
]);

function mapJointKindToMecha(kind: z.infer<typeof IsoJointKindSchema>): JointType {
  // Les 12 valeurs de IsoJointKindSchema correspondent aux liaisons normalisées ISO 3952
  const valid: Record<string, JointType> = {
    encastrement: 'encastrement',
    pivot: 'pivot',
    glissiere: 'glissiere',
    helicoidale: 'helicoidale',
    pivot_glissant: 'pivot_glissant',
    rotule: 'rotule',
    rotule_doigt: 'rotule_doigt',
    appui_plan: 'appui_plan',
    lineaire_annulaire: 'lineaire_annulaire',
    lineaire_rectiligne: 'lineaire_rectiligne',
    ponctuelle: 'ponctuelle',
    engrenage: 'engrenage',
  };
  return valid[kind] ?? 'pivot';
}

function buildMinimalProjectForAnalysis(
  data: z.infer<typeof V1KinematicsAnalyzeSchema>
): MechaProject {
  return {
    id: 'API-V1-TMP',
    name: data.projectName,
    domain: 'Mécanique ISO 3952',
    description: 'Payload analysé via POST /api/v1/kinematics/analyze',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    solids: data.solids.map((s, idx) => ({
      id: s.id,
      name: s.name,
      color: idx === 0 ? '#94a3b8' : '#36C5DF',
      isGround: s.isGround,
      massKg: s.massKg ?? 1,
      partIds: [],
    })),
    joints: data.joints.map((j) => ({
      id: j.id,
      name: j.name ?? j.id,
      type: mapJointKindToMecha(j.type),
      solid1: j.solid1,
      solid2: j.solid2,
      center: j.id,
      axis: j.axis,
      ddl: 1,
      tx: 0,
      ty: 0,
      tz: 0,
      rx: 0,
      ry: 0,
      rz: 1,
      position: { x: j.x, y: j.y },
    })),
    kinematics: {
      modelType: 'generic',
      inputParam: {
        name: 'theta',
        symbol: 'θ',
        unit: 'deg',
        min: 0,
        max: 360,
        current: 0,
        speed: 1,
      },
      params: {},
      viewBox: { width: 800, height: 500 },
    },
    requirements: [],
    bddBlocks: [],
    bddRelations: [],
    ibd: {
      systemFrameName: 'ibd',
      externalInputs: [],
      externalOutputs: [],
      parts: [],
      connectors: [],
    },
    ambiguities: [],
  } as unknown as MechaProject;
}

function makeJson(
  status: number,
  body: unknown,
  origin: string,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-SI-Client-Id',
      ...SI_SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

async function safeParseJson(req: Request): Promise<{ ok: true; data: unknown } | { ok: false }> {
  try {
    const txt = await req.text();
    return { ok: true, data: txt.trim() ? JSON.parse(txt) : {} };
  } catch {
    return { ok: false };
  }
}

/**
 * Traite les routes versionnées `/api/v1/*`.
 * Retourne `null` si le chemin ne correspond pas afin de laisser le routeur principal agir.
 */
export async function handleV1ApiRoute(params: {
  req: Request;
  path: string;
  url: URL;
  origin: string;
  store: SiStudioMemoryStore;
  geminiApiKey?: string;
  rateHeaders?: Record<string, string>;
}): Promise<Response | null> {
  const { req, path, url, origin, store, geminiApiKey, rateHeaders = {} } = params;

  // 1. POST /api/v1/kinematics/analyze
  if (path === '/api/v1/kinematics/analyze' && req.method === 'POST') {
    const body = await safeParseJson(req);
    if (!body.ok) return makeJson(400, { error: 'JSON invalide.' }, origin, rateHeaders);
    const v = validateWithSchema(V1KinematicsAnalyzeSchema, body.data);
    if (!v.ok) {
      return makeJson(400, { error: 'Validation Zod échouée', issues: v.issues }, origin, rateHeaders);
    }
    const fakeProject = buildMinimalProjectForAnalysis(v.data);
    const topology = analyzeMechanismTopology(fakeProject);
    const rank = v.data.includeGaussRank ? buildAndAnalyzeKinematicMatrix(fakeProject) : null;
    return makeJson(
      200,
      {
        apiVersion: 'v1',
        assumptions: [
          'Modèle rigide parfait sans jeu ni frottement aux liaisons ISO 3952.',
          'Formule spatiale générale : h = m − Ic + 6γ (avec γ = p − n + c).',
          'Rang numérique calculé par élimination de Gauss-Jordan à pivot partiel sur les torseurs unitaires transportés en O(0,0,0).',
        ],
        topology,
        rank,
      },
      origin,
      rateHeaders
    );
  }

  // 2. POST /api/v1/kinematics/solve-loop
  if (path === '/api/v1/kinematics/solve-loop' && req.method === 'POST') {
    const body = await safeParseJson(req);
    if (!body.ok) return makeJson(400, { error: 'JSON invalide.' }, origin, rateHeaders);
    const v = validateWithSchema(V1SolveLoopSchema, body.data);
    if (!v.ok) {
      return makeJson(400, { error: 'Validation Zod échouée', issues: v.issues }, origin, rateHeaders);
    }
    const payload = v.data;
    if (payload.kind === 'four-bar') {
      const report = runFourBarKinematicSweep(payload);
      return makeJson(200, { apiVersion: 'v1', kind: 'four-bar', report }, origin, rateHeaders);
    }
    if (payload.kind === 'slider-crank') {
      const report = solveSliderCrankSweep(payload);
      return makeJson(200, { apiVersion: 'v1', kind: 'slider-crank', report }, origin, rateHeaders);
    }
    if (payload.kind === 'screw-nut') {
      const report = solveScrewNutMechanism(payload);
      return makeJson(200, { apiVersion: 'v1', kind: 'screw-nut', report }, origin, rateHeaders);
    }
    const report = solvePlanetaryWillis(payload);
    return makeJson(200, { apiVersion: 'v1', kind: 'willis', report }, origin, rateHeaders);
  }

  // 3. POST /api/v1/sysml/validate
  if (path === '/api/v1/sysml/validate' && req.method === 'POST') {
    const body = await safeParseJson(req);
    if (!body.ok) return makeJson(400, { error: 'JSON invalide.' }, origin, rateHeaders);
    const v = validateWithSchema(UnifiedSysmlPackageSchema, body.data);
    if (!v.ok) {
      return makeJson(
        200,
        {
          apiVersion: 'v1',
          valid: false,
          issueCount: v.issues.length,
          issues: v.issues,
        },
        origin,
        rateHeaders
      );
    }
    const pkg = v.data;
    const reqIds = new Set(pkg.requirements.map((r) => r.id));
    const blkIds = new Set(pkg.blocks.map((b) => b.id));
    const warnings: string[] = [];
    for (const r of pkg.requirements) {
      const sat = pkg.reqLinks.some((l) => l.kind === 'satisfy' && l.targetId === r.id);
      if (!sat) warnings.push(`Exigence ${r.id} non couverte par un lien «satisfy».`);
    }
    for (const rel of pkg.blockRelations) {
      if (!blkIds.has(rel.from) || !blkIds.has(rel.to)) {
        warnings.push(`Relation BDD ${rel.id} référence un bloc inexistant.`);
      }
    }
    for (const lnk of pkg.reqLinks) {
      if (lnk.kind === 'deriveReqt' && (!reqIds.has(lnk.sourceId) || !reqIds.has(lnk.targetId))) {
        warnings.push(`Lien deriveReqt ${lnk.id} référence une exigence introuvable.`);
      }
    }
    return makeJson(
      200,
      {
        apiVersion: 'v1',
        valid: true,
        summary: {
          requirements: pkg.requirements.length,
          bddBlocks: pkg.blocks.length,
          bddRelations: pkg.blockRelations.length,
          ibdParts: pkg.parts.length,
          ibdConnectors: pkg.connectors.length,
          reqLinks: pkg.reqLinks.length,
        },
        warnings,
      },
      origin,
      rateHeaders
    );
  }

  // 4. GET /api/v1/spark/agents
  if (path === '/api/v1/spark/agents' && req.method === 'GET') {
    return makeJson(
      200,
      {
        apiVersion: 'v1',
        count: SI_SPARK_AGENTS.length,
        liveGeminiConfigured: Boolean(geminiApiKey),
        agents: SI_SPARK_AGENTS.map((a) => ({
          id: a.id,
          name: a.name,
          shortTitle: a.shortTitle,
          category: a.category,
          role: a.role,
          capabilities: a.capabilities,
          exampleUserPrompt: a.exampleUserPrompt,
          zodContractSnippet: a.zodContractSnippet,
        })),
      },
      origin,
      rateHeaders
    );
  }

  // 5. POST /api/v1/spark/execute
  if (path === '/api/v1/spark/execute' && req.method === 'POST') {
    const body = await safeParseJson(req);
    if (!body.ok) return makeJson(400, { error: 'JSON invalide.' }, origin, rateHeaders);
    const v = validateWithSchema(ApiAgentRunRequestSchema, body.data);
    if (!v.ok) {
      return makeJson(400, { error: 'Validation Zod échouée', issues: v.issues }, origin, rateHeaders);
    }
    const res = await invokeServerGeminiAgent({
      ...v.data,
      serverGeminiApiKey: geminiApiKey,
      store,
    });
    return makeJson(
      res.status,
      {
        apiVersion: 'v1',
        runLogId: res.runLogId,
        output: res.output,
        ...(res.warning ? { warning: res.warning } : {}),
      },
      origin,
      rateHeaders
    );
  }

  // 6. GET /api/v1/spark/history
  if (path === '/api/v1/spark/history' && req.method === 'GET') {
    const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit') || 50)));
    const { logs, ...stats } = store.listAgentLogs(limit);
    return makeJson(200, { apiVersion: 'v1', count: logs.length, logs, ...stats }, origin, rateHeaders);
  }

  return null;
}
