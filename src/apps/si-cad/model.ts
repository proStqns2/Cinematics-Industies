import { z } from 'zod';

export const CAD_MODIFIER_KINDS = ['mirror', 'array', 'bevel'] as const;
export type CadModifierKind = (typeof CAD_MODIFIER_KINDS)[number];
export type CadPrimitiveKind = 'box' | 'cylinder' | 'sphere' | 'tube' | 'gear' | 'spring' | 'bracket' | 'belt' | 'mesh';
export type CadViewTab = 'viewport' | 'drawing' | 'features' | 'diagnostics';
export type CadShading = 'solid' | 'wireframe' | 'xray';

export interface CadModifier {
  id: string;
  kind: CadModifierKind;
  enabled: boolean;
  axis?: 'x' | 'y' | 'z';
  count?: number;
  offset?: number;
  width?: number;
  segments?: number;
}

export interface CadTransform {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

export interface CadPrimitiveParameters {
  width: number;
  height: number;
  depth: number;
  radius: number;
  segments: number;
  innerRadius: number;
  teeth: number;
  moduleMm: number;
  chamferMm: number;
  pitchMm: number;
  driveRadius: number;
  drivenRadius: number;
  centerDistance: number;
}

export interface CadObject {
  id: string;
  name: string;
  kind: CadPrimitiveKind;
  visible: boolean;
  suppressed: boolean;
  materialId: string;
  color: string;
  densityKgM3: number;
  transform: CadTransform;
  parameters: CadPrimitiveParameters;
  modifiers: CadModifier[];
  /** Triangle-soup positions in millimetres, used for imported or baked mesh geometry. */
  meshPositions?: number[];
}

export interface CadOperatorRecord {
  id: string;
  label: string;
  timestamp: string;
  objectId?: string;
  detail?: string;
}

export interface CadScene {
  schemaVersion: 1;
  name: string;
  units: 'mm';
  objects: CadObject[];
  operators: CadOperatorRecord[];
  updatedAt: string;
}

export const CadModifierSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(CAD_MODIFIER_KINDS),
  enabled: z.boolean(),
  axis: z.enum(['x', 'y', 'z']).optional(),
  count: z.number().int().min(1).max(100).optional(),
  offset: z.number().finite().optional(),
  width: z.number().finite().min(0).max(100).optional(),
  segments: z.number().int().min(1).max(12).optional(),
});

export const CadObjectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  kind: z.enum(['box', 'cylinder', 'sphere', 'tube', 'gear', 'spring', 'bracket', 'belt', 'mesh']),
  visible: z.boolean(),
  suppressed: z.boolean(),
  materialId: z.string().min(1),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  densityKgM3: z.number().finite().positive(),
  transform: z.object({
    position: z.tuple([z.number(), z.number(), z.number()]),
    rotation: z.tuple([z.number(), z.number(), z.number()]),
    scale: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]),
  }),
  parameters: z.object({
    width: z.number().positive(),
    height: z.number().positive(),
    depth: z.number().positive(),
    radius: z.number().positive(),
    segments: z.number().int().min(8).max(128),
    innerRadius: z.number().min(0).max(990).default(0),
    teeth: z.number().int().min(6).max(120).default(20),
    moduleMm: z.number().positive().max(20).default(2),
    chamferMm: z.number().min(0).max(50).default(0),
    pitchMm: z.number().positive().max(200).default(12),
    driveRadius: z.number().positive().max(1000).default(22.5),
    drivenRadius: z.number().positive().max(1000).default(140),
    centerDistance: z.number().positive().max(2000).default(258.5),
  }),
  modifiers: z.array(CadModifierSchema),
  meshPositions: z.array(z.number().finite()).optional(),
});

