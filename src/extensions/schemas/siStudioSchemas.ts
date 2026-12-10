import { z } from 'zod';

/* ============================================================================
 * SI-STUDIO — SCHÉMAS ZOD UNIFIÉS (V4)
 * Couvre : Liaisons ISO 3952, Cinématique, SysML (req/bdd/ibd),
 *          Agents SI-SPARK (10 agents), Mode Live & API Backend.
 * ========================================================================== */

export const Vec3Schema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
});

export const AxisCodeSchema = z.enum(['x', 'y', 'z', 'xy', 'xz', 'yz', 'custom']);

export const IsoJointKindSchema = z.enum([
  'encastrement',
  'pivot',
  'glissiere',
  'helicoidale',
  'pivot_glissant',
  'rotule',
  'rotule_doigt',
  'appui_plan',
  'lineaire_annulaire',
  'lineaire_rectiligne',
  'ponctuelle',
  'engrenage',
  'courroie_poulie',
  'chaine_pignon',
  'came_galet',
  'cremaillere',
  'cardan',
  'ressort',
  'amortisseur',
  'verin',
]);

export const DofMask6Schema = z.object({
  Tx: z.union([z.literal(0), z.literal(1)]),
  Ty: z.union([z.literal(0), z.literal(1)]),
  Tz: z.union([z.literal(0), z.literal(1)]),
  Rx: z.union([z.literal(0), z.literal(1)]),
  Ry: z.union([z.literal(0), z.literal(1)]),
  Rz: z.union([z.literal(0), z.literal(1)]),
});

export const SymbolicTorsorSchema = z.object({
  pointLabel: z.string().min(1).max(16),
  frame: z.string().min(1).max(24).default('R_local'),
  resultant: z.tuple([z.string(), z.string(), z.string()]),
  moment: z.tuple([z.string(), z.string(), z.string()]),
});

export const AdvancedJointModelSchema = z
  .object({
    id: z.string().regex(/^L[0-9A-Za-z_-]{1,12}$/, 'Identifiant liaison attendu (ex: L1, L12)'),
    name: z.string().min(2).max(120),
    isoType: IsoJointKindSchema,
    solidA: z.string().min(1).max(20),
    solidB: z.string().min(1).max(20),
    pointLabel: z.string().min(1).max(16),
    position: Vec3Schema,
    axis: Vec3Schema,
    normal: Vec3Schema.optional(),
    pitchMmPerRev: z.number().finite().positive().optional(),
    gearRatio: z.number().finite().optional(),
    dofMask: DofMask6Schema,
    staticUnknowns: z.number().int().min(0).max(6),
    kinematicTorsor: SymbolicTorsorSchema,
    staticTorsor: SymbolicTorsorSchema,
    isActuated: z.boolean().default(false),
    notes: z.string().max(400).optional(),
  })
  .refine((j) => j.solidA !== j.solidB, {
    message: 'Une liaison ne peut pas relier un solide à lui-même (solidA !== solidB).',
    path: ['solidB'],
  });

export const SolidBodyModelSchema = z.object({
  id: z.string().regex(/^S[0-9A-Za-z_-]{1,12}$/, 'Identifiant solide attendu (ex: S0, S1)'),
  name: z.string().min(1).max(120),
  shortName: z.string().min(1).max(32),
  isGround: z.boolean(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Couleur hexadécimale #RRGGBB attendue'),
  massKg: z.number().nonnegative().finite().optional(),
  material: z.string().max(80).optional(),
  centerOfMass: Vec3Schema.optional(),
});

export const TopologyReportSchema = z.object({
  solidsCount: z.number().int().min(1),
  jointsCount: z.number().int().min(0),
  componentsCount: z.number().int().min(1),
  cyclomaticGamma: z.number().int().min(0),
  sumKinematicDof: z.number().int().min(0),
  sumStaticUnknowns: z.number().int().min(0),
  mobilityUseful: z.number().int().min(0),
  mobilityInternal: z.number().int().min(0),
  mobilityTotal: z.number().int().min(0),
  hyperstatismSpatial: z.number().int(),
  hyperstatismPlanar: z.number().int(),
  chainCategory: z.enum(['ouverte', 'fermee_simple', 'boucles_multiples', 'disjointe']),
  cycles: z.array(z.array(z.string())),
  alerts: z.array(
    z.object({
      severity: z.enum(['info', 'warning', 'critical']),
      code: z.string(),
      message: z.string(),
      recommendation: z.string(),
    })
  ),
});

/* ============================================================================
 * SYSML UNIFIÉ (REQ / BDD / IBD)
 * ========================================================================== */

export const SysmlReqRelationKindSchema = z.enum([
  'deriveReqt',
  'refine',
  'satisfy',
  'verify',
  'copy',
  'trace',
]);

export const SysmlReqPrioritySchema = z.enum(['critique', 'haute', 'moyenne', 'basse']);

export const SysmlReqStatusSchema = z.enum([
  'Vérifié',
  'Partiel',
  'À vérifier',
  'Non conforme',
]);

export const SysmlRequirementExtSchema = z.object({
  id: z.string().min(2).max(32),
  title: z.string().min(2).max(160),
  text: z.string().min(2).max(600),
  type: z.enum(['Fonctionnelle', 'Performance', 'Contrainte', 'Sécurité']),
  priority: SysmlReqPrioritySchema.default('moyenne'),
  criterion: z.string().min(1).max(200),
  comparator: z.enum(['<=', '>=', '==', '±']).optional(),
  targetValue: z.number().finite().optional(),
  unit: z.string().max(24).optional(),
  status: SysmlReqStatusSchema,
  verificationMethod: z.enum(['Analyse', 'Simulation', 'Essai', 'Inspection']).default('Simulation'),
  parentId: z.string().nullable().optional(),
  satisfiedBy: z.array(z.string()),
  verifiedBy: z.array(z.string()).default([]),
});

export const SysmlReqLinkSchema = z.object({
  id: z.string().min(1),
  kind: SysmlReqRelationKindSchema,
  sourceId: z.string().min(1),
  targetId: z.string().min(1),
  rationale: z.string().max(240).optional(),
});

export const SysmlBddBlockExtSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().min(1).max(120),
  stereotype: z.enum(['system', 'subsystem', 'block', 'actor', 'constraintBlock', 'external']),
  description: z.string().max(400).optional(),
  values: z.array(
    z.object({
      name: z.string().min(1),
      value: z.union([z.string(), z.number()]),
      unit: z.string().default(''),
    })
  ),
  constraints: z.array(z.string()).default([]),
  operations: z.array(z.string()).default([]),
  solidIds: z.array(z.string()).default([]),
});

