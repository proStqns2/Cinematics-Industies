import { z } from 'zod';

export type CadPartKind =
  | 'extrude_box'
  | 'cylinder_shaft'
  | 'tube_bore'
  | 'spur_gear'
  | 'flange_ring'
  | 'revolve_pulley'
  | 'torus_seal'
  | 'chamfer_block'
  | 'cone_taper'
  | 'bracket_l';

export type CadMateType =
  | 'coaxial'
  | 'coplanar'
  | 'distance'
  | 'angle'
  | 'iso_pivot'
  | 'iso_glissiere'
  | 'iso_encastrement'
  | 'iso_engrenage';

export type CadRenderMode = 'pbr' | 'wireframe' | 'xray' | 'glsl_curvature';
export type CadSectionAxis = 'none' | 'x' | 'y' | 'z';

export interface CadMaterialSpec {
  id: string;
  label: string;
  category: 'Métal' | 'Alliage' | 'Polymère' | 'Composite';
  densityKgM3: number;
  youngGPa: number;
  yieldMPa: number;
  color: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
}

export const CAD_MATERIALS: Record<string, CadMaterialSpec> = {
  alu_6061: {
    id: 'alu_6061',
    label: 'Aluminium 6061-T6',
    category: 'Alliage',
    densityKgM3: 2700,
    youngGPa: 69,
    yieldMPa: 276,
    color: '#cbd5e1',
    metalness: 0.86,
    roughness: 0.24,
    clearcoat: 0.15,
  },
  steel_s235: {
    id: 'steel_s235',
    label: 'Acier S235JR',
    category: 'Métal',
    densityKgM3: 7850,
    youngGPa: 210,
    yieldMPa: 235,
    color: '#64748b',
    metalness: 0.88,
    roughness: 0.34,
    clearcoat: 0.08,
  },
  steel_42crmo4: {
    id: 'steel_42crmo4',
    label: 'Acier 42CrMo4 (traité)',
    category: 'Métal',
    densityKgM3: 7850,
    youngGPa: 210,
    yieldMPa: 650,
    color: '#475569',
    metalness: 0.92,
    roughness: 0.2,
    clearcoat: 0.22,
  },
  inox_316l: {
    id: 'inox_316l',
    label: 'Inox 316L',
    category: 'Alliage',
    densityKgM3: 8000,
    youngGPa: 193,
    yieldMPa: 290,
    color: '#e2e8f0',
    metalness: 0.94,
    roughness: 0.14,
    clearcoat: 0.3,
  },
  titanium_ti6al4v: {
    id: 'titanium_ti6al4v',
    label: 'Titane Ti-6Al-4V',
    category: 'Alliage',
    densityKgM3: 4430,
    youngGPa: 114,
    yieldMPa: 880,
    color: '#94a3b8',
    metalness: 0.88,
    roughness: 0.26,
    clearcoat: 0.2,
  },
  brass_cuzn39: {
    id: 'brass_cuzn39',
    label: 'Laiton CuZn39Pb3',
    category: 'Alliage',
    densityKgM3: 8470,
    youngGPa: 100,
    yieldMPa: 250,
    color: '#d4af37',
    metalness: 0.92,
    roughness: 0.18,
    clearcoat: 0.25,
  },
  abs_polymer: {
    id: 'abs_polymer',
    label: 'ABS Industriel',
    category: 'Polymère',
    densityKgM3: 1040,
    youngGPa: 2.3,
    yieldMPa: 42,
    color: '#10b981',
    metalness: 0.08,
    roughness: 0.42,
    clearcoat: 0.35,
  },
  carbon_fiber: {
    id: 'carbon_fiber',
    label: 'Composite Carbone',
    category: 'Composite',
    densityKgM3: 1600,
    youngGPa: 140,
    yieldMPa: 950,
    color: '#1e293b',
    metalness: 0.28,
    roughness: 0.28,
    clearcoat: 0.55,
  },
};

export interface CadPartKindMeta {
  kind: CadPartKind;
  label: string;
  short: string;
  category: 'Prisme' | 'Révolution' | 'Transmission' | 'Assemblage';
  defaultDims: CadPartDimensions;
  defaultColor?: string;
}

export interface CadPartDimensions {
  width: number;
  height: number;
  depth: number;
  radius: number;
  innerRadius: number;
  teeth: number;
  moduleMm: number;
  chamferMm: number;
  boltCount: number;
}

