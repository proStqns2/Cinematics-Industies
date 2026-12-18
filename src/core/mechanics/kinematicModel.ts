import { z } from 'zod';

export const KINEMATIC_MODEL_VERSION = 1 as const;
export const MECHANISM_JOINT_TYPES = [
  'fixed', 'revolute', 'prismatic', 'helical', 'cylindrical', 'spherical', 'universal',
  'planarPair', 'lineContactRectilinear', 'lineContactSphereCylinder', 'pointContactSpherePlane',
  'planarRevolute', 'planarPrismatic', 'planarPointContact',
] as const;
export type MechanismJointType = (typeof MECHANISM_JOINT_TYPES)[number];
export type MechanismMode = 'planar' | 'spatial';

export const MechanismVector3Schema = z.tuple([
  z.number().finite().min(-1_000_000).max(1_000_000),
  z.number().finite().min(-1_000_000).max(1_000_000),
  z.number().finite().min(-1_000_000).max(1_000_000),
]);

const LocalFrameSchema = z.object({
  origin: MechanismVector3Schema,
  // Orthonormal basis expressed in the parent frame; avoids silently accepting malformed rotations.
  xAxis: MechanismVector3Schema,
  yAxis: MechanismVector3Schema,
  zAxis: MechanismVector3Schema,
}).strict();

const MassPropertiesSchema = z.object({
  massKg: z.number().finite().positive().max(1_000_000).optional(),
  inertiaKgM2: z.tuple([
    z.number().finite().nonnegative().max(1e12), z.number().finite().nonnegative().max(1e12), z.number().finite().nonnegative().max(1e12),
    z.number().finite().max(1e12), z.number().finite().max(1e12), z.number().finite().max(1e12),
  ]).optional(),
}).strict();

export const MechanismBodySchema = z.object({
  id: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(160),
  role: z.enum(['ground', 'input', 'output', 'intermediate']),
  localFrame: LocalFrameSchema,
  massProperties: MassPropertiesSchema.optional(),
  sourcePartIds: z.array(z.string().min(1).max(160)).max(500).default([]),
  sysmlBlockId: z.string().min(1).max(160).optional(),
  sceneObjectId: z.string().min(1).max(160).optional(),
}).strict();

export const MechanismJointSchema = z.object({
  id: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(160),
  type: z.enum(MECHANISM_JOINT_TYPES),
  bodyAId: z.string().min(1).max(120),
  bodyBId: z.string().min(1).max(120),
  applicationPoint: MechanismVector3Schema,
  axis: MechanismVector3Schema,
  secondaryAxis: MechanismVector3Schema.optional(),
  pitchMmPerTurn: z.number().finite().positive().max(1_000_000).optional(),
  clearanceMm: z.number().finite().nonnegative().max(1_000_000).optional(),
  parameters: z.record(z.string(), z.number().finite()).default({}),
  notes: z.string().max(1_000).default(''),
}).strict().superRefine((joint, ctx) => {
  if (joint.bodyAId === joint.bodyBId) ctx.addIssue({ code: 'custom', path: ['bodyBId'], message: 'Une liaison doit connecter deux solides distincts.' });
  if (joint.type === 'helical' && joint.pitchMmPerTurn === undefined) {
    ctx.addIssue({ code: 'custom', path: ['pitchMmPerTurn'], message: 'La liaison hélicoïdale requiert son pas; rotation et translation sont liées et comptent pour un DDL indépendant.' });
  }
  if (joint.type === 'lineContactRectilinear' || joint.type === 'universal') {
    if (!joint.secondaryAxis) ctx.addIssue({ code: 'custom', path: ['secondaryAxis'], message: 'Ce type de liaison requiert un deuxième axe.' });
  }
});

export const MechanismActuatorSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().trim().min(1).max(160),
  type: z.enum(['rotaryMotor', 'linearActuator', 'spring', 'damper', 'encoder']),
  bodyId: z.string().min(1).max(120).optional(),
  jointId: z.string().min(1).max(120).optional(),
  coordinate: z.enum(['translation', 'rotation']).optional(),
  parameters: z.record(z.string(), z.number().finite()).default({}),
  unit: z.string().min(1).max(32).optional(),
}).strict().superRefine((actuator, ctx) => {
  if (!actuator.bodyId && !actuator.jointId) ctx.addIssue({ code: 'custom', path: ['jointId'], message: 'Un actionneur/capteur doit référencer un solide ou une liaison.' });
  if (actuator.type === 'rotaryMotor' && actuator.coordinate === 'translation') ctx.addIssue({ code: 'custom', path: ['coordinate'], message: 'Un moteur rotatif pilote une coordonnée angulaire.' });
  if (actuator.type === 'linearActuator' && actuator.coordinate === 'rotation') ctx.addIssue({ code: 'custom', path: ['coordinate'], message: 'Un vérin pilote une coordonnée de translation.' });
});