export const SysmlBddRelationExtSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['composition', 'aggregation', 'generalization', 'association', 'dependency']),
  from: z.string().min(1),
  to: z.string().min(1),
  multiplicity: z.string().max(16).optional(),
  label: z.string().max(80).optional(),
});

export const SysmlFlowNatureSchema = z.enum(['energie', 'matiere', 'information']);

export const SysmlIbdPortExtSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  direction: z.enum(['in', 'out', 'inout']),
  nature: SysmlFlowNatureSchema,
  unit: z.string().max(24).optional(),
});

export const SysmlIbdPartExtSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  typeName: z.string().min(1),
  chain: z.enum(['energie', 'information', 'externe']),
  chainRole: z.string().min(1),
  linkedBlockId: z.string().optional(),
  linkedSolidId: z.string().optional(),
  ports: z.array(SysmlIbdPortExtSchema).default([]),
});

export const SysmlIbdConnectorExtSchema = z.object({
  id: z.string().min(1),
  fromPartId: z.string().min(1),
  toPartId: z.string().min(1),
  fromPortId: z.string().optional(),
  toPortId: z.string().optional(),
  nature: SysmlFlowNatureSchema,
  subType: z.string().max(64).default('flux'),
  label: z.string().min(1).max(120),
  linkedJointId: z.string().optional(),
});

export const UnifiedSysmlPackageSchema = z.object({
  schemaVersion: z.literal('si-studio-sysml-1.6'),
  projectId: z.string().min(1),
  projectName: z.string().min(1),
  exportedAt: z.string(),
  author: z.string().default('Développement de RYAD YAZIDI'),
  requirements: z.array(SysmlRequirementExtSchema),
  reqLinks: z.array(SysmlReqLinkSchema),
  blocks: z.array(SysmlBddBlockExtSchema),
  blockRelations: z.array(SysmlBddRelationExtSchema),
  parts: z.array(SysmlIbdPartExtSchema),
  connectors: z.array(SysmlIbdConnectorExtSchema),
  metrics: z.object({
    reqCount: z.number().int().min(0),
    blockCount: z.number().int().min(0),
    partCount: z.number().int().min(0),
    connectorCount: z.number().int().min(0),
    coveragePct: z.number().min(0).max(100),
    verifiedPct: z.number().min(0).max(100),
    orphanBlockIds: z.array(z.string()),
    uncoveredReqIds: z.array(z.string()),
  }),
});

export type UnifiedSysmlPackage = z.infer<typeof UnifiedSysmlPackageSchema>;

/* ============================================================================
 * AGENTS IA SI-SPARK (10 AGENTS TYPÉS)
 * ========================================================================== */

export const SiSparkAgentIdSchema = z.enum([
  'cinematique',
  'liaisons',
  'auditeur',
  'architecte',
  'visionnaire',
  'simulateur',
  'orchestre',
  'singularites',
  'tipe',
  'optimiseur',
  'collisions',
  'tuteur',
]);

export type SiSparkAgentId = z.infer<typeof SiSparkAgentIdSchema>;

export const AgentFindingSchema = z.object({
  severity: z.enum(['ok', 'info', 'warning', 'critical']),
  title: z.string().min(1).max(160),
  detail: z.string().min(1).max(600),
  targetId: z.string().optional(),
  metric: z.string().optional(),
});