export const CadCopilotResponseSchema = z.object({
  ok: z.literal(true),
  mode: z.enum(['live-ai', 'deterministic-fallback']),
  provider: z.string().optional(),
  model: z.string().optional(),
  warning: z.string().optional(),
  data: z.object({
    summary: z.string().min(1).max(2000),
    confirmedFacts: z.array(z.string().max(300)).default([]),
    assumptions: z.array(z.string().max(300)).default([]),
    warnings: z.array(z.string().max(300)).default([]),
    proposedOperations: z.array(z.object({
      id: z.string().min(1).max(80),
      tool: z.enum(['add_part', 'update_part', 'add_mate', 'optimize_mass', 'audit_note']),
      title: z.string().min(1).max(160),
      rationale: z.string().max(500).optional(),
      payload: z.record(z.string(), z.unknown()),
    })).max(12),
  }),
});

export const CadSceneSchema = z.object({
  schemaVersion: z.literal(1),
  name: z.string().min(1).max(120),
  units: z.literal('mm'),
  objects: z.array(CadObjectSchema).max(500),
  operators: z.array(z.object({
    id: z.string(), label: z.string(), timestamp: z.string(), objectId: z.string().optional(), detail: z.string().optional(),
  })).max(1000),
  updatedAt: z.string(),
});

export const CAD_MATERIALS = [
  { id: 'al-6061', name: 'Aluminium 6061-T6', densityKgM3: 2700, color: '#a8b5c7', metalness: 0.82, roughness: 0.28 },
  { id: 'ti-6al-4v', name: 'Titane Ti-6Al-4V', densityKgM3: 4430, color: '#8495aa', metalness: 0.86, roughness: 0.24 },
  { id: 'ss-304', name: 'Inox 304', densityKgM3: 8000, color: '#c1c9d4', metalness: 0.9, roughness: 0.21 },
  { id: 'cfrp', name: 'Carbone CFRP', densityKgM3: 1600, color: '#384554', metalness: 0.28, roughness: 0.32 },
  { id: 'abs', name: 'ABS technique', densityKgM3: 1040, color: '#d28b2c', metalness: 0.08, roughness: 0.38 },
  { id: 'steel-s235', name: 'Acier S235JR', densityKgM3: 7850, color: '#8995a3', metalness: 0.82, roughness: 0.34 },
  { id: 'steel-hardened', name: 'Acier trempé', densityKgM3: 7850, color: '#596777', metalness: 0.9, roughness: 0.22 },
  { id: 'inox-316l', name: 'Inox 316L', densityKgM3: 8000, color: '#d7e0ea', metalness: 0.94, roughness: 0.16 },
  { id: 'rubber', name: 'Caoutchouc / Élastomère', densityKgM3: 1150, color: '#222a33', metalness: 0.03, roughness: 0.78 },
  { id: 'cast-concrete', name: 'Fonte / béton (hypothèse)', densityKgM3: 2100, color: '#6c7074', metalness: 0.14, roughness: 0.82 },
  { id: 'copper', name: 'Cuivre', densityKgM3: 8960, color: '#bf754a', metalness: 0.88, roughness: 0.3 },
] as const;

export function createBlankCadScene(name = 'Untitled CAD assembly'): CadScene {
  return {
    schemaVersion: 1,
    name,
    units: 'mm',
    objects: [],
    operators: [],
    updatedAt: new Date().toISOString(),
  };
}

export function createCadObject(kind: CadPrimitiveKind, name?: string): CadObject {
  const uid = `cad-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`}`;
  const defaultMaterial = CAD_MATERIALS[0];
  return {
    id: uid,
    name: name ?? `${kind[0].toUpperCase()}${kind.slice(1)}`,
    kind,
    visible: true,
    suppressed: false,
    materialId: defaultMaterial.id,
    color: defaultMaterial.color,
    densityKgM3: defaultMaterial.densityKgM3,
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    parameters: { width: 40, height: 24, depth: 30, radius: 16, segments: 32, innerRadius: 0, teeth: 20, moduleMm: 2, chamferMm: 0, pitchMm: 12, driveRadius: 22.5, drivenRadius: 140, centerDistance: 258.5 },
    modifiers: [],
  };
}

export function makeOperator(label: string, objectId?: string, detail?: string): CadOperatorRecord {
  return {
    id: `op-${globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36)}`,
    label,
    timestamp: new Date().toISOString(),
    objectId,
    detail,
  };
}