export const MechanismReferenceFrameSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().trim().min(1).max(160),
  bodyId: z.string().min(1).max(120).nullable(),
  transform: LocalFrameSchema,
}).strict();

export const MechanismDimensionSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().trim().min(1).max(160),
  value: z.number().finite(),
  unit: z.enum(['m', 'mm', 'rad', 'deg', 'N', 'Nm']),
  minimum: z.number().finite().optional(),
  maximum: z.number().finite().optional(),
  bodyIds: z.array(z.string().min(1).max(120)).min(1).max(4),
  jointId: z.string().min(1).max(120).optional(),
}).strict().superRefine((dimension, ctx) => {
  if (dimension.minimum !== undefined && dimension.value < dimension.minimum) ctx.addIssue({ code: 'custom', path: ['value'], message: 'La valeur est sous la borne minimale.' });
  if (dimension.maximum !== undefined && dimension.value > dimension.maximum) ctx.addIssue({ code: 'custom', path: ['value'], message: 'La valeur dépasse la borne maximale.' });
  if (dimension.minimum !== undefined && dimension.maximum !== undefined && dimension.minimum > dimension.maximum) ctx.addIssue({ code: 'custom', path: ['maximum'], message: 'La borne maximale doit être supérieure ou égale à la borne minimale.' });
});

export const MechanismMotionSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().trim().min(1).max(160),
  role: z.enum(['input', 'output']),
  jointId: z.string().min(1).max(120),
  coordinate: z.enum(['translation', 'rotation']),
  value: z.number().finite().optional(),
  velocity: z.number().finite().optional(),
  unit: z.enum(['m', 'mm', 'rad', 'deg', 'm/s', 'rad/s']),
}).strict();

