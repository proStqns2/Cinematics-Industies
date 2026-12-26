/**
 * ============================================================================
 * SI-STUDIO CORE — CANONICAL UNIFIED PROJECT SCHEMA & ADAPTERS (ÉTAPE 1)
 * Développement de RYAD YAZIDI
 *
 * Defines `SIProjectState` (validated via Zod v4) + lossless bidirectional
 * adapters bridging the canonical store with the existing `MechaProject`,
 * SysML extended models, System Design 2D/3D, SI-CAD operations, IDE Pro 3D,
 * and OMG XMI 2.5.1 + SysML v1.6 export.
 * ========================================================================== */

import { z } from 'zod';
import type {
  AxisName,
  JointType,
  KinematicJoint,
  MechaProject,
  SolidClass,
  SysMLBddBlock,
  SysMLIbdConnector,
  SysMLIbdPart,
  SysMLRequirement,
  Vec3,
} from '../../types/mecha';
import type { SDEdge, SDNode } from '../../types/systemDesign';
import {
  createBlankAct,
  createBlankSeq,
  createBlankStm,
  createBlankUc,
  type ActDiagramModel,
  type SeqDiagramModel,
  type StmDiagramModel,
  type UcDiagramModel,
} from '../../sysml/sysmlExtendedTypes';
import { JOINT_CATALOG } from '../../utils/mechanicalCalc';

/* ── 1. Primitive Geometric & 6D Torsor Types ───────────────────────────── */

export interface Vector3D {
  x: number;
  y: number;
  z: number;
}

export interface Pose6D {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
}

export interface MassProperties3D {
  massKg: number;
  material: string;
  volumeCm3?: number;
  centerOfGravityMm?: Vector3D;
  inertiaKgMm2?: [number, number, number];
}

/**
 * 6-component spatial torsor expressed at joint center in base (x, y, z).
 * - Kinematic torsor {V(S2/S1)} = { Ω (ωx,ωy,ωz) | V (vx,vy,vz) }
 * - Static torsor    {T(S1→S2)} = { R (Fx,Fy,Fz) | M (Mx,My,Mz) }
 * Each symbol is either '0' (constrained / null), a symbolic variable (e.g. 'ωz', 'X12'),
 * or a coupled expression (e.g. 'p·ωx / 2π' for helicoidale).
 */
export interface Torsor6D {
  pointLabel: string;
  frame: string;
  resultant: [string, string, string];
  moment: [string, string, string];
  numericResultant: [number, number, number];
  numericMoment: [number, number, number];
  freeMask: [0 | 1, 0 | 1, 0 | 1, 0 | 1, 0 | 1, 0 | 1];
}

export interface SISolidState {
  id: string;
  name: string;
  shortName: string;
  color: string;
  isGround: boolean;
  role: string;
  parts: string[];
  pose: Pose6D;
  massProperties: MassProperties3D;
  graphPos?: { x: number; y: number };
}

export interface SIJointState {
  id: string;
  name: string;
  isoType: JointType;
  solidAId: string;
  solidBId: string;
  centerLabel: string;
  origin: Vector3D;
  axis: Vector3D;
  normal: Vector3D;
  axisName: AxisName;
  dof: number;
  cinematicTorsor: Torsor6D;
  staticTorsor: Torsor6D;
  pitchMm?: number;
  gearRatio?: number;
  confidence: number;
  geometricCondition: string;
  isAssumed?: boolean;
  notes?: string;
  lockedBy?: string;
  lockExpiresAt?: number;
}

export interface SIActuatorState {
  driverJointId: string | null;
  qAngleDeg: number;
  omegaRadS: number;
  isPlaying: boolean;
  speedMultiplier: number;
  minDeg: number;
  maxDeg: number;
  stepDeg: number;
}

export interface TraceLink {
  id: string;
  kind: 'satisfy' | 'deriveReqt' | 'verify' | 'refine' | 'allocate';
  sourceId: string;
  targetId: string;
  label: string;
}

export interface SISysmlState {
  requirements: SysMLRequirement[];
  blocks: SysMLBddBlock[];
  internalParts: SysMLIbdPart[];
  flows: SysMLIbdConnector[];
  stateMachines: StmDiagramModel;
  sequences: SeqDiagramModel;
  useCases: UcDiagramModel;
  activities: ActDiagramModel;
  traceabilityMatrix: TraceLink[];
}

