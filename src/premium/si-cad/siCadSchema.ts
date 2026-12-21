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
  | 'bracket_l'
  | 'hex_bolt'
  | 'ball_bearing'
  | 'rib_gusset'
  | 'sketch_extrude'
  | 'sketch_revolve'
  | 'csg_result'
  // --- Primitives FreeCAD (src/Mod/Part, PartFeatures) -----------------------
  | 'fc_box'
  | 'fc_cylinder'
  | 'fc_sphere'
  | 'fc_cone'
  | 'fc_torus'
  | 'fc_prism'
  | 'fc_wedge';

export type SketchPlane = 'xy' | 'xz' | 'yz';

export interface SketchProfile2D {
  plane: SketchPlane;
  points: Array<[number, number]>;
  holeRadiusMm?: number;
  revolveAngleDeg?: number;
  shapeLabel?: string;
}

export interface CsgBakedData {
  op: 'union' | 'subtract' | 'intersect';
  sourceAName: string;
  sourceBName: string;
  positions: number[];
  triangles: number;
  volumeMm3: number;
  surfaceAreaMm2: number;
}

export const ISO_METRIC_HOLES: Array<{
  code: string;
  nominalMm: number;
  clearanceMm: number;
  tapDrillMm: number;
  counterboreDiaMm: number;
  counterboreDepthMm: number;
}> = [
  { code: 'M3', nominalMm: 3, clearanceMm: 3.4, tapDrillMm: 2.5, counterboreDiaMm: 6.5, counterboreDepthMm: 3.3 },
  { code: 'M4', nominalMm: 4, clearanceMm: 4.5, tapDrillMm: 3.3, counterboreDiaMm: 8.0, counterboreDepthMm: 4.4 },
  { code: 'M5', nominalMm: 5, clearanceMm: 5.5, tapDrillMm: 4.2, counterboreDiaMm: 10.0, counterboreDepthMm: 5.4 },
  { code: 'M6', nominalMm: 6, clearanceMm: 6.6, tapDrillMm: 5.0, counterboreDiaMm: 11.0, counterboreDepthMm: 6.4 },
  { code: 'M8', nominalMm: 8, clearanceMm: 9.0, tapDrillMm: 6.8, counterboreDiaMm: 15.0, counterboreDepthMm: 8.6 },
  { code: 'M10', nominalMm: 10, clearanceMm: 11.0, tapDrillMm: 8.5, counterboreDiaMm: 18.0, counterboreDepthMm: 10.6 },
  { code: 'M12', nominalMm: 12, clearanceMm: 13.5, tapDrillMm: 10.2, counterboreDiaMm: 20.0, counterboreDepthMm: 12.6 },
  { code: 'M16', nominalMm: 16, clearanceMm: 17.5, tapDrillMm: 14.0, counterboreDiaMm: 26.0, counterboreDepthMm: 16.6 },
  { code: 'M20', nominalMm: 20, clearanceMm: 22.0, tapDrillMm: 17.5, counterboreDiaMm: 33.0, counterboreDepthMm: 20.6 },
  { code: 'M24', nominalMm: 24, clearanceMm: 26.0, tapDrillMm: 21.0, counterboreDiaMm: 40.0, counterboreDepthMm: 24.6 },
];

export type CadMateType =
  | 'coaxial'
  | 'coplanar'
  | 'distance'
  | 'angle'
  | 'iso_pivot'
  | 'iso_glissiere'
  | 'iso_encastrement'
  | 'iso_engrenage';