export const KinematicModelV1Schema = z.object({
  schemaVersion: z.literal(KINEMATIC_MODEL_VERSION),
  id: z.string().trim().min(1).max(160),
  name: z.string().trim().min(1).max(200),
  mode: z.enum(['planar', 'spatial']),
  groundBodyId: z.string().min(1).max(120),
  bodies: z.array(MechanismBodySchema).min(1).max(500),
  joints: z.array(MechanismJointSchema).max(1_000),
  actuators: z.array(MechanismActuatorSchema).max(500).default([]),
  referenceFrames: z.array(MechanismReferenceFrameSchema).max(500).default([]),
  dimensions: z.array(MechanismDimensionSchema).max(2_000).default([]),
  motions: z.array(MechanismMotionSchema).max(500).default([]),
  metadata: z.record(z.string(), z.union([z.string().max(10_000), z.number().finite(), z.boolean(), z.null()])).default({}),
}).strict().superRefine((model, ctx) => {
  const bodyById = uniqueIds(model.bodies, 'bodies', ctx);
  const jointById = uniqueIds(model.joints, 'joints', ctx);
  const actuatorIds = uniqueIds(model.actuators, 'actuators', ctx);
  uniqueIds(model.referenceFrames, 'referenceFrames', ctx);
  uniqueIds(model.dimensions, 'dimensions', ctx);
  uniqueIds(model.motions, 'motions', ctx);
  void actuatorIds;

  const groundBodies = model.bodies.filter((body) => body.role === 'ground');
  if (groundBodies.length !== 1) ctx.addIssue({ code: 'custom', path: ['bodies'], message: `Un mécanisme doit contenir exactement un bâti; ${groundBodies.length} déclaré(s).` });
  if (groundBodies[0]?.id !== model.groundBodyId) ctx.addIssue({ code: 'custom', path: ['groundBodyId'], message: 'groundBodyId doit référencer l’unique solide de rôle ground.' });
  if (!bodyById.has(model.groundBodyId)) ctx.addIssue({ code: 'custom', path: ['groundBodyId'], message: 'Le bâti référencé n’existe pas.' });

  model.bodies.forEach((body, index) => validateOrthonormalFrame(body.localFrame, ['bodies', index, 'localFrame'], ctx));
  for (const [index, joint] of model.joints.entries()) {
    if (!bodyById.has(joint.bodyAId)) ctx.addIssue({ code: 'custom', path: ['joints', index, 'bodyAId'], message: `Solide inconnu: ${joint.bodyAId}.` });
    if (!bodyById.has(joint.bodyBId)) ctx.addIssue({ code: 'custom', path: ['joints', index, 'bodyBId'], message: `Solide inconnu: ${joint.bodyBId}.` });
    validateUnitVector(joint.axis, ['joints', index, 'axis'], ctx);
    if (joint.secondaryAxis) {
      validateUnitVector(joint.secondaryAxis, ['joints', index, 'secondaryAxis'], ctx);
      const dot = dot3(joint.axis, joint.secondaryAxis);
      if (Math.abs(dot) > 1e-5) ctx.addIssue({ code: 'custom', path: ['joints', index, 'secondaryAxis'], message: 'Les axes primaire et secondaire doivent être orthogonaux.' });
    }
    if (model.mode === 'planar' && !jointDofForMode(joint.type, 'planar')) {
      ctx.addIssue({ code: 'custom', path: ['joints', index, 'type'], message: `La liaison ${joint.type} n’est pas définie pour un modèle plan.` });
    }
  }
  for (const [index, frame] of model.referenceFrames.entries()) {
    if (frame.bodyId !== null && !bodyById.has(frame.bodyId)) ctx.addIssue({ code: 'custom', path: ['referenceFrames', index, 'bodyId'], message: `Solide de repère inconnu: ${frame.bodyId}.` });
    validateOrthonormalFrame(frame.transform, ['referenceFrames', index, 'transform'], ctx);
  }
  for (const [index, actuator] of model.actuators.entries()) {
    if (actuator.bodyId && !bodyById.has(actuator.bodyId)) ctx.addIssue({ code: 'custom', path: ['actuators', index, 'bodyId'], message: `Solide d’actionneur inconnu: ${actuator.bodyId}.` });
    if (actuator.jointId && !jointById.has(actuator.jointId)) ctx.addIssue({ code: 'custom', path: ['actuators', index, 'jointId'], message: `Liaison d’actionneur inconnue: ${actuator.jointId}.` });
  }
  for (const [index, dimension] of model.dimensions.entries()) {
    for (const bodyId of dimension.bodyIds) if (!bodyById.has(bodyId)) ctx.addIssue({ code: 'custom', path: ['dimensions', index, 'bodyIds'], message: `Solide de contrainte dimensionnelle inconnu: ${bodyId}.` });
    if (dimension.jointId && !jointById.has(dimension.jointId)) ctx.addIssue({ code: 'custom', path: ['dimensions', index, 'jointId'], message: `Liaison de contrainte dimensionnelle inconnue: ${dimension.jointId}.` });
  }
  for (const [index, motion] of model.motions.entries()) {
    if (!jointById.has(motion.jointId)) ctx.addIssue({ code: 'custom', path: ['motions', index, 'jointId'], message: `Liaison de mouvement inconnue: ${motion.jointId}.` });
  }

  if (bodyById.size === model.bodies.length && groundBodies.length === 1) {
    const components = countComponents([...bodyById.keys()], model.joints);
    if (model.bodies.length > 1 && components !== 1) ctx.addIssue({ code: 'custom', path: ['joints'], message: `Le graphe de liaisons doit être connexe; ${components} composantes détectées.` });
  }
});

export type KinematicModelV1 = z.infer<typeof KinematicModelV1Schema>;
export type MechanismBody = z.infer<typeof MechanismBodySchema>;
export type MechanismJoint = z.infer<typeof MechanismJointSchema>;

export interface MobilityEstimate {
  mode: MechanismMode;
  bodies: number;
  joints: number;
  components: number;
  cyclomaticNumber: number;
  jointDegreesOfFreedom: number;
  constraintCountEstimate: number;
  grueblerMobilityEstimate: number;
  usefulMobility: null;
  internalMobility: null;
  hyperstaticity: null;
  status: 'structurally-valid-estimate';
  explanation: string[];
}