export interface SISystemDesignState {
  blueprintId: string;
  title: string;
  nodes: SDNode[];
  edges: SDEdge[];
  activePreset: string;
  dslCode: string;
  updatedAt: string;
}

export type SICadOperationType =
  | 'extrude'
  | 'revolve'
  | 'fillet'
  | 'hole'
  | 'gear'
  | 'boolean'
  | 'mirror'
  | 'sketch'
  | 'primitive';

export interface SICadOperation {
  id: string;
  name: string;
  type: SICadOperationType;
  suppressed?: boolean;
  params: Record<string, unknown>;
  createdAt: string;
}

export interface SIIde3dScriptState {
  language: 'csharp';
  code: string;
  glslFragment: string;
  lastCompiledMeshIds: string[];
  lastCompileMs: number | null;
  lastErrorCount: number;
}

export interface SIFmdSolveSummary {
  qAngleDeg: number;
  residualMm: number;
  loopCount: number;
  solvedJointCount: number;
  segmentCount: number;
  solvedAt: string;
  converged: boolean;
  validationStatus?: 'exact' | 'approximate' | 'invalid' | 'unsupported';
  telemetryHighlights: Array<{ label: string; value: string; unit: string }>;
}

/**
 * Canonical single-source-of-truth state for an active SI-STUDIO project.
 */
export interface SIProjectState {
  schemaVersion: 'si-studio-v12';
  projectId: string;
  name: string;
  subtitle: string;
  domain: string;
  updatedAt: string;
  solids: SISolidState[];
  joints: SIJointState[];
  actuators: SIActuatorState;
  sysml: SISysmlState;
  systemDesign: SISystemDesignState;
  cadOperations: SICadOperation[];
  ide3dScript: SIIde3dScriptState;
}

/* ── 2. Zod v4 Validation Schemas (for safe JSON import/export & persistence) ─ */

export const Vector3DSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
});

export const Pose6DSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
  rx: z.number().finite(),
  ry: z.number().finite(),
  rz: z.number().finite(),
});

export const SICadOperationSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: z.enum([
    'extrude',
    'revolve',
    'fillet',
    'hole',
    'gear',
    'boolean',
    'mirror',
    'sketch',
    'primitive',
  ]),
  suppressed: z.boolean().optional(),
  params: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
});

export const SIProjectEnvelopeZod = z.object({
  schemaVersion: z.literal('si-studio-v12'),
  exportedAt: z.string(),
  author: z.string().default('RYAD YAZIDI'),
  mechaProject: z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    solids: z.array(z.record(z.string(), z.unknown())),
    joints: z.array(z.record(z.string(), z.unknown())),
  }).passthrough(),
  siState: z.object({
    schemaVersion: z.literal('si-studio-v12'),
    projectId: z.string().min(1),
    name: z.string().min(1),
    solids: z.array(z.unknown()),
    joints: z.array(z.unknown()),
    actuators: z.object({
      driverJointId: z.string().nullable(),
      qAngleDeg: z.number().finite(),
      omegaRadS: z.number().finite(),
      isPlaying: z.boolean(),
      speedMultiplier: z.number().min(0.1).max(10),
      minDeg: z.number().finite(),
      maxDeg: z.number().finite(),
      stepDeg: z.number().positive(),
    }),
    cadOperations: z.array(SICadOperationSchema),
    ide3dScript: z.object({
      language: z.literal('csharp'),
      code: z.string(),
      glslFragment: z.string().optional().default(''),
      lastCompiledMeshIds: z.array(z.string()),
      lastCompileMs: z.number().nullable().optional().default(null),
      lastErrorCount: z.number().int().min(0).optional().default(0),
    }),
  }).passthrough(),
});

/* ── 3. Vector & 6D Torsor Computation Helpers ──────────────────────────── */

export function axisNameToUnitVector(axis: AxisName): Vector3D {
  switch (axis) {
    case 'x': return { x: 1, y: 0, z: 0 };
    case '-x': return { x: -1, y: 0, z: 0 };
    case 'y': return { x: 0, y: 1, z: 0 };
    case '-y': return { x: 0, y: -1, z: 0 };
    case '-z': return { x: 0, y: 0, z: -1 };
    case 'z':
    default:
      return { x: 0, y: 0, z: 1 };
  }
}