export const AgentStructuredOutputSchema = z.object({
  agentId: SiSparkAgentIdSchema,
  agentName: z.string().min(1),
  mode: z.enum(['gemini-live', 'local-analytical']),
  modelUsed: z.string(),
  confidence: z.number().min(0).max(1),
  summary: z.string().min(5),
  findings: z.array(AgentFindingSchema),
  recommendations: z.array(z.string()),
  formulasLatex: z.array(z.string()).default([]),
  suggestedPatches: z
    .array(
      z.object({
        target: z.enum(['solid', 'joint', 'req', 'bdd', 'ibd', 'simulation']),
        action: z.enum(['add', 'update', 'audit', 'replace']),
        description: z.string(),
      })
    )
    .default([]),
  artifacts: z.record(z.string(), z.unknown()).default({}),
  markdownReport: z.string().optional(),
  durationMs: z.number().nonnegative(),
  estimatedTokens: z.number().int().nonnegative().default(0),
  estimatedCostUsd: z.number().nonnegative().default(0),
  executedAt: z.string(),
});

export type AgentStructuredOutput = z.infer<typeof AgentStructuredOutputSchema>;

/* ============================================================================
 * LIVE COLLAB & BACKEND API SCHEMAS
 * ========================================================================== */

export const LiveEventKindSchema = z.enum([
  'join',
  'leave',
  'project_patch',
  'joint_edit',
  'sysml_edit',
  'motor_q',
  'lock_acquire',
  'lock_release',
  'agent_run',
  'worker_done',
  'chat',
]);

export const ApiCreateProjectSchema = z.object({
  id: z.string().min(2).max(80).optional(),
  name: z.string().min(2).max(160),
  description: z.string().max(1000).default(''),
  owner: z.string().min(1).max(100).default('RYAD YAZIDI'),
  tags: z.array(z.string().max(32)).max(12).default(['ISO-3952', 'SysML']),
  payload: z.record(z.string(), z.unknown()),
  sparkConfig: z
    .object({
      doomBgEnabled: z.boolean().default(true),
      doomIntensity: z.number().min(0).max(100).default(65),
      activeTheme: z.enum(['si-studio', 'si-spark']).default('si-studio'),
    })
    .optional(),
});

export const ApiUpdateProjectSchema = z.object({
  name: z.string().min(2).max(160).optional(),
  description: z.string().max(1000).optional(),
  tags: z.array(z.string().max(32)).max(12).optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
  commitMessage: z.string().max(240).optional(),
  createSnapshot: z.boolean().default(false),
  author: z.string().max(100).default('RYAD YAZIDI'),
});

export const ApiCreateSnapshotSchema = z.object({
  label: z.string().min(1).max(160),
  author: z.string().min(1).max(100).default('RYAD YAZIDI'),
  payload: z.record(z.string(), z.unknown()),
});

export const ApiCreateRoomSchema = z.object({
  roomId: z
    .string()
    .regex(/^[A-Z0-9-]{4,32}$/, 'Format room attendu : 4-32 caractères A-Z, 0-9, -')
    .optional(),
  projectId: z.string().max(80).optional(),
  title: z.string().min(2).max(120).default('Session SI-Studio Live'),
  hostName: z.string().min(1).max(80).default('RYAD YAZIDI'),
});

export const ApiJoinRoomSchema = z.object({
  clientId: z.string().min(2).max(80),
  displayName: z.string().min(1).max(80),
  avatarId: z.string().max(40).default('manager'),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#00F5D4'),
  activeWorkshop: z.string().max(40).default('kinematics'),
  selectedElementId: z.string().max(64).nullable().default(null),
});

export const ApiRoomEventSchema = z.object({
  clientId: z.string().min(2).max(80),
  actor: z.string().min(1).max(80),
  kind: LiveEventKindSchema,
  summary: z.string().min(1).max(400),
  yjsUpdateBase64: z.string().max(2_000_000).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});

export const ApiRoomLockSchema = z.object({
  clientId: z.string().min(2).max(80),
  ownerName: z.string().min(1).max(80),
  elementId: z.string().min(1).max(64),
  elementLabel: z.string().min(1).max(120),
  action: z.enum(['acquire', 'release']),
  ttlMs: z.number().int().min(3000).max(120_000).default(25_000),
});

export const ApiAgentRunRequestSchema = z.object({
  agentId: SiSparkAgentIdSchema,
  prompt: z.string().min(2).max(4000),
  systemPromptOverride: z.string().max(6000).optional(),
  model: z.string().min(2).max(80).default('gemini-2.5-flash'),
  temperature: z.number().min(0).max(2).default(0.2),
  projectContext: z.record(z.string(), z.unknown()).optional(),
  roomId: z.string().max(32).optional(),
  actor: z.string().max(80).default('RYAD YAZIDI'),
});

/**
 * Helper uniforme pour formater proprement les erreurs Zod v4.
 */
export function formatZodIssues(err: z.ZodError): Array<{ path: string; message: string; code: string }> {
  return err.issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.join('.') : '$root',
    message: issue.message,
    code: String(issue.code),
  }));
}

export function validateWithSchema<T>(
  schema: z.ZodType<T>,
  raw: unknown
): { ok: true; data: T } | { ok: false; issues: Array<{ path: string; message: string; code: string }> } {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { ok: true, data: parsed.data };
  return { ok: false, issues: formatZodIssues(parsed.error) };
}
