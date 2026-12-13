import { z } from 'zod';

export const NORMALIZED_JOINTS = [
  'pivot', 'glissiere', 'pivot_glissant', 'helicoidale', 'rotule',
  'lineaire_annulaire', 'lineaire_rectiligne', 'ponctuelle', 'appui_plan', 'encastrement',
] as const;
export type NormalizedJointType = (typeof NORMALIZED_JOINTS)[number];

export const JOINT_LABELS: Record<NormalizedJointType, string> = {
  pivot: 'Pivot', glissiere: 'Glissière', pivot_glissant: 'Pivot glissant', helicoidale: 'Hélicoïdale',
  rotule: 'Rotule', lineaire_annulaire: 'Linéaire annulaire', lineaire_rectiligne: 'Linéaire rectiligne',
  ponctuelle: 'Ponctuelle', appui_plan: 'Appui plan', encastrement: 'Encastrement',
};

const Vector3Schema = z.tuple([
  z.number().finite().min(-1_000_000).max(1_000_000),
  z.number().finite().min(-1_000_000).max(1_000_000),
  z.number().finite().min(-1_000_000).max(1_000_000),
]);

export const KinematicJointSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().trim().min(1).max(120),
  type: z.enum(NORMALIZED_JOINTS),
  bodyA: z.string().min(1).max(120),
  bodyB: z.string().min(1).max(120),
  anchorA: Vector3Schema.default([0, 0, 0]),
  anchorB: Vector3Schema.default([0, 0, 0]),
  axis: Vector3Schema.default([0, 0, 1]),
  pitchMmPerTurn: z.number().finite().min(0).max(1_000_000).default(0),
  color: z.string().regex(/^#[\da-fA-F]{6}$/).default('#22d3ee'),
  notes: z.string().max(1_000).default(''),
}).strict().superRefine((joint, ctx) => {
  if (joint.bodyA === joint.bodyB) ctx.addIssue({ code: 'custom', path: ['bodyB'], message: 'Une liaison doit relier deux classes d’équivalence distinctes.' });
  if (Math.hypot(...joint.axis) < 1e-9) ctx.addIssue({ code: 'custom', path: ['axis'], message: 'L’axe de liaison ne peut pas être nul.' });
  if (joint.type === 'helicoidale' && joint.pitchMmPerTurn <= 0) ctx.addIssue({ code: 'custom', path: ['pitchMmPerTurn'], message: 'Une liaison hélicoïdale exige un pas positif.' });
});

export const MechanismSchema = z.object({
  groundBodyId: z.string().min(1).max(120).nullable().default(null),
  joints: z.array(KinematicJointSchema).max(500).default([]),
  traceability: z.array(z.object({
    id: z.string().min(1).max(120),
    sourceId: z.string().min(1).max(120),
    targetId: z.string().min(1).max(120),
    relation: z.enum(['satisfies', 'allocated-to']),
  }).strict()).max(2_000).default([]),
}).strict().superRefine((mechanism, ctx) => {
  const ids = new Set<string>();
  mechanism.joints.forEach((joint, index) => {
    if (ids.has(joint.id)) ctx.addIssue({ code: 'custom', path: ['joints', index, 'id'], message: `Identifiant de liaison dupliqué : ${joint.id}` });
    ids.add(joint.id);
  });
});

export type KinematicJoint = z.infer<typeof KinematicJointSchema>;
export type Mechanism = z.infer<typeof MechanismSchema>;

export const JOINT_DOF: Record<NormalizedJointType, number> = {
  pivot: 1, glissiere: 1, pivot_glissant: 2, helicoidale: 1, rotule: 3,
  lineaire_annulaire: 2, lineaire_rectiligne: 2, ponctuelle: 5, appui_plan: 3, encastrement: 0,
};

export interface StructuralAnalysis {
  bodyCount: number;
  jointCount: number;
  components: number;
  gamma: number;
  usefulMobilityEstimate: number;
  constraintUnknowns: number;
  equationsEs: number;
  hyperstaticDegreeEstimate: number;
  assumptions: string[];
}

/** Graph count and Grübler-style count only; it does not detect dependent constraints or singularities. */
export function analyzeMechanism(bodyIds: string[], mechanism: Mechanism): StructuralAnalysis {
  const ids = [...new Set(bodyIds)];
  const parent = new Map(ids.map((id) => [id, id]));
  const find = (id: string): string => {
    const p = parent.get(id);
    if (!p || p === id) return id;
    const root = find(p);
    parent.set(id, root);
    return root;
  };
  let validJointCount = 0;
  let sumJointDof = 0;
  let constraintUnknowns = 0;
  for (const joint of mechanism.joints) {
    if (!parent.has(joint.bodyA) || !parent.has(joint.bodyB)) continue;
    const a = find(joint.bodyA);
    const b = find(joint.bodyB);
    if (a !== b) parent.set(a, b);
    validJointCount += 1;
    const dof = JOINT_DOF[joint.type];
    sumJointDof += dof;
    constraintUnknowns += 6 - dof;
  }
  const components = new Set(ids.map(find)).size;
  const gamma = Math.max(0, validJointCount - ids.length + components);
  const movingBodies = Math.max(0, ids.length - (mechanism.groundBodyId && ids.includes(mechanism.groundBodyId) ? 1 : 0));
  const usefulMobilityEstimate = Math.max(0, 6 * movingBodies - constraintUnknowns);
  // Es is the independent rigid-body equation count, not the loop-closure count:
  // Es = 6(N-c); since γ = L-N+c, this yields h = m + Ns - Es.
  const equationsEs = 6 * Math.max(0, ids.length - components);
  const hyperstaticDegreeEstimate = usefulMobilityEstimate + constraintUnknowns - equationsEs;
  return {
    bodyCount: ids.length, jointCount: validJointCount, components, gamma,
    usefulMobilityEstimate, constraintUnknowns, equationsEs, hyperstaticDegreeEstimate,
    assumptions: [
      'Comptage spatial idéal : 6 équations par boucle indépendante et réactions idéales par liaison.',
      'Le rang des contraintes, les redondances géométriques, les jeux et les singularités ne sont pas résolus par ce comptage.',
      'La mobilité affichée est une estimation de Grübler, pas un résultat de solveur géométrique.',
    ],
  };
}