export function unitVectorToAxisName(v: Vector3D): AxisName {
  const ax = Math.abs(v.x);
  const ay = Math.abs(v.y);
  const az = Math.abs(v.z);
  if (ax >= ay && ax >= az) return v.x < 0 ? '-x' : 'x';
  if (ay >= ax && ay >= az) return v.y < 0 ? '-y' : 'y';
  return v.z < 0 ? '-z' : 'z';
}

export function orthogonalNormalForAxis(axis: AxisName): Vector3D {
  switch (axis) {
    case 'x':
    case '-x':
      return { x: 0, y: 0, z: 1 };
    case 'y':
    case '-y':
      return { x: 1, y: 0, z: 0 };
    case 'z':
    case '-z':
    default:
      return { x: 0, y: 1, z: 0 };
  }
}

/**
 * Generates exact symbolic 6D kinematic & static torsors for any of the 20 ISO 3952 joints
 * directly from its `dof` vector (tx, ty, tz, rx, ry, rz) and coupling metadata.
 */
export function buildTorsorsForJoint(joint: KinematicJoint): {
  cinematicTorsor: Torsor6D;
  staticTorsor: Torsor6D;
} {
  const { tx, ty, tz, rx, ry, rz } = joint.dof;
  const tag = `${joint.solid1.replace(/^S/, '')}${joint.solid2.replace(/^S/, '')}`;
  const pt = joint.centerLabel || 'O';
  const base = '(x,y,z)';

  let vx = tx ? `vx_${tag}` : '0';
  let vy = ty ? `vy_${tag}` : '0';
  let vz = tz ? `vz_${tag}` : '0';
  const wx = rx ? `ωx_${tag}` : '0';
  const wy = ry ? `ωy_${tag}` : '0';
  const wz = rz ? `ωz_${tag}` : '0';

  if (joint.type === 'helicoidale') {
    const p = joint.pitchMm ?? 4;
    if (joint.axis === 'x' || joint.axis === '-x') vx = `(${p}/2π)·ωx_${tag}`;
    else if (joint.axis === 'y' || joint.axis === '-y') vy = `(${p}/2π)·ωy_${tag}`;
    else vz = `(${p}/2π)·ωz_${tag}`;
  }

  const cinematicTorsor: Torsor6D = {
    pointLabel: pt,
    frame: base,
    resultant: [wx, wy, wz],
    moment: [vx, vy, vz],
    numericResultant: [0, 0, 0],
    numericMoment: [0, 0, 0],
    freeMask: [rx, ry, rz, tx, ty, tz],
  };

  // Dual static torsor (ideal frictionless joint: T · V = 0)
  const fx = tx === 0 ? `X_${tag}` : '0';
  const fy = ty === 0 ? `Y_${tag}` : '0';
  const fz = tz === 0 ? `Z_${tag}` : '0';
  let mx = rx === 0 ? `L_${tag}` : '0';
  let my = ry === 0 ? `M_${tag}` : '0';
  let mz = rz === 0 ? `N_${tag}` : '0';

  if (joint.type === 'helicoidale') {
    const p = joint.pitchMm ?? 4;
    if (joint.axis === 'x' || joint.axis === '-x') mx = `-(${p}/2π)·X_${tag}`;
    else if (joint.axis === 'y' || joint.axis === '-y') my = `-(${p}/2π)·Y_${tag}`;
    else mz = `-(${p}/2π)·Z_${tag}`;
  }

  const staticTorsor: Torsor6D = {
    pointLabel: pt,
    frame: base,
    resultant: [fx, fy, fz],
    moment: [mx, my, mz],
    numericResultant: [0, 0, 0],
    numericMoment: [0, 0, 0],
    freeMask: [
      tx === 0 ? 1 : 0,
      ty === 0 ? 1 : 0,
      tz === 0 ? 1 : 0,
      rx === 0 ? 1 : 0,
      ry === 0 ? 1 : 0,
      rz === 0 ? 1 : 0,
    ],
  };

  return { cinematicTorsor, staticTorsor };
}

/* ── 4. Lossless Bidirectional Adapters (`MechaProject` <-> `SIProjectState`) */