export const CAD_PART_CATALOG: CadPartKindMeta[] = [
  {
    kind: 'chamfer_block',
    label: 'Bloc chanfreiné',
    short: 'Bloc',
    category: 'Prisme',
    defaultDims: { width: 84, height: 22, depth: 56, radius: 24, innerRadius: 8, teeth: 20, moduleMm: 2, chamferMm: 3, boltCount: 4 },
  },
  {
    kind: 'extrude_box',
    label: 'Extrusion rectangulaire',
    short: 'Prisme',
    category: 'Prisme',
    defaultDims: { width: 70, height: 28, depth: 44, radius: 22, innerRadius: 0, teeth: 20, moduleMm: 2, chamferMm: 0, boltCount: 0 },
  },
  {
    kind: 'bracket_l',
    label: 'Équerre support en L',
    short: 'Équerre',
    category: 'Prisme',
    defaultDims: { width: 64, height: 58, depth: 38, radius: 18, innerRadius: 6, teeth: 20, moduleMm: 2, chamferMm: 2, boltCount: 4 },
  },
  {
    kind: 'cylinder_shaft',
    label: 'Arbre / Cylindre',
    short: 'Arbre',
    category: 'Révolution',
    defaultDims: { width: 20, height: 86, depth: 20, radius: 10, innerRadius: 0, teeth: 20, moduleMm: 2, chamferMm: 1, boltCount: 0 },
  },
  {
    kind: 'tube_bore',
    label: 'Tube / Alésage',
    short: 'Tube',
    category: 'Révolution',
    defaultDims: { width: 44, height: 48, depth: 44, radius: 22, innerRadius: 13, teeth: 20, moduleMm: 2, chamferMm: 1, boltCount: 0 },
  },
  {
    kind: 'cone_taper',
    label: 'Cône / Tronc de cône',
    short: 'Cône',
    category: 'Révolution',
    defaultDims: { width: 48, height: 40, depth: 48, radius: 24, innerRadius: 10, teeth: 20, moduleMm: 2, chamferMm: 0, boltCount: 0 },
  },
  {
    kind: 'spur_gear',
    label: 'Engrenage droit ISO',
    short: 'Pignon',
    category: 'Transmission',
    defaultDims: { width: 52, height: 16, depth: 52, radius: 25, innerRadius: 8, teeth: 20, moduleMm: 2.5, chamferMm: 1, boltCount: 0 },
  },
  {
    kind: 'revolve_pulley',
    label: 'Poulie à gorge (Révol.)',
    short: 'Poulie',
    category: 'Transmission',
    defaultDims: { width: 64, height: 22, depth: 64, radius: 32, innerRadius: 9, teeth: 20, moduleMm: 2, chamferMm: 1.5, boltCount: 0 },
  },
  {
    kind: 'flange_ring',
    label: 'Bride percée',
    short: 'Bride',
    category: 'Assemblage',
    defaultDims: { width: 88, height: 12, depth: 88, radius: 44, innerRadius: 16, teeth: 20, moduleMm: 2, chamferMm: 1.5, boltCount: 6 },
  },
  {
    kind: 'torus_seal',
    label: 'Joint torique / Anneau',
    short: 'Tore',
    category: 'Assemblage',
    defaultDims: { width: 46, height: 10, depth: 12, radius: 23, innerRadius: 17, teeth: 20, moduleMm: 2, chamferMm: 0, boltCount: 0 },
  },
];

export const CAD_MATE_META: Record<
  CadMateType,
  { label: string; dof: number; isoLink?: string; color: string }
> = {
  coaxial: { label: 'Coaxialité (axe)', dof: 2, isoLink: 'pivot_glissant', color: '#38BDF8' },
  coplanar: { label: 'Coplanarité (face)', dof: 3, isoLink: 'appui_plan', color: '#A78BFA' },
  distance: { label: 'Distance pilotée (mm)', dof: 5, color: '#F59E0B' },
  angle: { label: 'Angle piloté (°)', dof: 5, color: '#FB7185' },
  iso_pivot: { label: 'ISO 3952 · Pivot', dof: 1, isoLink: 'pivot', color: '#00F5D4' },
  iso_glissiere: { label: 'ISO 3952 · Glissière', dof: 1, isoLink: 'glissiere', color: '#22D3EE' },
  iso_encastrement: { label: 'ISO 3952 · Encastrement', dof: 0, isoLink: 'encastrement', color: '#94A3B8' },
  iso_engrenage: { label: 'ISO 3952 · Engrenage', dof: 1, isoLink: 'engrenage', color: '#20B879' },
};