export type CadRenderMode = 'pbr' | 'wireframe' | 'xray' | 'glsl_curvature' | 'glsl_zebra' | 'glsl_draft';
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
  // Champs additionnels pour les primitives FreeCAD (optionnels, ignorés par les autres ateliers).
  radius2?: number; // Cône FreeCAD : Radius2 (sommet). Cylindre/Tore : tube/second rayon.
  angleDeg?: number; // Balayage partiel (Cylindre/Sphere/Tore FreeCAD : Angle / Angle3).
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
  {
    kind: 'hex_bolt',
    label: 'Vis H ISO (tête hexa)',
    short: 'Vis H ISO',
    category: 'Assemblage',
    defaultDims: { width: 16, height: 42, depth: 16, radius: 5, innerRadius: 9, teeth: 20, moduleMm: 2, chamferMm: 1, boltCount: 6 },
  },
  {
    kind: 'ball_bearing',
    label: 'Roulement à billes',
    short: 'Roulement',
    category: 'Transmission',
    defaultDims: { width: 52, height: 15, depth: 52, radius: 26, innerRadius: 12, teeth: 20, moduleMm: 2, chamferMm: 1, boltCount: 8 },
  },
  {
    kind: 'rib_gusset',
    label: 'Nervure / Gousset',
    short: 'Nervure',
    category: 'Prisme',
    defaultDims: { width: 42, height: 42, depth: 8, radius: 20, innerRadius: 0, teeth: 20, moduleMm: 2, chamferMm: 1, boltCount: 0 },
  },
  // --- Primitives FreeCAD (src/Mod/Part/App/PartFeatures.cpp) -----------------
  // Paramètres calqués sur les propriétés canoniques FreeCAD Part (Box L/W/H,
  // Cylindre Radius/Height/Angle, Sphère Radius/Angle, Cône Radius1/Radius2/Height,
  // Tore Radius1/Radius2/Angle, Prisme Polygon/Circumradius/Height, Coin).
  {
    kind: 'fc_box',
    label: 'FreeCAD · Parallélépipède',
    short: 'Box',
    category: 'Prisme',
    defaultDims: { width: 60, height: 40, depth: 30, radius: 0, innerRadius: 0, teeth: 0, moduleMm: 0, chamferMm: 0, boltCount: 0 },
  },
  {
    kind: 'fc_cylinder',
    label: 'FreeCAD · Cylindre',
    short: 'Cylindre',
    category: 'Révolution',
    defaultDims: { width: 0, height: 70, depth: 0, radius: 22, innerRadius: 0, teeth: 0, moduleMm: 0, chamferMm: 0, boltCount: 0, angleDeg: 360 },
  },
  {
    kind: 'fc_sphere',
    label: 'FreeCAD · Sphère',
    short: 'Sphère',
    category: 'Révolution',
    defaultDims: { width: 0, height: 0, depth: 0, radius: 30, innerRadius: 0, teeth: 0, moduleMm: 0, chamferMm: 0, boltCount: 0, angleDeg: 360 },
  },
  {
    kind: 'fc_cone',
    label: 'FreeCAD · Cône',
    short: 'Cône',
    category: 'Révolution',
    defaultDims: { width: 0, height: 60, depth: 0, radius: 30, innerRadius: 0, radius2: 6, teeth: 0, moduleMm: 0, chamferMm: 0, boltCount: 0, angleDeg: 360 },
  },
  {
    kind: 'fc_torus',
    label: 'FreeCAD · Tore',
    short: 'Tore',
    category: 'Révolution',
    defaultDims: { width: 0, height: 0, depth: 0, radius: 32, innerRadius: 0, radius2: 12, teeth: 0, moduleMm: 0, chamferMm: 0, boltCount: 0, angleDeg: 360 },
  },
  {
    kind: 'fc_prism',
    label: 'FreeCAD · Prisme N',
    short: 'Prisme',
    category: 'Prisme',
    defaultDims: { width: 0, height: 50, depth: 26, radius: 26, innerRadius: 0, teeth: 6, moduleMm: 0, chamferMm: 0, boltCount: 0 },
  },
  {
    kind: 'fc_wedge',
    label: 'FreeCAD · Coin',
    short: 'Coin',
    category: 'Prisme',
    defaultDims: { width: 60, height: 40, depth: 30, radius: 0, innerRadius: 0, teeth: 0, moduleMm: 0, chamferMm: 0, boltCount: 0 },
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
  /** Optional parametric 2D sketch for sketch_extrude / sketch_revolve */
  sketchProfile?: SketchProfile2D;
  /** Optional baked watertight CSG triangle soup from three-bvh-csg */
  csgData?: CsgBakedData;
  /** Optional timeline feature tag */
  featureOrigin?: 'primitive' | 'sketch' | 'revolve' | 'csg_union' | 'csg_cut' | 'csg_intersect' | 'hole_iso' | 'mirror' | 'shell' | 'ide3d';
  notes?: string;
}

/**
 * Real SolidWorks-style geometric snap solver: repositions Part B relative to Part A
 * to satisfy the selected assembly mate (`coaxial`, `coplanar`, `distance`, `iso_pivot`, `iso_engrenage`).
 */
export function solveMatePositionSnap(
  partA: CadFeaturePart,
  partB: CadFeaturePart,
  type: CadMateType,
  value = 0
): [number, number, number] {
  const [ax, ay, az] = partA.position;
  const [bx, by, bz] = partB.position;
  const halfHA = (partA.dimensions.height || 12) / 2;
  const halfHB = (partB.dimensions.height || 12) / 2;
  switch (type) {
    case 'coaxial':
    case 'iso_pivot':
    case 'iso_glissiere':
      return [ax, Math.max(halfHB, ay + halfHA + halfHB + value), az];
    case 'coplanar':
      return [bx, ay + halfHA + halfHB, bz];
    case 'distance':
      return [ax + value, by, az];
    case 'iso_encastrement':
      return [ax, ay + halfHA + halfHB, az];
    case 'iso_engrenage': {
      const rA =
        partA.kind === 'spur_gear'
          ? (partA.dimensions.teeth * partA.dimensions.moduleMm) / 2
          : partA.dimensions.radius;
      const rB =
        partB.kind === 'spur_gear'
          ? (partB.dimensions.teeth * partB.dimensions.moduleMm) / 2
          : partB.dimensions.radius;
      const entraxe = Number((rA + rB + value).toFixed(2));
      return [ax + entraxe, ay, az];
    }
    default:
      return [bx, by, bz];
  }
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
  format: 'stl' | 'obj' | 'glb' | 'gltf' | 'json';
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