export function buildTraceabilityLinks(project: MechaProject): TraceLink[] {
  const links: TraceLink[] = [];
  for (const req of project.requirements) {
    if (req.parentId) {
      links.push({
        id: `tr-drv-${req.id}-${req.parentId}`,
        kind: 'deriveReqt',
        sourceId: req.id,
        targetId: req.parentId,
        label: '«deriveReqt»',
      });
    }
    for (const blkId of req.satisfiedBy) {
      links.push({
        id: `tr-sat-${blkId}-${req.id}`,
        kind: 'satisfy',
        sourceId: blkId,
        targetId: req.id,
        label: '«satisfy»',
      });
    }
    if (req.verifiedBy?.trim()) {
      links.push({
        id: `tr-ver-${req.id}`,
        kind: 'verify',
        sourceId: req.verifiedBy.trim(),
        targetId: req.id,
        label: '«verify»',
      });
    }
  }
  for (const blk of project.bddBlocks) {
    for (const solidId of blk.solidIds) {
      links.push({
        id: `tr-alloc-${blk.id}-${solidId}`,
        kind: 'allocate',
        sourceId: solidId,
        targetId: blk.id,
        label: '«allocate»',
      });
    }
  }
  return links;
}

export function createDefaultSystemDesignState(): SISystemDesignState {
  return {
    blueprintId: 'sd-blank',
    title: 'Architecture System Design',
    nodes: [],
    edges: [],
    activePreset: 'blank',
    dslCode: '',
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultIde3dScriptState(): SIIde3dScriptState {
  return {
    language: 'csharp',
    code: '',
    glslFragment: '',
    lastCompiledMeshIds: [],
    lastCompileMs: null,
    lastErrorCount: 0,
  };
}

export function mechaProjectToSIState(
  project: MechaProject,
  previous?: Partial<SIProjectState>
): SIProjectState {
  const prevLockMap = new Map<string, { lockedBy?: string; lockExpiresAt?: number }>();
  if (previous?.joints) {
    for (const j of previous.joints) {
      if (j.lockedBy) prevLockMap.set(j.id, { lockedBy: j.lockedBy, lockExpiresAt: j.lockExpiresAt });
    }
  }

  const prevSolidPose = new Map<string, Pose6D>();
  if (previous?.solids) {
    for (const s of previous.solids) prevSolidPose.set(s.id, s.pose);
  }

  const solids: SISolidState[] = project.solids.map((s: SolidClass) => ({
    id: s.id,
    name: s.name,
    shortName: s.shortName,
    color: s.color,
    isGround: s.isGround,
    role: s.role,
    parts: [...s.parts],
    pose: prevSolidPose.get(s.id) ?? {
      x: s.graphPos?.x ?? 0,
      y: s.graphPos?.y ?? 0,
      z: 0,
      rx: 0,
      ry: 0,
      rz: 0,
    },
    massProperties: {
      massKg: typeof s.massKg === 'number' ? s.massKg : s.isGround ? 0 : 0.5,
      material: s.material || 'Acier S235',
    },
    graphPos: s.graphPos ? { ...s.graphPos } : undefined,
  }));

  const joints: SIJointState[] = project.joints.map((j: KinematicJoint) => {
    const { cinematicTorsor, staticTorsor } = buildTorsorsForJoint(j);
    const lock = prevLockMap.get(j.id);
    const catalogSpec = JOINT_CATALOG[j.type];
    return {
      id: j.id,
      name: j.name,
      isoType: j.type,
      solidAId: j.solid1,
      solidBId: j.solid2,
      centerLabel: j.centerLabel,
      origin: { x: j.position.x, y: j.position.y, z: j.position.z },
      axis: axisNameToUnitVector(j.axis),
      normal: j.secondaryAxis
        ? axisNameToUnitVector(j.secondaryAxis)
        : orthogonalNormalForAxis(j.axis),
      axisName: j.axis,
      dof: typeof j.ddl === 'number' ? j.ddl : catalogSpec?.ddl ?? 1,
      cinematicTorsor,
      staticTorsor,
      pitchMm: j.pitchMm,
      gearRatio: j.gearRatio,
      confidence: j.confidence,
      geometricCondition: j.geometricCondition,
      isAssumed: j.isAssumed,
      notes: j.notes,
      lockedBy: lock?.lockedBy,
      lockExpiresAt: lock?.lockExpiresAt,
    };
  });

  const ip = project.kinematics.inputParam;
  const sameProject = previous?.projectId === project.id;
  const actuators: SIActuatorState = {
    driverJointId: ip.drivenJointId ?? project.joints[0]?.id ?? null,
    qAngleDeg: sameProject && previous?.actuators ? previous.actuators.qAngleDeg : ip.defaultValue,
    omegaRadS: sameProject && previous?.actuators ? previous.actuators.omegaRadS : 2.0,
    isPlaying: sameProject && previous?.actuators ? previous.actuators.isPlaying : false,
    speedMultiplier: sameProject && previous?.actuators ? previous.actuators.speedMultiplier : 1,
    minDeg: ip.min,
    maxDeg: ip.max,
    stepDeg: ip.step,
  };

  const sysml: SISysmlState = {
    requirements: project.requirements,
    blocks: project.bddBlocks,
    internalParts: project.ibd.parts,
    flows: project.ibd.connectors,
    stateMachines: previous?.sysml?.stateMachines ?? createBlankStm(`STM — ${project.name}`),
    sequences: previous?.sysml?.sequences ?? createBlankSeq(`SEQ — ${project.name}`),
    useCases: previous?.sysml?.useCases ?? createBlankUc(project.name),
    activities: previous?.sysml?.activities ?? createBlankAct(`ACT — ${project.name}`),
    traceabilityMatrix: buildTraceabilityLinks(project),
  };

  return {
    schemaVersion: 'si-studio-v12',
    projectId: project.id,
    name: project.name,
    subtitle: project.subtitle,
    domain: project.domain,
    updatedAt: project.updatedAt || new Date().toISOString(),
    solids,
    joints,
    actuators,
    sysml,
    systemDesign: previous?.systemDesign ?? createDefaultSystemDesignState(),
    cadOperations: previous?.cadOperations ?? [],
    ide3dScript: previous?.ide3dScript ?? createDefaultIde3dScriptState(),
  };
}

export function siStateToMechaProject(
  state: SIProjectState,
  base: MechaProject
): MechaProject {
  const solids: SolidClass[] = state.solids.map((s) => ({
    id: s.id,
    name: s.name,
    shortName: s.shortName,
    color: s.color,
    isGround: s.isGround,
    material: s.massProperties.material,
    massKg: s.massProperties.massKg,
    parts: [...s.parts],
    role: s.role,
    graphPos: s.graphPos ?? { x: s.pose.x, y: s.pose.y },
  }));

  const existingJointMap = new Map(base.joints.map((j) => [j.id, j]));
  const joints: KinematicJoint[] = state.joints.map((j) => {
    const prev = existingJointMap.get(j.id);
    const fm = j.cinematicTorsor.freeMask;
    const pos: Vec3 = { x: j.origin.x, y: j.origin.y, z: j.origin.z };
    return {
      id: j.id,
      name: j.name,
      type: j.isoType,
      solid1: j.solidAId,
      solid2: j.solidBId,
      centerLabel: j.centerLabel,
      position: pos,
      axis: j.axisName || unitVectorToAxisName(j.axis),
      secondaryAxis: prev?.secondaryAxis,
      dof: {
        rx: fm[0],
        ry: fm[1],
        rz: fm[2],
        tx: fm[3],
        ty: fm[4],
        tz: fm[5],
      },
      ddl: j.dof,
      pitchMm: j.pitchMm,
      gearRatio: j.gearRatio,
      isAssumed: j.isAssumed,
      confidence: j.confidence,
      geometricCondition: j.geometricCondition,
      notes: j.notes,
    };
  });

  return {
    ...base,
    id: state.projectId,
    name: state.name,
    subtitle: state.subtitle,
    domain: state.domain,
    updatedAt: new Date().toISOString(),
    solids,
    joints,
    requirements: state.sysml.requirements,
    bddBlocks: state.sysml.blocks,
    ibd: {
      ...base.ibd,
      parts: state.sysml.internalParts,
      connectors: state.sysml.flows,
    },
  };
}

/* ── 5. Real OMG XMI 2.5.1 + SysML v1.6 XML Serializer ──────────────────── */

function xmlEscape(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function xmlId(raw: string): string {
  return `xmi_${raw.replace(/[^A-Za-z0-9_-]+/g, '_')}`;
}

/**
 * Generates a real standards-compliant OMG XMI 2.5.1 / UML 2.5 / SysML v1.6 XML document
 * (compatible with Papyrus, Cameo / MagicDraw, Capella / Enterprise Architect import).
 */
export function serializeProjectToXmi25(project: MechaProject): string {
  const modelId = xmlId(project.id || 'si_studio_model');
  const exportedAt = new Date().toISOString();
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<xmi:XMI xmi:version="2.5.1"',
    '  xmlns:xmi="http://www.omg.org/spec/XMI/20131001"',
    '  xmlns:uml="http://www.omg.org/spec/UML/20131001"',
    '  xmlns:sysml="http://www.omg.org/spec/SysML/20181001/SysML">',
    `  <xmi:Documentation exporter="SI-STUDIO (RYAD YAZIDI)" exporterVersion="12.0" timestamp="${xmlEscape(exportedAt)}"/>`,
    `  <uml:Model xmi:id="${modelId}" name="${xmlEscape(project.name)}">`,
    `    <ownedComment xmi:id="${modelId}_meta" body="${xmlEscape(`${project.subtitle || 'Modèle MBSE & Cinématique ISO 3952'} | Domaine: ${project.domain} | Solides: ${project.solids.length} | Liaisons ISO: ${project.joints.length}`)}"/>`,
  ];

  // Package 1: Requirements (REQ)
  lines.push(`    <packagedElement xmi:type="uml:Package" xmi:id="${modelId}_pkg_req" name="01_Requirements">`);
  for (const r of project.requirements) {
    const rid = xmlId(`req_${r.id}`);
    lines.push(`      <packagedElement xmi:type="uml:Class" xmi:id="${rid}" name="${xmlEscape(r.title)}">`);
    lines.push(`        <ownedComment xmi:id="${rid}_doc" body="${xmlEscape(r.text)}"/>`);
    lines.push('      </packagedElement>');
  }
  lines.push('    </packagedElement>');

  // Package 2: Blocks (BDD)
  lines.push(`    <packagedElement xmi:type="uml:Package" xmi:id="${modelId}_pkg_bdd" name="02_Structure_BDD">`);
  for (const b of project.bddBlocks) {
    const bid = xmlId(`blk_${b.id}`);
    lines.push(`      <packagedElement xmi:type="uml:Class" xmi:id="${bid}" name="${xmlEscape(b.name)}">`);
    for (const v of b.values) {
      const vid = xmlId(`val_${b.id}_${v.name}`);
      lines.push(
        `        <ownedAttribute xmi:type="uml:Property" xmi:id="${vid}" name="${xmlEscape(v.name)}" visibility="public">`
      );
      lines.push(
        `          <defaultValue xmi:type="uml:LiteralString" xmi:id="${vid}_dv" value="${xmlEscape(`${v.value}${v.unit ? ` ${v.unit}` : ''}`)}"/>`
      );
      lines.push('        </ownedAttribute>');
    }
    for (const op of b.operations) {
      const oid = xmlId(`op_${b.id}_${op}`);
      lines.push(`        <ownedOperation xmi:type="uml:Operation" xmi:id="${oid}" name="${xmlEscape(op)}"/>`);
    }
    lines.push('      </packagedElement>');
  }
  for (const rel of project.bddRelations) {
    const aid = xmlId(`rel_${rel.id}`);
    const end1 = `${aid}_e1`;
    const end2 = `${aid}_e2`;
    const agg = rel.type === 'composition' ? 'composite' : rel.type === 'aggregation' ? 'shared' : 'none';
    lines.push(
      `      <packagedElement xmi:type="uml:Association" xmi:id="${aid}" name="${xmlEscape(rel.label || rel.type)}" memberEnd="${end1} ${end2}">`
    );
    lines.push(
      `        <ownedEnd xmi:id="${end1}" type="${xmlId(`blk_${rel.from}`)}" aggregation="${agg}" association="${aid}"/>`
    );
    lines.push(
      `        <ownedEnd xmi:id="${end2}" type="${xmlId(`blk_${rel.to}`)}" association="${aid}"/>`
    );
    lines.push('      </packagedElement>');
  }
  lines.push('    </packagedElement>');

  // Package 3: Internal Block & MEI Flows (IBD)
  lines.push(`    <packagedElement xmi:type="uml:Package" xmi:id="${modelId}_pkg_ibd" name="03_Flows_IBD_MEI">`);
  lines.push(`      <packagedElement xmi:type="uml:Class" xmi:id="${modelId}_ibd_ctx" name="${xmlEscape(`${project.name}_IBD`)}">`);
  for (const p of project.ibd.parts) {
    lines.push(
      `        <ownedAttribute xmi:type="uml:Property" xmi:id="${xmlId(`part_${p.id}`)}" name="${xmlEscape(p.name)}" type="${xmlId(`blk_${p.blockId}`)}" aggregation="composite"/>`
    );
  }
  for (const c of project.ibd.connectors) {
    const cid = xmlId(`conn_${c.id}`);
    lines.push(
      `        <ownedConnector xmi:type="uml:Connector" xmi:id="${cid}" name="${xmlEscape(`${c.nature.toUpperCase()}: ${c.label}`)}">`
    );
    lines.push(`          <end xmi:id="${cid}_s" role="${xmlId(`part_${c.fromPartId}`)}"/>`);
    lines.push(`          <end xmi:id="${cid}_t" role="${xmlId(`part_${c.toPartId}`)}"/>`);
    lines.push('        </ownedConnector>');
  }
  lines.push('      </packagedElement>');
  lines.push('    </packagedElement>');

  // Package 4: ISO 3952 Kinematic Equivalence Classes & Joints
  lines.push(`    <packagedElement xmi:type="uml:Package" xmi:id="${modelId}_pkg_iso" name="04_Kinematics_ISO3952">`);
  for (const s of project.solids) {
    lines.push(
      `      <packagedElement xmi:type="uml:Class" xmi:id="${xmlId(`solid_${s.id}`)}" name="${xmlEscape(`${s.id}_${s.name}`)}">`
    );
    lines.push(
      `        <ownedComment xmi:id="${xmlId(`solid_${s.id}_c`)}" body="${xmlEscape(`isGround=${s.isGround}; material=${s.material || 'Acier S235'}; massKg=${s.massKg ?? 0.5}; role=${s.role}`)}"/>`
    );
    lines.push('      </packagedElement>');
  }
  for (const j of project.joints) {
    lines.push(
      `      <packagedElement xmi:type="uml:Dependency" xmi:id="${xmlId(`joint_${j.id}`)}" name="${xmlEscape(`${j.id}:${j.type}(${j.axis}) DDL=${j.ddl}`)}" client="${xmlId(`solid_${j.solid1}`)}" supplier="${xmlId(`solid_${j.solid2}`)}"/>`
    );
  }
  lines.push('    </packagedElement>');

  // Package 5: Traceability Dependencies (<<satisfy>>, <<deriveReqt>>)
  const satApps: Array<{ depId: string }> = [];
  const drvApps: Array<{ depId: string }> = [];
  lines.push(`    <packagedElement xmi:type="uml:Package" xmi:id="${modelId}_pkg_trace" name="05_Traceability">`);
  for (const r of project.requirements) {
    if (r.parentId) {
      const did = xmlId(`drv_${r.id}_${r.parentId}`);
      drvApps.push({ depId: did });
      lines.push(
        `      <packagedElement xmi:type="uml:Abstraction" xmi:id="${did}" client="${xmlId(`req_${r.id}`)}" supplier="${xmlId(`req_${r.parentId}`)}"/>`
      );
    }
    for (const bid of r.satisfiedBy) {
      const sid = xmlId(`sat_${bid}_${r.id}`);
      satApps.push({ depId: sid });
      lines.push(
        `      <packagedElement xmi:type="uml:Abstraction" xmi:id="${sid}" client="${xmlId(`blk_${bid}`)}" supplier="${xmlId(`req_${r.id}`)}"/>`
      );
    }
  }
  lines.push('    </packagedElement>');
  lines.push('  </uml:Model>');

  // SysML v1.6 Stereotype Applications
  for (const r of project.requirements) {
    lines.push(
      `  <sysml:Requirement xmi:id="${xmlId(`st_req_${r.id}`)}" id="${xmlEscape(r.id)}" text="${xmlEscape(r.text)}" base_Class="${xmlId(`req_${r.id}`)}"/>`
    );
  }
  for (const b of project.bddBlocks) {
    lines.push(
      `  <sysml:Block xmi:id="${xmlId(`st_blk_${b.id}`)}" base_Class="${xmlId(`blk_${b.id}`)}"/>`
    );
  }
  for (const s of satApps) {
    lines.push(`  <sysml:Satisfy xmi:id="${s.depId}_st" base_Abstraction="${s.depId}"/>`);
  }
  for (const d of drvApps) {
    lines.push(`  <sysml:DeriveReqt xmi:id="${d.depId}_st" base_Abstraction="${d.depId}"/>`);
  }

  lines.push('</xmi:XMI>');
  return `${lines.join('\n')}\n`;
}