/** Independent kinematic freedoms per normalized ideal joint. Null means unsupported in that analysis mode. */
export type JointMotionAxis = 'tx' | 'ty' | 'tz' | 'rx' | 'ry' | 'rz';
export interface JointFreedomDefinition {
  independentDof: number;
  /** Allowed components expressed in the joint's local frame (z is the primary axis). */
  allowedComponents: JointMotionAxis[];
  coupling?: 'helical-rotation-translation';
}
interface JointFreedomByMode { spatial: JointFreedomDefinition; planar: JointFreedomDefinition | null }
const freedom = (independentDof: number, allowedComponents: JointMotionAxis[], coupling?: JointFreedomDefinition['coupling']): JointFreedomDefinition => ({ independentDof, allowedComponents, ...(coupling ? { coupling } : {}) });

export const JOINT_DOF_TABLE: Readonly<Record<MechanismJointType, JointFreedomByMode>> = {
  fixed: { spatial: freedom(0, []), planar: null },
  revolute: { spatial: freedom(1, ['rz']), planar: freedom(1, ['rz']) },
  prismatic: { spatial: freedom(1, ['tz']), planar: freedom(1, ['tx']) },
  helical: { spatial: freedom(1, ['rz', 'tz'], 'helical-rotation-translation'), planar: null },
  cylindrical: { spatial: freedom(2, ['rz', 'tz']), planar: null },
  spherical: { spatial: freedom(3, ['rx', 'ry', 'rz']), planar: null },
  universal: { spatial: freedom(2, ['rx', 'ry']), planar: null },
  planarPair: { spatial: freedom(3, ['tx', 'ty', 'rz']), planar: null },
  lineContactRectilinear: { spatial: freedom(4, ['tx', 'ty', 'rx', 'ry']), planar: null },
  lineContactSphereCylinder: { spatial: freedom(4, ['tz', 'rx', 'ry', 'rz']), planar: null },
  pointContactSpherePlane: { spatial: freedom(5, ['tx', 'ty', 'rx', 'ry', 'rz']), planar: null },
  planarRevolute: { spatial: freedom(1, ['rz']), planar: freedom(1, ['rz']) },
  planarPrismatic: { spatial: freedom(1, ['tx']), planar: freedom(1, ['tx']) },
  planarPointContact: { spatial: freedom(2, ['tx', 'rz']), planar: freedom(2, ['tx', 'rz']) },
};

export function jointFreedomForMode(type: MechanismJointType, mode: MechanismMode): JointFreedomDefinition | null {
  return JOINT_DOF_TABLE[type][mode];
}

export function jointDofForMode(type: MechanismJointType, mode: MechanismMode): number | null {
  return jointFreedomForMode(type, mode)?.independentDof ?? null;
}

/** Returns only a Grübler structural estimate. Constraint rank/hyperstaticity require a separately verified Jacobian. */
export function estimateMobility(input: unknown): MobilityEstimate {
  const model = KinematicModelV1Schema.parse(input);
  const freedoms = model.joints.map((joint) => jointDofForMode(joint.type, model.mode));
  if (freedoms.some((value) => value === null)) throw new Error('Le modèle contient une liaison sans formule de mobilité pour ce mode.');
  const numericFreedoms = freedoms.filter((value): value is number => value !== null);
  const jointDegreesOfFreedom = numericFreedoms.reduce((sum, value) => sum + value, 0);
  const components = countComponents(model.bodies.map((body) => body.id), model.joints);
  const cyclomaticNumber = Math.max(0, model.joints.length - model.bodies.length + components);
  const dimension = model.mode === 'planar' ? 3 : 6;
  const grueblerMobilityEstimate = dimension * Math.max(0, model.bodies.length - components) - (dimension * model.joints.length - jointDegreesOfFreedom);
  return {
    mode: model.mode,
    bodies: model.bodies.length,
    joints: model.joints.length,
    components,
    cyclomaticNumber,
    jointDegreesOfFreedom,
    constraintCountEstimate: dimension * model.joints.length - jointDegreesOfFreedom,
    grueblerMobilityEstimate,
    usefulMobility: null,
    internalMobility: null,
    hyperstaticity: null,
    status: 'structurally-valid-estimate',
    explanation: [
      `Comptage ${model.mode === 'planar' ? 'plan' : 'spatial'} idéal de Grübler : ${dimension} coordonnées par solide libre, avant analyse du rang des contraintes.`,
      'La mobilité utile/interne et le degré d’hyperstatisme restent indéterminés sans Jacobienne contrainte validée et classification des mobilités internes.',
      'Le résultat n’est pas une validation normative, une preuve de fermeture géométrique ni un résultat de solveur cinématique.',
    ],
  };
}

