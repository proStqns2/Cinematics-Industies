import { z } from 'zod';
import { MechanismSchema } from '../kinematics/MechanismSchema.ts';

export const Vector3Schema = z.tuple([z.number().finite().min(-1_000_000).max(1_000_000), z.number().finite().min(-1_000_000).max(1_000_000), z.number().finite().min(-1_000_000).max(1_000_000)]);
export const TransformSchema = z.object({
  position: Vector3Schema.default([0, 0, 0]),
  rotation: Vector3Schema.default([0, 0, 0]),
  scale: Vector3Schema.default([1, 1, 1]),
}).strict().superRefine((transform, ctx) => {
  transform.scale.forEach((value, axis) => {
    if (Math.abs(value) > 10_000) ctx.addIssue({ code: 'custom', path: ['scale', axis], message: 'Scale magnitude exceeds the scene safety limit.' });
  });
});

export const PrimitiveGeometrySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('box'), width: z.number().positive().max(100_000).default(1), height: z.number().positive().max(100_000).default(1), depth: z.number().positive().max(100_000).default(1) }).strict(),
  z.object({ kind: z.literal('sphere'), radius: z.number().positive().max(100_000).default(0.5), widthSegments: z.number().int().min(3).max(128).default(24), heightSegments: z.number().int().min(2).max(128).default(16) }).strict(),
  z.object({ kind: z.literal('cylinder'), radiusTop: z.number().nonnegative().max(100_000).default(0.5), radiusBottom: z.number().nonnegative().max(100_000).default(0.5), height: z.number().positive().max(100_000).default(1), radialSegments: z.number().int().min(3).max(256).default(24) }).strict(),
  z.object({ kind: z.literal('plane'), width: z.number().positive().max(100_000).default(1), height: z.number().positive().max(100_000).default(1) }).strict(),
  z.object({ kind: z.literal('torus'), radius: z.number().positive().max(100_000).default(0.5), tube: z.number().positive().max(100_000).default(0.15) }).strict(),
]);

export const MeshComponentSchema = z.object({
  type: z.literal('mesh'),
  geometry: PrimitiveGeometrySchema,
  material: z.object({
    color: z.string().regex(/^#[\da-fA-F]{6}$/).default('#38bdf8'),
    roughness: z.number().min(0).max(1).default(0.48),
    metalness: z.number().min(0).max(1).default(0.05),
    wireframe: z.boolean().default(false),
  }).strict().default({ color: '#38bdf8', roughness: 0.48, metalness: 0.05, wireframe: false }),
}).strict();

export const PhysicsBodyComponentSchema = z.object({
  type: z.literal('physicsBody'),
  bodyType: z.enum(['fixed', 'dynamic', 'kinematicPosition']).default('dynamic'),
  massKg: z.number().positive().max(1_000_000).default(1),
  friction: z.number().min(0).max(1).default(0.6),
  restitution: z.number().min(0).max(1).default(0.05),
}).strict();
export const SceneComponentSchema = z.discriminatedUnion('type', [MeshComponentSchema, PhysicsBodyComponentSchema]);

export const SceneObjectSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(120),
  type: z.enum(['object3d', 'camera', 'light', 'group']),
  parentId: z.string().min(1).max(120).nullable().default(null),
  transform: TransformSchema.default({ position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }),
  components: z.array(SceneComponentSchema).max(32).default([]),
  visible: z.boolean().default(true),
  enabled: z.boolean().default(true),
  metadata: z.record(z.string(), z.unknown()).default({}),
}).strict();

export const SceneDocumentSchema = z.object({
  id: z.string().min(1).max(120),
  projectId: z.string().min(1).max(120),
  name: z.string().min(1).max(120),
  schemaVersion: z.union([z.literal(1), z.literal(2)]).default(2),
  unit: z.enum(['m', 'mm']).default('m'),
  objects: z.array(SceneObjectSchema).max(20_000).default([]),
  mechanism: MechanismSchema.default({ groundBodyId: null, joints: [], traceability: [] }),
  metadata: z.record(z.string(), z.unknown()).default({}),
}).strict().superRefine((scene, ctx) => {
  const ids = new Set<string>();
  scene.objects.forEach((obj, index) => {
    if (ids.has(obj.id)) ctx.addIssue({ code: 'custom', path: ['objects', index, 'id'], message: `Duplicate object id: ${obj.id}` });
    ids.add(obj.id);
  });
  const objectById = new Map(scene.objects.map((obj) => [obj.id, obj]));
  const indexById = new Map(scene.objects.map((obj, index) => [obj.id, index]));
  if (scene.mechanism.groundBodyId && (!objectById.has(scene.mechanism.groundBodyId) || objectById.get(scene.mechanism.groundBodyId)?.parentId)) {
    ctx.addIssue({ code: 'custom', path: ['mechanism', 'groundBodyId'], message: 'La classe d’équivalence de bâti doit être un objet racine de la scène.' });
  }
  scene.mechanism.joints.forEach((joint, index) => {
    for (const [key, bodyId] of [['bodyA', joint.bodyA], ['bodyB', joint.bodyB]] as const) {
      const body = objectById.get(bodyId);
      if (!body || body.parentId) ctx.addIssue({ code: 'custom', path: ['mechanism', 'joints', index, key], message: `La classe d’équivalence ${bodyId} doit être un objet racine (groupe ou corps isolé).` });
    }
  });
  for (const obj of scene.objects) {
    if (obj.parentId && !objectById.has(obj.parentId)) {
      ctx.addIssue({ code: 'custom', path: ['objects', indexById.get(obj.id) ?? 0, 'parentId'], message: `Parent does not exist: ${obj.parentId}` });
    }
  }
  // Each node has at most one parent, so iterative path coloring detects cycles in O(n) without recursion.
  const state = new Map<string, 1 | 2>();
  for (const obj of scene.objects) {
    if (state.get(obj.id) === 2) continue;
    const path: string[] = [];
    let cursor: string | null = obj.id;
    while (cursor && objectById.has(cursor) && state.get(cursor) !== 2) {
      if (state.get(cursor) === 1) {
        ctx.addIssue({ code: 'custom', path: ['objects', indexById.get(cursor) ?? 0, 'parentId'], message: 'Scene object parent cycle detected.' });
        break;
      }
      state.set(cursor, 1);
      path.push(cursor);
      cursor = objectById.get(cursor)?.parentId ?? null;
    }
    for (const id of path) state.set(id, 2);
  }
});

export type Transform3 = z.infer<typeof TransformSchema>;
export type PrimitiveGeometry = z.infer<typeof PrimitiveGeometrySchema>;
export type MeshComponent = z.infer<typeof MeshComponentSchema>;
export type SceneComponent = z.infer<typeof SceneComponentSchema>;
export type SceneObject = z.infer<typeof SceneObjectSchema>;
export type SceneDocument = z.infer<typeof SceneDocumentSchema>;

export function createEmptyScene(projectId = 'si-systems-local-project'): SceneDocument {
  return SceneDocumentSchema.parse({
    id: 'main-scene', projectId, name: 'Main Scene', schemaVersion: 2, unit: 'm', objects: [], mechanism: { groundBodyId: null, joints: [] }, metadata: {},
  });
}