export interface CadFeaturePart {
  id: string;
  name: string;
  subAssembly: string;
  kind: CadPartKind;
  materialId: string;
  customColor?: string;
  visible: boolean;
  suppressed: boolean;
  locked: boolean;
  position: [number, number, number];
  rotationDeg: [number, number, number];
  dimensions: CadPartDimensions;
  patternMode: 'none' | 'circular' | 'linear';
  patternCount: number;
  patternRadius: number;
  patternStep: number;
  notes?: string;
}

export interface CadAssemblyMate {
  id: string;
  name: string;
  type: CadMateType;
  partA: string;
  partB: string;
  value: number;
  dof: number;
}

export interface CadParamVariable {
  id: string;
  name: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step: number;
  targetPartId?: string;
  targetField?: keyof CadPartDimensions;
}

export interface CadImportedMeshSummary {
  id: string;
  name: string;
  format: 'stl' | 'obj' | 'json';
  vertices: number;
  triangles: number;
  color: string;
  positions: number[];
}

export const CadCopilotOperationZod = z.object({
  id: z.string(),
  tool: z.enum(['add_part', 'update_part', 'add_mate', 'optimize_mass', 'audit_note']),
  title: z.string(),
  rationale: z.string().default(''),
  payload: z.record(z.string(), z.unknown()),
});

export const CadCopilotApiResponseZod = z.object({
  ok: z.boolean(),
  mode: z.enum(['live-ai', 'deterministic-fallback']),
  provider: z.string(),
  model: z.string(),
  warning: z.string().optional(),
  latencyMs: z.number().default(0),
  data: z.object({
    summary: z.string(),
    confirmedFacts: z.array(z.string()).default([]),
    assumptions: z.array(z.string()).default([]),
    warnings: z.array(z.string()).default([]),
    proposedOperations: z.array(CadCopilotOperationZod).default([]),
  }),
});

export type CadCopilotOperation = z.infer<typeof CadCopilotOperationZod>;
export type CadCopilotApiResponse = z.infer<typeof CadCopilotApiResponseZod>;

export function createCadPart(
  kind: CadPartKind,
  overrides?: Partial<CadFeaturePart>
): CadFeaturePart {
  const meta = CAD_PART_CATALOG.find((c) => c.kind === kind) ?? CAD_PART_CATALOG[0];
  const uid = `cad-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const dims = { ...meta.defaultDims, ...(overrides?.dimensions ?? {}) };
  const defaultY = Number((dims.height / 2).toFixed(1));
  return {
    id: overrides?.id ?? uid,
    name: overrides?.name ?? meta.label,
    subAssembly: overrides?.subAssembly ?? 'Ensemble Principal',
    kind,
    materialId: overrides?.materialId ?? 'alu_6061',
    customColor: overrides?.customColor,
    visible: overrides?.visible ?? true,
    suppressed: overrides?.suppressed ?? false,
    locked: overrides?.locked ?? false,
    position: overrides?.position ?? [0, defaultY, 0],
    rotationDeg: overrides?.rotationDeg ?? [0, 0, 0],
    dimensions: dims,
    patternMode: overrides?.patternMode ?? 'none',
    patternCount: overrides?.patternCount ?? 4,
    patternRadius: overrides?.patternRadius ?? 52,
    patternStep: overrides?.patternStep ?? 40,
    notes: overrides?.notes ?? '',
  };
}

/**
 * Clean creation-first blank canvas (just the base mounting plate ready to sculpt).
 */
export function createBlankCadAssembly(name = 'Nouvel Assemblage SI-CAD'): {
  name: string;
  parts: CadFeaturePart[];
  mates: CadAssemblyMate[];
  variables: CadParamVariable[];
} {
  return {
    name,
    parts: [
      createCadPart('chamfer_block', {
        id: 'part-base-1',
        name: 'Platine Bâti S0',
        subAssembly: 'Structure',
        materialId: 'steel_s235',
        locked: true,
        position: [0, 6, 0],
        dimensions: {
          width: 120,
          height: 12,
          depth: 80,
          radius: 30,
          innerRadius: 8,
          teeth: 20,
          moduleMm: 2,
          chamferMm: 2.5,
          boltCount: 4,
        },
      }),
    ],
    mates: [],
    variables: [
      {
        id: 'var-base-w',
        name: 'L_bati',
        value: 120,
        unit: 'mm',
        min: 40,
        max: 320,
        step: 5,
        targetPartId: 'part-base-1',
        targetField: 'width',
      },
      {
        id: 'var-base-h',
        name: 'Ep_bati',
        value: 12,
        unit: 'mm',
        min: 4,
        max: 60,
        step: 2,
        targetPartId: 'part-base-1',
        targetField: 'height',
      },
    ],
  };
}

export const SI_CAD_STORAGE_KEY = 'si_studio_sicad_workspace_v1';