export function validateKinematicModel(input: unknown): { ok: true; model: KinematicModelV1; mobility: MobilityEstimate } | { ok: false; issues: Array<{ path: string; message: string }> } {
  const parsed = KinematicModelV1Schema.safeParse(input);
  if (!parsed.success) return { ok: false, issues: parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })) };
  return { ok: true, model: parsed.data, mobility: estimateMobility(parsed.data) };
}

function uniqueIds<T extends { id: string }>(items: T[], path: string, ctx: z.RefinementCtx): Set<string> {
  const ids = new Set<string>();
  items.forEach((item, index) => {
    if (ids.has(item.id)) ctx.addIssue({ code: 'custom', path: [path, index, 'id'], message: `Identifiant dupliqué: ${item.id}.` });
    ids.add(item.id);
  });
  return ids;
}

function validateUnitVector(vector: number[], path: (string | number)[], ctx: z.RefinementCtx): void {
  const length = Math.hypot(...vector);
  if (length < 1e-9) ctx.addIssue({ code: 'custom', path, message: 'Un axe ne peut pas être nul.' });
  else if (Math.abs(length - 1) > 1e-5) ctx.addIssue({ code: 'custom', path, message: `L’axe doit être normalisé (norme attendue 1, reçue ${length.toFixed(6)}).` });
}

function validateOrthonormalFrame(frame: z.infer<typeof LocalFrameSchema>, path: (string | number)[], ctx: z.RefinementCtx): void {
  for (const [axisName, axis] of [['xAxis', frame.xAxis], ['yAxis', frame.yAxis], ['zAxis', frame.zAxis]] as const) validateUnitVector(axis, [...path, axisName], ctx);
  if (Math.abs(dot3(frame.xAxis, frame.yAxis)) > 1e-5 || Math.abs(dot3(frame.xAxis, frame.zAxis)) > 1e-5 || Math.abs(dot3(frame.yAxis, frame.zAxis)) > 1e-5) {
    ctx.addIssue({ code: 'custom', path, message: 'Le repère local doit être orthogonal.' });
  }
  const cross = [
    frame.xAxis[1] * frame.yAxis[2] - frame.xAxis[2] * frame.yAxis[1],
    frame.xAxis[2] * frame.yAxis[0] - frame.xAxis[0] * frame.yAxis[2],
    frame.xAxis[0] * frame.yAxis[1] - frame.xAxis[1] * frame.yAxis[0],
  ];
  if (dot3(cross, frame.zAxis) < 1 - 1e-5) ctx.addIssue({ code: 'custom', path, message: 'Le repère local doit être direct (x × y = z).'});
}

function dot3(a: number[], b: number[]): number { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

function perpendicularUnit(axis: number[]): number[] {
  const basis = Math.abs(axis[0]) <= Math.abs(axis[1]) && Math.abs(axis[0]) <= Math.abs(axis[2]) ? [1, 0, 0]
    : Math.abs(axis[1]) <= Math.abs(axis[2]) ? [0, 1, 0] : [0, 0, 1];
  const cross = [axis[1] * basis[2] - axis[2] * basis[1], axis[2] * basis[0] - axis[0] * basis[2], axis[0] * basis[1] - axis[1] * basis[0]];
  const length = Math.hypot(...cross);
  return cross.map((value) => value / length);
}

function countComponents(bodyIds: string[], joints: Array<Pick<MechanismJoint, 'bodyAId' | 'bodyBId'>>): number {
  if (!bodyIds.length) return 0;
  const adjacency = new Map(bodyIds.map((id) => [id, [] as string[]]));
  for (const joint of joints) {
    adjacency.get(joint.bodyAId)?.push(joint.bodyBId);
    adjacency.get(joint.bodyBId)?.push(joint.bodyAId);
  }
  const visited = new Set<string>();
  let components = 0;
  for (const id of bodyIds) {
    if (visited.has(id)) continue;
    components += 1;
    const queue = [id];
    visited.add(id);
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      for (const neighbor of adjacency.get(queue[cursor]) ?? []) if (!visited.has(neighbor)) { visited.add(neighbor); queue.push(neighbor); }
    }
  }
  return components;
}

