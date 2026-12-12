import { z } from 'zod';
import { PhysicsBodyComponentSchema, SceneComponentSchema, SceneObjectSchema, TransformSchema } from '../model/SceneSchema.ts';
import { MechanismSchema } from '../kinematics/MechanismSchema.ts';

const CommandMetaSchema = z.object({
  protocolVersion: z.literal(1),
  projectId: z.string().min(1).max(120),
  sceneId: z.string().min(1).max(120),
  executionId: z.string().min(1).max(120),
  operationId: z.string().min(1).max(120),
}).strict();

export const SceneCommandSchema = z.discriminatedUnion('type', [
  CommandMetaSchema.extend({ type: z.literal('CREATE_OBJECT'), object: SceneObjectSchema }),
  CommandMetaSchema.extend({ type: z.literal('DELETE_OBJECT'), targetObjectId: z.string().min(1).max(120) }),
  CommandMetaSchema.extend({ type: z.literal('RENAME_OBJECT'), targetObjectId: z.string().min(1).max(120), name: z.string().trim().min(1).max(120) }),
  CommandMetaSchema.extend({ type: z.literal('SET_TRANSFORM'), targetObjectId: z.string().min(1).max(120), transform: TransformSchema }),
  CommandMetaSchema.extend({ type: z.literal('SET_VISIBILITY'), targetObjectId: z.string().min(1).max(120), visible: z.boolean() }),
  CommandMetaSchema.extend({ type: z.literal('SET_PARENT'), targetObjectId: z.string().min(1).max(120), parentId: z.string().min(1).max(120).nullable() }),
  CommandMetaSchema.extend({ type: z.literal('ADD_COMPONENT'), targetObjectId: z.string().min(1).max(120), component: SceneComponentSchema }),
  CommandMetaSchema.extend({ type: z.literal('REMOVE_COMPONENT'), targetObjectId: z.string().min(1).max(120), componentIndex: z.number().int().min(0).max(31) }),
  CommandMetaSchema.extend({ type: z.literal('SET_PHYSICS_BODY'), targetObjectId: z.string().min(1).max(120), componentIndex: z.number().int().min(0).max(31), component: PhysicsBodyComponentSchema }),
  CommandMetaSchema.extend({ type: z.literal('SET_MATERIAL'), targetObjectId: z.string().min(1).max(120), componentIndex: z.number().int().min(0).max(31).default(0), material: z.object({ color: z.string().regex(/^#[\da-fA-F]{6}$/), roughness: z.number().min(0).max(1), metalness: z.number().min(0).max(1), wireframe: z.boolean() }).strict() }),
  CommandMetaSchema.extend({ type: z.literal('SET_MECHANISM'), mechanism: MechanismSchema }),
]);

export type SceneCommand = z.infer<typeof SceneCommandSchema>;
type WithoutCommandMetadata<Command> = Command extends unknown
  ? Omit<Command, 'protocolVersion' | 'projectId' | 'sceneId' | 'executionId' | 'operationId'>
  : never;
export type SceneCommandInput = WithoutCommandMetadata<z.input<typeof SceneCommandSchema>>;

export const SceneCommandBatchSchema = z.object({
  protocolVersion: z.literal(1),
  projectId: z.string().min(1).max(120),
  sceneId: z.string().min(1).max(120),
  executionId: z.string().min(1).max(120),
  commands: z.array(SceneCommandSchema).max(2_000),
}).strict();

export const ExecutionRequestSchema = z.object({
  protocolVersion: z.literal(1),
  executionId: z.string().min(1).max(120),
  projectId: z.string().min(1).max(120),
  sceneId: z.string().min(1).max(120),
  languageId: z.enum(['javascript', 'typescript']),
  source: z.string().max(256_000),
  timeoutMs: z.number().int().min(100).max(15_000).default(3_000),
}).strict();

export type ExecutionRequest = z.infer<typeof ExecutionRequestSchema>;