/** Deterministic adapter for the common existing MechaProject shape. Unsupported compound joints fail closed. */
export function migrateMechaProjectV0(input: unknown): KinematicModelV1 {
  const legacy = z.object({
    id: z.string().min(1), name: z.string().min(1),
    solids: z.array(z.object({ id: z.string().min(1), name: z.string().min(1), isGround: z.boolean().optional(), massKg: z.number().finite().optional() }).passthrough()).min(1),
    joints: z.array(z.object({ id: z.string().optional(), name: z.string().optional(), type: z.string(), solid1: z.string(), solid2: z.string(), position: z.object({ x: z.number(), y: z.number(), z: z.number() }).optional(), axis: z.union([z.enum(['x', 'y', 'z', '-x', '-y', '-z']), z.object({ x: z.number(), y: z.number(), z: z.number() })]).optional(), pitchMm: z.number().optional() }).passthrough()),
  }).passthrough().parse(input);
  const groundIds = legacy.solids.filter((solid) => solid.isGround).map((solid) => solid.id);
  if (groundIds.length !== 1) throw new Error(`Migration refusée: un seul solide existant doit être marqué bâti (trouvé ${groundIds.length}).`);
  const axisMap: Record<string, number[]> = { x: [1, 0, 0], '-x': [-1, 0, 0], y: [0, 1, 0], '-y': [0, -1, 0], z: [0, 0, 1], '-z': [0, 0, -1] };
  const jointTypeMap: Record<string, MechanismJointType> = {
    encastrement: 'fixed', pivot: 'revolute', glissiere: 'prismatic', helicoidale: 'helical',
    pivot_glissant: 'cylindrical', rotule: 'spherical', rotule_doigt: 'universal',
    appui_plan: 'planarPair', lineaire_annulaire: 'lineContactSphereCylinder',
    lineaire_rectiligne: 'lineContactRectilinear', ponctuelle: 'pointContactSpherePlane',
    pivot_plan: 'planarRevolute', glissiere_plane: 'planarPrismatic', ponctuelle_plane: 'planarPointContact', cardan: 'universal',
  };
  const unsupported = legacy.joints.find((joint) => !jointTypeMap[joint.type]);
  if (unsupported) throw new Error(`Migration refusée: la liaison composée « ${unsupported.type} » n’a pas de cinématique normalisée v1.`);
  const bodies = legacy.solids.map((solid) => ({
    id: solid.id,
    name: solid.name,
    role: solid.id === groundIds[0] ? 'ground' as const : 'intermediate' as const,
    localFrame: { origin: [0, 0, 0], xAxis: [1, 0, 0], yAxis: [0, 1, 0], zAxis: [0, 0, 1] },
    ...(solid.massKg !== undefined ? { massProperties: { massKg: solid.massKg } } : {}),
  }));
  const joints = legacy.joints.map((joint, index) => {
    const type = jointTypeMap[joint.type];
    const axisInput = joint.axis ?? 'z';
    const rawAxis = Array.isArray(axisInput) ? axisInput : typeof axisInput === 'string' ? axisMap[axisInput] : [axisInput.x, axisInput.y, axisInput.z];
    const axisNorm = Math.hypot(...rawAxis);
    if (axisNorm < 1e-9) throw new Error(`Migration refusée: axe nul sur ${joint.id ?? `liaison ${index + 1}`}.`);
    const axis = rawAxis.map((component) => component / axisNorm);
    const secondaryAxis = type === 'universal' || type === 'lineContactRectilinear' ? perpendicularUnit(axis) : undefined;
    return {
      id: joint.id ?? `legacy-joint-${index + 1}`,
      name: joint.name ?? `Liaison ${index + 1}`,
      type,
      bodyAId: joint.solid1,
      bodyBId: joint.solid2,
      applicationPoint: joint.position ? [joint.position.x, joint.position.y, joint.position.z] : [0, 0, 0],
      axis,
      ...(secondaryAxis ? { secondaryAxis } : {}),
      ...(type === 'helical' ? { pitchMmPerTurn: joint.pitchMm ?? 1 } : {}),
    };
  });
  return KinematicModelV1Schema.parse({
    schemaVersion: KINEMATIC_MODEL_VERSION,
    id: legacy.id,
    name: legacy.name,
    mode: 'spatial',
    groundBodyId: groundIds[0],
    bodies,
    joints,
    actuators: [],
    referenceFrames: [],
    dimensions: [],
    motions: [],
    metadata: { migratedFrom: 'mecha-project-v0' },
  });
}
