import type { JointType, MechaProject, Vec3 } from '../types/mecha';
import {
  classifyGrashof,
  detectGenericFourBarGeometry,
  detectGenericSliderCrankGeometry,
  solvePlanarFourBarPose,
} from './computationalMechanics';
import {
  solveCamFollower,
  solveGenevaDrive,
  solveToggleClamp,
  solveWhitworthQuickReturn,
} from './advancedSolvers';
import { solveCustomJointPositions } from './customMechanismSolver';
import {
  resolveSerialChainAngles,
  solvePlanarSerialChain,
  transformSerialChainPoint,
  type SerialChainModel,
  type SerialChainPose,
} from './serialChainKinematics';

export type ProjectionView = 'xy' | 'xz' | 'yz' | 'iso';

export interface Camera3D {
  yawDeg: number;
  pitchDeg: number;
  scale: number;
  panX: number;
  panY: number;
}

export interface RenderedSegment {
  id: string;
  solidId: string;
  p1: Vec3;
  p2: Vec3;
  kind: 'bar' | 'thick' | 'ground-hatched' | 'dashed' | 'screw' | 'rail';
  width?: number;
  label?: string;
}

export interface RenderedPolygon {
  id: string;
  solidId: string;
  points: Vec3[];
  fillOpacity?: number;
  strokeWidth?: number;
  dashed?: boolean;
}

export interface RenderedCircleGear {
  id: string;
  solidId: string;
  center: Vec3;
  radius: number;
  teeth: number;
  angleRad: number;
  internal?: boolean;
  label?: string;
}

export interface RenderedJoint {
  id: string;
  type: JointType;
  solid1: string;
  solid2: string;
  label: string;
  pos: Vec3;
  axisVec: Vec3;
  isAssumed?: boolean;
  labelOffset?: { dx: number; dy: number };
}

export interface RenderedVector {
  id: string;
  origin: Vec3;
  dir: Vec3; // scaled displacement in world units
  label: string;
  kind: 'velocity' | 'force';
  solidId: string;
  labelOffset?: { dx: number; dy: number };
}

export interface RenderedFrame {
  id: string;
  solidId: string;
  origin: Vec3;
  angleRad: number;
  label: string;
}

export interface RenderedTrajectory {
  id: string;
  solidId: string;
  points: Vec3[];
  color: string;
  closed?: boolean;
  label?: string;
}

export interface KinematicTelemetryItem {
  label: string;
  value: string;
  unit: string;
  accent?: string;
}

export interface KinematicValidation {
  status: 'exact' | 'approximate' | 'invalid' | 'unsupported';
  solver: string;
  residualMm?: number;
  assumptions: string[];
  errors: string[];
}

export interface KinematicSnapshot {
  segments: RenderedSegment[];
  polygons: RenderedPolygon[];
  gears: RenderedCircleGear[];
  joints: RenderedJoint[];
  vectors: RenderedVector[];
  frames: RenderedFrame[];
  trajectories: RenderedTrajectory[];
  groundSupports: Array<{ pos: Vec3; angleDeg: number }>;
  telemetry: KinematicTelemetryItem[];
  worldBounds: { cx: number; cy: number; cz: number; radius: number };
  validation?: KinematicValidation;
  endEffector?: Vec3;
}

export function axisNameToVec3(axis: string): Vec3 {
  switch (axis) {
    case 'x': return { x: 1, y: 0, z: 0 };
    case '-x': return { x: -1, y: 0, z: 0 };
    case 'y': return { x: 0, y: 1, z: 0 };
    case '-y': return { x: 0, y: -1, z: 0 };
    case 'z': return { x: 0, y: 0, z: 1 };
    case '-z': return { x: 0, y: 0, z: -1 };
    default: return { x: 0, y: 0, z: 1 };
  }
}

/** Projects a 3D mechanical coordinate (x right, y up, z toward viewer) into SVG 2D (x right, y down) */
export function projectPoint(
  p: Vec3,
  view: ProjectionView,
  camera: Camera3D,
  center: { cx: number; cy: number; cz: number },
  viewport: { w: number; h: number }
): { x: number; y: number; depth: number } {
  const dx = p.x - center.cx;
  const dy = p.y - center.cy;
  const dz = p.z - center.cz;

  let sx = 0;
  let sy = 0;
  let depth = 0;

  if (view === 'xy') {
    sx = dx;
    sy = -dy;
    depth = dz;
  } else if (view === 'xz') {
    sx = dx;
    sy = dz;
    depth = dy;
  } else if (view === 'yz') {
    sx = dz;
    sy = -dy;
    depth = dx;
  } else {
    // True interactive 3D orthographic rotation (yaw around world Y, pitch around camera X)
    const yaw = (camera.yawDeg * Math.PI) / 180;
    const pitch = (camera.pitchDeg * Math.PI) / 180;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    const x1 = dx * cosY + dz * sinY;
    const z1 = -dx * sinY + dz * cosY;
    const y2 = dy * cosP - z1 * sinP;
    const z2 = dy * sinP + z1 * cosP;

    sx = x1;
    sy = -y2;
    depth = z2;
  }

  return {
    x: viewport.w / 2 + camera.panX + sx * camera.scale,
    y: viewport.h / 2 + camera.panY + sy * camera.scale,
    depth,
  };
}

/** Determine whether a joint axis is perpendicular ('end') or in-plane ('axial') for the current view */
export function getJointSymbolProjection(
  axisVec: Vec3,
  view: ProjectionView,
  camera: Camera3D
): { orientation: 'axial' | 'end'; angleDeg: number } {
  const p0 = projectPoint({ x: 0, y: 0, z: 0 }, view, { ...camera, scale: 100, panX: 0, panY: 0 }, { cx: 0, cy: 0, cz: 0 }, { w: 0, h: 0 });
  const p1 = projectPoint(axisVec, view, { ...camera, scale: 100, panX: 0, panY: 0 }, { cx: 0, cy: 0, cz: 0 }, { w: 0, h: 0 });
  const vx = p1.x - p0.x;
  const vy = p1.y - p0.y;
  const len = Math.hypot(vx, vy);
  if (len < 28) {
    return { orientation: 'end', angleDeg: 0 };
  }
  return {
    orientation: 'axial',
    angleDeg: (Math.atan2(vy, vx) * 180) / Math.PI,
  };
}

/** Build exact parametric gear tooth polyline in 3D plane z = center.z */
export function buildGearToothPoints(
  center: Vec3,
  pitchRadius: number,
  teeth: number,
  angleRad: number,
  internal = false
): Vec3[] {
  const count = Math.max(8, Math.min(72, Math.round(teeth)));
  const m = (2 * pitchRadius) / count;
  const addendum = m * (internal ? 0.72 : 0.78);
  const dedendum = m * (internal ? 0.85 : 0.9);
  const rOuter = internal ? pitchRadius + dedendum : pitchRadius + addendum;
  const rInner = internal ? pitchRadius - addendum : Math.max(4, pitchRadius - dedendum);

  const pts: Vec3[] = [];
  const step = (2 * Math.PI) / count;
  for (let i = 0; i < count; i++) {
    const a0 = angleRad + i * step;
    const a1 = a0 + step * 0.16;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.56;
    const a4 = a0 + step * 0.74;
    const rA = internal ? rOuter : rInner;
    const rB = internal ? rInner : rOuter;
    pts.push({ x: center.x + rA * Math.cos(a0), y: center.y + rA * Math.sin(a0), z: center.z });
    pts.push({ x: center.x + rA * Math.cos(a1), y: center.y + rA * Math.sin(a1), z: center.z });
    pts.push({ x: center.x + rB * Math.cos(a2), y: center.y + rB * Math.sin(a2), z: center.z });
    pts.push({ x: center.x + rB * Math.cos(a3), y: center.y + rB * Math.sin(a3), z: center.z });
    pts.push({ x: center.x + rA * Math.cos(a4), y: center.y + rA * Math.sin(a4), z: center.z });
  }
  return pts;
}

/** Main kinematics solver dispatching to closed-form or generic BFS mechanism solver */
export function solveKinematics(
  project: MechaProject,
  inputVal: number,
  inputValues: Record<string, number> = {},
): KinematicSnapshot {
  switch (project.kinematics.preset) {
    case 'slider-crank':
      return solveSliderCrank(project, inputVal);
    case 'screw-gripper':
      return solveScrewGripper(project, inputVal);
    case 'planetary-gear':
      return solvePlanetaryGear(project, inputVal);
    case 'four-bar':
      return solveFourBar(project, inputVal);
    case 'geneva-drive':
      return solveGenevaDrive(project, inputVal);
    case 'cam-follower':
      return solveCamFollower(project, inputVal);
    case 'whitworth-quick-return':
      return solveWhitworthQuickReturn(project, inputVal);
    case 'toggle-clamp':
      return solveToggleClamp(project, inputVal);
    case 'serial-2r':
    case 'serial-3r':
      return solveSerialChain(project, inputVal, inputValues);
    default:
      return solveGenericMechanism(project, inputVal);
  }
}

function getJointType(project: MechaProject, id: string, fallback: JointType): JointType {
  return project.joints.find((j) => j.id === id)?.type ?? fallback;
}

function getJointAxis(project: MechaProject, id: string, fallback: Vec3): Vec3 {
  const j = project.joints.find((item) => item.id === id);
  return j ? axisNameToVec3(j.axis) : fallback;
}

function getJointAssumed(project: MechaProject, id: string): boolean {
  return Boolean(project.joints.find((item) => item.id === id)?.isAssumed);
}

/* ============================================================================
 * 1. SLIDER-CRANK (BIELLE-MANIVELLE) — Closed-form exact kinematics
 * ========================================================================== */
function readDeclaredDimension(
  project: MechaProject,
  blockId: string,
  valueName: string,
  dimensionKey: string,
): number {
  const block = project.bddBlocks.find((item) => item.id === blockId);
  const declared = block
    ? block.values.find((value) => value.name === valueName)?.value
    : project.kinematics.dimensions[dimensionKey];
  const value = Number(declared);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Dimension ${dimensionKey} manquante, non numérique ou non positive.`);
  }
  return value;
}

function isPlanarPivot(joint: MechaProject['joints'][number]): boolean {
  return joint.type === 'pivot' &&
    (joint.axis === 'z' || joint.axis === '-z') &&
    joint.ddl === 1 &&
    Boolean(joint.dof) &&
    joint.dof.tx === 0 && joint.dof.ty === 0 && joint.dof.tz === 0 &&
    joint.dof.rx === 0 && joint.dof.ry === 0 && joint.dof.rz === 1;
}

function isPlanarSlider(joint: MechaProject['joints'][number]): boolean {
  return joint.type === 'glissiere' &&
    (joint.axis === 'x' || joint.axis === '-x') &&
    joint.ddl === 1 &&
    Boolean(joint.dof) &&
    joint.dof.tx === 1 && joint.dof.ty === 0 && joint.dof.tz === 0 &&
    joint.dof.rx === 0 && joint.dof.ry === 0 && joint.dof.rz === 0;
}

/**
 * Check the rest geometry before calling a closed-loop template exact. A
 * spatial joint or a mismatched drawing length produces an approximate
 * projection, not a silently validated planar mechanism.
 */
function validatePlanarTemplate(
  project: MechaProject,
  kind: 'four-bar' | 'slider-crank',
  lengths: Record<string, number>,
): { exact: boolean; notes: string[] } {
  const notes: string[] = [];
  const planeZ = project.joints[0]?.position.z ?? 0;
  const expectedJointIds = kind === 'four-bar'
    ? ['L01', 'L12', 'L23', 'L03']
    : ['L01', 'L12', 'L23', 'L30'];
  if (project.joints.length !== 4) notes.push('La boucle doit contenir exactement quatre liaisons.');
  if (project.solids.filter((solid) => solid.isGround).length !== 1) {
    notes.push('La boucle doit avoir un seul solide bâti.');
  }
  for (const joint of project.joints) {
    if (![joint.position.x, joint.position.y, joint.position.z].every(Number.isFinite)) {
      notes.push(`Position non finie pour ${joint.id}.`);
    } else if (Math.abs(joint.position.z - planeZ) > 1e-6) {
      notes.push(`Le centre ${joint.id} n’appartient pas au plan XY.`);
    }
    if (!expectedJointIds.includes(joint.id)) {
      notes.push(`Liaison inattendue dans la boucle : ${joint.id}.`);
    } else if (kind === 'slider-crank' && joint.id === 'L30') {
      if (!isPlanarSlider(joint)) notes.push('L30 doit être une glissière plane à un DDL.');
    } else if (!isPlanarPivot(joint)) {
      notes.push(`${joint.id} doit être un pivot plan à un DDL.`);
    }
  }

  const checkLink = (solidId: string, declared: number, label: string) => {
    const segment = project.kinematics.segments.find((item) => item.solidId === solidId);
    if (!segment) {
      notes.push(`Segment ${label} manquant pour ${solidId}.`);
      return;
    }
    const { from, to } = segment;
    if (![from.x, from.y, from.z, to.x, to.y, to.z].every(Number.isFinite)) {
      notes.push(`Segment ${label} non fini.`);
      return;
    }
    if (Math.abs(from.z - planeZ) > 1e-6 || Math.abs(to.z - planeZ) > 1e-6) {
      notes.push(`Segment ${label} hors du plan XY.`);
    }
    const actual = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    if (Math.abs(actual - declared) > 1e-5 * Math.max(1, declared)) {
      notes.push(`Segment ${label} incompatible avec la dimension déclarée (${actual.toFixed(3)} contre ${declared.toFixed(3)} mm).`);
    }
  };
  if (kind === 'four-bar') {
    checkLink('S0', lengths.d, 'd');
    checkLink('S1', lengths.a, 'a');
    checkLink('S2', lengths.b, 'b');
    checkLink('S3', lengths.c, 'c');
  } else {
    checkLink('S1', lengths.R, 'R');
    checkLink('S2', lengths.L, 'L');
  }

  const checkPoint = (jointId: string, point: Vec3, label: string) => {
    const joint = project.joints.find((item) => item.id === jointId);
    if (!joint) return;
    if (Math.hypot(joint.position.x - point.x, joint.position.y - point.y, joint.position.z - point.z) > 1e-5) {
      notes.push(`${jointId} ne coïncide pas avec ${label}.`);
    }
  };
  const segment = (solidId: string) => project.kinematics.segments.find((item) => item.solidId === solidId);
  const crank = segment('S1');
  const coupler = segment('S2');
  if (crank) {
    checkPoint('L01', crank.from, 'le départ de la manivelle');
    checkPoint('L12', crank.to, 'l’articulation A');
  }
  if (coupler) {
    checkPoint('L12', coupler.from, 'le départ de la bielle');
    checkPoint('L23', coupler.to, 'l’articulation B');
  }
  if (kind === 'four-bar') {
    const rocker = segment('S3');
    if (rocker) checkPoint('L23', rocker.to, 'l’extrémité du balancier');
  }
  return { exact: notes.length === 0, notes };
}

function solveSliderCrank(project: MechaProject, thetaDeg: number): KinematicSnapshot {
  let R: number;
  let L: number;
  try {
    // A block value is authoritative when present; never silently replace an
    // invalid declared length with a different hard-coded template length.
    R = readDeclaredDimension(project, 'BLK-CRANK', 'rayon_R', 'R');
    L = readDeclaredDimension(project, 'BLK-ROD', 'entraxe_L', 'L');
  } catch (error) {
    return invalidKinematicSnapshot(
      project,
      error instanceof Error ? error.message : 'Dimensions du slider-crank invalides.',
      'planar-slider-crank-closure',
      Number.POSITIVE_INFINITY,
    );
  }
  if (L <= R) {
    return invalidKinematicSnapshot(
      project,
      'La bielle doit être plus longue que le rayon de manivelle pour une rotation complète.',
      'planar-slider-crank-closure',
      Number.POSITIVE_INFINITY,
    );
  }

  const theta = (thetaDeg * Math.PI) / 180;
  const lambda = R / L;
  const O: Vec3 = { x: 0, y: 0, z: 0 };
  const A: Vec3 = { x: R * Math.cos(theta), y: R * Math.sin(theta), z: 0 };
  const sinBeta = -lambda * Math.sin(theta);
  if (!Number.isFinite(thetaDeg) || Math.abs(sinBeta) > 1 + 1e-9) {
    return invalidKinematicSnapshot(
      project,
      'Le slider-crank n’a pas d’intersection réelle à cette position.',
      'planar-slider-crank-closure',
      Number.POSITIVE_INFINITY,
    );
  }
  const cosBeta = Math.sqrt(Math.max(0, 1 - Math.min(1, sinBeta * sinBeta)));
  const beta = Math.atan2(sinBeta, cosBeta);
  const xB = R * Math.cos(theta) + L * cosBeta;
  const B: Vec3 = { x: xB, y: 0, z: 0 };
  const closureResidualMm = Math.max(
    Math.abs(Math.hypot(B.x - A.x, B.y - A.y) - L),
    Math.abs(B.y),
  );
  if (!Number.isFinite(closureResidualMm) || closureResidualMm > 1e-5 || L <= R) {
    return invalidKinematicSnapshot(
      project,
      'Le slider-crank n’a pas de configuration géométrique valide pour ces dimensions.',
      'planar-slider-crank-closure',
      closureResidualMm,
    );
  }

  // Angular velocity ω1 = 20 rad/s nominal reference for readable vectors
  const omega1 = 20;
  const vAx = -R * omega1 * Math.sin(theta);
  const vAy = R * omega1 * Math.cos(theta);
  const vBx = -R * omega1 * (Math.sin(theta) + (lambda * Math.sin(2 * theta)) / (2 * cosBeta));
  const aBx = -R * omega1 * omega1 * (Math.cos(theta) + lambda * Math.cos(2 * theta));

  // Scale vectors for SVG display
  const vScale = 0.045;
  const pistonW = 40;
  const pistonH = 28;
  const xMin = L - R;
  const xMax = L + R;

  // Trajectories: crank circle + rod midpoint oval + piston segment
  const crankTraj: Vec3[] = [];
  const midRodTraj: Vec3[] = [];
  for (let i = 0; i <= 72; i++) {
    const t = (i / 72) * 2 * Math.PI;
    const ax = R * Math.cos(t);
    const ay = R * Math.sin(t);
    const cb = Math.sqrt(Math.max(0.01, 1 - Math.pow(lambda * Math.sin(t), 2)));
    const bx = ax + L * cb;
    crankTraj.push({ x: ax, y: ay, z: 0 });
    midRodTraj.push({ x: (ax + bx) / 2, y: ay / 2, z: 0 });
  }

  // Simulated combustion pressure pulse near TDC (0°..120°)
  const normAngle = ((thetaDeg % 360) + 360) % 360;
  const gasForceMag = normAngle < 120 ? 38 * Math.exp(-normAngle / 42) + 8 : 8;

  // Give slight z-depth features for 3D isometric richness
  const crankShaftBack: Vec3 = { x: 0, y: 0, z: -26 };
  const crankShaftFront: Vec3 = { x: 0, y: 0, z: 22 };
  const AFront: Vec3 = { x: A.x, y: A.y, z: 8 };
  const ABack: Vec3 = { x: A.x, y: A.y, z: -8 };

  const segments: RenderedSegment[] = [
    // Cylinder rails (S0)
    { id: 'cyl-top', solidId: 'S0', p1: { x: xMin - 28, y: pistonH / 2 + 5, z: 0 }, p2: { x: xMax + 34, y: pistonH / 2 + 5, z: 0 }, kind: 'rail' },
    { id: 'cyl-bot', solidId: 'S0', p1: { x: xMin - 28, y: -pistonH / 2 - 5, z: 0 }, p2: { x: xMax + 34, y: -pistonH / 2 - 5, z: 0 }, kind: 'rail' },
    { id: 'cyl-head', solidId: 'S0', p1: { x: xMax + 34, y: -pistonH / 2 - 8, z: 0 }, p2: { x: xMax + 34, y: pistonH / 2 + 8, z: 0 }, kind: 'ground-hatched', width: 3.5 },
    { id: 'cyl-axis', solidId: 'S0', p1: { x: -R - 22, y: 0, z: 0 }, p2: { x: xMax + 42, y: 0, z: 0 }, kind: 'dashed' },
    // 3D crankshaft bearing axis
    { id: 's1-shaft', solidId: 'S1', p1: crankShaftBack, p2: crankShaftFront, kind: 'bar', width: 4 },
    // Crank counterweight stub
    { id: 's1-cw', solidId: 'S1', p1: O, p2: { x: -A.x * 0.42, y: -A.y * 0.42, z: 0 }, kind: 'thick', width: 9 },
    // Crank web arms in 3D
    { id: 's1-arm-1', solidId: 'S1', p1: { x: 0, y: 0, z: -8 }, p2: ABack, kind: 'thick', width: 5.5 },
    { id: 's1-arm-2', solidId: 'S1', p1: { x: 0, y: 0, z: 8 }, p2: AFront, kind: 'thick', width: 5.5 },
    { id: 's1-pin', solidId: 'S1', p1: ABack, p2: AFront, kind: 'bar', width: 4.5 },
    // Main kinematic segment S1
    { id: 's1-main', solidId: 'S1', p1: O, p2: A, kind: 'bar', width: 3.5, label: `R = ${R}` },
    // Connecting rod S2
    { id: 's2-rod', solidId: 'S2', p1: A, p2: B, kind: 'thick', width: 5.5, label: `L = ${L}` },
    // Piston guide pin in 3D
    { id: 's3-pin', solidId: 'S3', p1: { x: B.x, y: 0, z: -12 }, p2: { x: B.x, y: 0, z: 12 }, kind: 'bar', width: 3 },
  ];

  const polygons: RenderedPolygon[] = [
    // Combustion chamber translucent gas
    {
      id: 'gas-chamber',
      solidId: 'S0',
      points: [
        { x: B.x + pistonW / 2, y: -pistonH / 2 - 3, z: 0 },
        { x: xMax + 32, y: -pistonH / 2 - 3, z: 0 },
        { x: xMax + 32, y: pistonH / 2 + 3, z: 0 },
        { x: B.x + pistonW / 2, y: pistonH / 2 + 3, z: 0 },
      ],
      fillOpacity: normAngle < 90 ? 0.22 : 0.06,
      strokeWidth: 0,
    },
    // Piston box S3 (front and back faces for 3D look)
    {
      id: 's3-piston-front',
      solidId: 'S3',
      points: [
        { x: B.x - pistonW / 2, y: -pistonH / 2, z: 10 },
        { x: B.x + pistonW / 2, y: -pistonH / 2, z: 10 },
        { x: B.x + pistonW / 2, y: pistonH / 2, z: 10 },
        { x: B.x - pistonW / 2, y: pistonH / 2, z: 10 },
      ],
      fillOpacity: 0.2,
      strokeWidth: 2.2,
    },
    {
      id: 's3-piston-back',
      solidId: 'S3',
      points: [
        { x: B.x - pistonW / 2, y: -pistonH / 2, z: -10 },
        { x: B.x + pistonW / 2, y: -pistonH / 2, z: -10 },
        { x: B.x + pistonW / 2, y: pistonH / 2, z: -10 },
        { x: B.x - pistonW / 2, y: pistonH / 2, z: -10 },
      ],
      fillOpacity: 0.12,
      strokeWidth: 1.5,
      dashed: true,
    },
  ];

  const joints: RenderedJoint[] = [
    { id: 'L01', type: getJointType(project, 'L01', 'pivot'), solid1: 'S0', solid2: 'S1', label: 'O (L01)', pos: O, axisVec: getJointAxis(project, 'L01', { x: 0, y: 0, z: 1 }), isAssumed: getJointAssumed(project, 'L01') },
    { id: 'L12', type: getJointType(project, 'L12', 'rotule'), solid1: 'S1', solid2: 'S2', label: 'A (L12)', pos: A, axisVec: getJointAxis(project, 'L12', { x: 0, y: 0, z: 1 }), isAssumed: getJointAssumed(project, 'L12') },
    { id: 'L23', type: getJointType(project, 'L23', 'pivot'), solid1: 'S2', solid2: 'S3', label: 'B (L23)', pos: B, axisVec: getJointAxis(project, 'L23', { x: 0, y: 0, z: 1 }), isAssumed: getJointAssumed(project, 'L23') },
    { id: 'L30', type: getJointType(project, 'L30', 'pivot_glissant'), solid1: 'S3', solid2: 'S0', label: 'L30', pos: { x: B.x, y: -pistonH / 2 - 5, z: 0 }, axisVec: getJointAxis(project, 'L30', { x: 1, y: 0, z: 0 }), isAssumed: getJointAssumed(project, 'L30') },
  ];

  const vectors: RenderedVector[] = [
    {
      id: 'v-A',
      origin: A,
      dir: { x: vAx * vScale, y: vAy * vScale, z: 0 },
      label: `V(A) = ${(Math.hypot(vAx, vAy) / 1000).toFixed(2)} m/s`,
      kind: 'velocity',
      solidId: 'S1',
    },
    {
      id: 'v-B',
      origin: { x: B.x, y: pistonH / 2 + 12, z: 0 },
      dir: { x: vBx * vScale, y: 0, z: 0 },
      label: `V(B) = ${(vBx / 1000).toFixed(2)} m/s`,
      kind: 'velocity',
      solidId: 'S3',
    },
    {
      id: 'f-gas',
      origin: { x: xMax + 26, y: 0, z: 0 },
      dir: { x: -gasForceMag, y: 0, z: 0 },
      label: 'F_gaz',
      kind: 'force',
      solidId: 'S3',
    },
  ];

  const frames: RenderedFrame[] = [
    { id: 'R0', solidId: 'S0', origin: O, angleRad: 0, label: 'R₀' },
    { id: 'R1', solidId: 'S1', origin: A, angleRad: theta, label: 'R₁' },
    { id: 'R2', solidId: 'S2', origin: { x: (A.x + B.x) / 2, y: A.y / 2, z: 0 }, angleRad: beta, label: 'R₂' },
  ];

  const trajectories: RenderedTrajectory[] = [
    { id: 't-A', solidId: 'S1', points: crankTraj, color: '#00F5D4', closed: true, label: 'T(A ∈ S1/S0)' },
    { id: 't-G2', solidId: 'S2', points: midRodTraj, color: '#F59E0B', closed: true, label: 'T(G₂ ∈ S2/S0)' },
    { id: 't-B', solidId: 'S3', points: [{ x: xMin, y: 0, z: 0 }, { x: xMax, y: 0, z: 0 }], color: '#F43F5E', closed: false, label: 'Course 2R' },
  ];

  const strokePos = xMax - xB;
  const tdcState = strokePos < 2 ? 'PMH' : strokePos > 2 * R - 2 ? 'PMB' : 'Course';

  return {
    segments,
    polygons,
    gears: [],
    joints,
    vectors,
    frames,
    trajectories,
    groundSupports: [
      { pos: { x: 0, y: -16, z: 0 }, angleDeg: 0 },
      { pos: { x: xMin + 12, y: -pistonH / 2 - 12, z: 0 }, angleDeg: 0 },
      { pos: { x: xMax + 10, y: pistonH / 2 + 12, z: 0 }, angleDeg: 180 },
    ],
    telemetry: [
      { label: 'Angle θ₁', value: `${thetaDeg.toFixed(0)}`, unit: '°', accent: '#00F5D4' },
      { label: 'Obliquité β', value: `${((beta * 180) / Math.PI).toFixed(1)}`, unit: '°', accent: '#F59E0B' },
      { label: 'Position x_B', value: `${xB.toFixed(1)}`, unit: 'mm', accent: '#F43F5E' },
      { label: 'Course / PMH', value: `${strokePos.toFixed(1)}`, unit: `mm (${tdcState})`, accent: '#E2E8F0' },
      { label: 'Vitesse v_B', value: `${(vBx / 1000).toFixed(2)}`, unit: 'm/s (@20rad/s)', accent: '#10B981' },
      { label: 'Accél. a_B', value: `${(aBx / 1000).toFixed(1)}`, unit: 'm/s²', accent: '#A78BFA' },
    ],
    worldBounds: { cx: (xMax - R) / 2 + 8, cy: 0, cz: 0, radius: (xMax + R) / 2 + 52 },
    validation: (() => {
      const geometry = validatePlanarTemplate(project, 'slider-crank', { R, L });
      return {
        // Exact FK is reserved for validated open serial chains. Closed-loop
        // templates remain explicitly approximate projections.
        status: 'approximate' as const,
        solver: 'planar-slider-crank-closure',
        residualMm: closureResidualMm,
        assumptions: [
          'Modèle plan 3R+1P ; guidage horizontal et longueurs du gabarit paramétrique.',
          ...(geometry.exact
            ? ['Pivots, glissière, centres et segments validés dans le plan XY ; statut exact réservé aux chaînes sérielles.']
            : geometry.notes),
        ],
        errors: [],
      };
    })(),
  };
}

/* ============================================================================
 * 2. SCREW-NUT SYMMETRICAL GRIPPER — Closed-form exact circle-circle IK
 * ========================================================================== */
function solveCircleIntersection(
  b: { x: number; y: number },
  r1: number,
  d: { x: number; y: number },
  r2: number,
  upper: boolean
): { x: number; y: number } {
  const dx = d.x - b.x;
  const dy = d.y - b.y;
  const dist = Math.max(0.001, Math.hypot(dx, dy));
  const clamped = Math.min(r1 + r2 - 0.5, Math.max(Math.abs(r1 - r2) + 0.5, dist));
  const a = (r1 * r1 - r2 * r2 + clamped * clamped) / (2 * clamped);
  const h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const px = b.x + (a * dx) / dist;
  const py = b.y + (a * dy) / dist;
  const rx = (-dy * h) / dist;
  const ry = (dx * h) / dist;
  const c1 = { x: px + rx, y: py + ry };
  const c2 = { x: px - rx, y: py - ry };
  return upper ? (c1.y >= c2.y ? c1 : c2) : c1.y <= c2.y ? c1 : c2;
}

function solveScrewGripper(project: MechaProject, strokeMm: number): KinematicSnapshot {
  const screwBlock = project.bddBlocks.find((b) => b.id === 'BLK-SCREW');
  const pVal = Number(screwBlock?.values.find((v) => v.name === 'pas_p')?.value);
  const pitch = Number.isFinite(pVal) && pVal > 0 ? pVal : 4;

  const nutX = -22 + strokeMm * 0.96;
  const nutY = 14;
  const linkLen = 62;
  const leverBack = 32;
  const jawLen = 62;
  const tipLen = 20;
  const D1 = { x: 74, y: 26, z: 0 };
  const D2 = { x: 74, y: -26, z: 0 };
  const B1 = { x: nutX + 12, y: nutY, z: 0 };
  const B2 = { x: nutX + 12, y: -nutY, z: 0 };

  const c1xy = solveCircleIntersection(B1, linkLen, D1, leverBack, true);
  const c2xy = solveCircleIntersection(B2, linkLen, D2, leverBack, false);
  const C1: Vec3 = { x: c1xy.x, y: c1xy.y, z: 0 };
  const C2: Vec3 = { x: c2xy.x, y: c2xy.y, z: 0 };

  // Rigid-body finger jaw & pad rotation derived from lever D->C
  const alphaBack1 = Math.atan2(C1.y - D1.y, C1.x - D1.x);
  const alphaJaw1 = alphaBack1 - (120 * Math.PI) / 180;
  const alphaBack2 = Math.atan2(C2.y - D2.y, C2.x - D2.x);
  const alphaJaw2 = alphaBack2 + (120 * Math.PI) / 180;

  const E1: Vec3 = { x: D1.x + jawLen * Math.cos(alphaJaw1), y: D1.y + jawLen * Math.sin(alphaJaw1), z: 0 };
  const E2: Vec3 = { x: D2.x + jawLen * Math.cos(alphaJaw2), y: D2.y + jawLen * Math.sin(alphaJaw2), z: 0 };
  const tipAng1 = alphaJaw1 - (22 * Math.PI) / 180;
  const tipAng2 = alphaJaw2 + (22 * Math.PI) / 180;
  const Tip1: Vec3 = { x: E1.x + tipLen * Math.cos(tipAng1), y: E1.y + tipLen * Math.sin(tipAng1), z: 0 };
  const Tip2: Vec3 = { x: E2.x + tipLen * Math.cos(tipAng2), y: E2.y + tipLen * Math.sin(tipAng2), z: 0 };

  const openingMm = Math.max(0, (Tip1.y - Tip2.y) * 0.547);
  const screwTurns = strokeMm / pitch;

  // Trajectories for C1, Tip1, Tip2
  const trajTip1: Vec3[] = [];
  const trajTip2: Vec3[] = [];
  const trajC1: Vec3[] = [];
  for (let i = 0; i <= 32; i++) {
    const s = (i / 32) * 28;
    const nx = -22 + s * 0.96;
    const cc1 = solveCircleIntersection({ x: nx + 12, y: nutY }, linkLen, D1, leverBack, true);
    const cc2 = solveCircleIntersection({ x: nx + 12, y: -nutY }, linkLen, D2, leverBack, false);
    const a1 = Math.atan2(cc1.y - D1.y, cc1.x - D1.x) - (120 * Math.PI) / 180;
    const a2 = Math.atan2(cc2.y - D2.y, cc2.x - D2.x) + (120 * Math.PI) / 180;
    const ta1 = a1 - (22 * Math.PI) / 180;
    const ta2 = a2 + (22 * Math.PI) / 180;
    trajC1.push({ x: cc1.x, y: cc1.y, z: 0 });
    trajTip1.push({ x: D1.x + jawLen * Math.cos(a1) + tipLen * Math.cos(ta1), y: D1.y + jawLen * Math.sin(a1) + tipLen * Math.sin(ta1), z: 0 });
    trajTip2.push({ x: D2.x + jawLen * Math.cos(a2) + tipLen * Math.cos(ta2), y: D2.y + jawLen * Math.sin(a2) + tipLen * Math.sin(ta2), z: 0 });
  }

  // Numerical velocity of tips for dx = +0.4 mm
  const dt = 0.4;
  const nx2 = -22 + Math.min(28, strokeMm + dt) * 0.96;
  const cc1n = solveCircleIntersection({ x: nx2 + 12, y: nutY }, linkLen, D1, leverBack, true);
  const a1n = Math.atan2(cc1n.y - D1.y, cc1n.x - D1.x) - (120 * Math.PI) / 180;
  const ta1n = a1n - (22 * Math.PI) / 180;
  const tip1n = { x: D1.x + jawLen * Math.cos(a1n) + tipLen * Math.cos(ta1n), y: D1.y + jawLen * Math.sin(a1n) + tipLen * Math.sin(ta1n) };
  const vTipY = (tip1n.y - Tip1.y) / dt;
  const vTipX = (tip1n.x - Tip1.x) / dt;

  const segments: RenderedSegment[] = [
    // Chassis frame S0 (widened vertically so anti-rotation rail L02 is cleanly separated in XY!)
    { id: 'f-left', solidId: 'S0', p1: { x: -104, y: -46, z: 0 }, p2: { x: -104, y: 46, z: 0 }, kind: 'ground-hatched', width: 3.5 },
    { id: 'f-top', solidId: 'S0', p1: { x: -104, y: 46, z: 0 }, p2: { x: 74, y: 46, z: 0 }, kind: 'rail' },
    { id: 'f-bot', solidId: 'S0', p1: { x: -104, y: -46, z: 0 }, p2: { x: 74, y: -46, z: 0 }, kind: 'rail' },
    { id: 'f-d1', solidId: 'S0', p1: { x: 74, y: 46, z: 0 }, p2: D1, kind: 'bar', width: 2.5 },
    { id: 'f-d2', solidId: 'S0', p1: { x: 74, y: -46, z: 0 }, p2: D2, kind: 'bar', width: 2.5 },
    { id: 'f-guide', solidId: 'S0', p1: { x: -64, y: -32, z: -10 }, p2: { x: 46, y: -32, z: -10 }, kind: 'rail' },
    { id: 'f-axis', solidId: 'S0', p1: { x: -120, y: 0, z: 0 }, p2: { x: 188, y: 0, z: 0 }, kind: 'dashed' },
    // Screw S1
    { id: 's1-motor', solidId: 'S1', p1: { x: -120, y: 0, z: 0 }, p2: { x: -78, y: 0, z: 0 }, kind: 'thick', width: 8 },
    { id: 's1-screw', solidId: 'S1', p1: { x: -78, y: 0, z: 0 }, p2: { x: 48, y: 0, z: 0 }, kind: 'screw', width: 4.5 },
    // Nut S2 bracket + downward anti-rotation arm to rail E (L02)
    { id: 's2-vert', solidId: 'S2', p1: B2, p2: B1, kind: 'thick', width: 5 },
    { id: 's2-arm1', solidId: 'S2', p1: { x: nutX, y: 0, z: 0 }, p2: { x: nutX + 12, y: 0, z: 0 }, kind: 'thick', width: 6 },
    { id: 's2-antirot', solidId: 'S2', p1: { x: nutX - 4, y: -10, z: 0 }, p2: { x: nutX - 4, y: -32, z: -10 }, kind: 'bar', width: 2.8 },
    // Upper link S3
    { id: 's3-link', solidId: 'S3', p1: B1, p2: C1, kind: 'thick', width: 4.2 },
    // Lower link S4
    { id: 's4-link', solidId: 'S4', p1: B2, p2: C2, kind: 'thick', width: 4.2 },
    // Upper finger S5
    { id: 's5-back', solidId: 'S5', p1: C1, p2: D1, kind: 'thick', width: 5.5 },
    { id: 's5-jaw', solidId: 'S5', p1: D1, p2: E1, kind: 'thick', width: 5.5 },
    { id: 's5-tip', solidId: 'S5', p1: E1, p2: Tip1, kind: 'thick', width: 7 },
    // Lower finger S6
    { id: 's6-back', solidId: 'S6', p1: C2, p2: D2, kind: 'thick', width: 5.5 },
    { id: 's6-jaw', solidId: 'S6', p1: D2, p2: E2, kind: 'thick', width: 5.5 },
    { id: 's6-tip', solidId: 'S6', p1: E2, p2: Tip2, kind: 'thick', width: 7 },
  ];

  // Add subtle animated thread notches on screw S1 showing real rotation!
  const phase = (strokeMm % pitch) * 1.45;
  for (let x = -70 + phase; x < 44; x += 8) {
    segments.push({
      id: `th-${x.toFixed(1)}`,
      solidId: 'S1',
      p1: { x, y: -5, z: 4 },
      p2: { x: x + 3, y: 5, z: -4 },
      kind: 'bar',
      width: 1.2,
    });
  }

  const polygons: RenderedPolygon[] = [
    // Nut S2 housing
    {
      id: 's2-box',
      solidId: 'S2',
      points: [
        { x: nutX - 12, y: -10, z: 8 },
        { x: nutX + 12, y: -10, z: 8 },
        { x: nutX + 12, y: 10, z: 8 },
        { x: nutX - 12, y: 10, z: 8 },
      ],
      fillOpacity: 0.25,
      strokeWidth: 2,
    },
    // Gripped target object preview
    {
      id: 'target-obj',
      solidId: 'S0',
      points: [
        { x: 145, y: -6, z: 0 },
        { x: 162, y: -6, z: 0 },
        { x: 162, y: 6, z: 0 },
        { x: 145, y: 6, z: 0 },
      ],
      fillOpacity: 0.14,
      strokeWidth: 1.2,
      dashed: true,
    },
  ];

  const joints: RenderedJoint[] = [
    { id: 'L01', type: getJointType(project, 'L01', 'pivot'), solid1: 'S0', solid2: 'S1', label: 'O (L01)', pos: { x: -78, y: 0, z: 0 }, axisVec: getJointAxis(project, 'L01', { x: 1, y: 0, z: 0 }), labelOffset: { dx: 0, dy: -22 } },
    { id: 'L12', type: getJointType(project, 'L12', 'helicoidale'), solid1: 'S1', solid2: 'S2', label: `A (L12 · p=${pitch})`, pos: { x: nutX, y: 0, z: 0 }, axisVec: getJointAxis(project, 'L12', { x: 1, y: 0, z: 0 }), labelOffset: { dx: -44, dy: -20 } },
    { id: 'L02', type: getJointType(project, 'L02', 'glissiere'), solid1: 'S0', solid2: 'S2', label: 'E (L02)', pos: { x: nutX - 4, y: -32, z: -10 }, axisVec: getJointAxis(project, 'L02', { x: 1, y: 0, z: 0 }), labelOffset: { dx: 0, dy: 24 } },
    { id: 'L23', type: getJointType(project, 'L23', 'rotule'), solid1: 'S2', solid2: 'S3', label: 'B₁', pos: B1, axisVec: { x: 0, y: 0, z: 1 }, isAssumed: getJointAssumed(project, 'L23'), labelOffset: { dx: -16, dy: -18 } },
    { id: 'L35', type: getJointType(project, 'L35', 'rotule'), solid1: 'S3', solid2: 'S5', label: 'C₁', pos: C1, axisVec: { x: 0, y: 0, z: 1 }, isAssumed: getJointAssumed(project, 'L35'), labelOffset: { dx: 0, dy: -20 } },
    { id: 'L05', type: getJointType(project, 'L05', 'pivot'), solid1: 'S0', solid2: 'S5', label: 'D₁', pos: D1, axisVec: { x: 0, y: 0, z: 1 }, labelOffset: { dx: 18, dy: -16 } },
    { id: 'L24', type: getJointType(project, 'L24', 'rotule'), solid1: 'S2', solid2: 'S4', label: 'B₂', pos: B2, axisVec: { x: 0, y: 0, z: 1 }, isAssumed: getJointAssumed(project, 'L24'), labelOffset: { dx: 18, dy: 16 } },
    { id: 'L46', type: getJointType(project, 'L46', 'rotule'), solid1: 'S4', solid2: 'S6', label: 'C₂', pos: C2, axisVec: { x: 0, y: 0, z: 1 }, isAssumed: getJointAssumed(project, 'L46'), labelOffset: { dx: 0, dy: 24 } },
    { id: 'L06', type: getJointType(project, 'L06', 'pivot'), solid1: 'S0', solid2: 'S6', label: 'D₂', pos: D2, axisVec: { x: 0, y: 0, z: 1 }, labelOffset: { dx: 18, dy: 20 } },
  ];

  const vectors: RenderedVector[] = [
    { id: 'v-nut', origin: { x: nutX, y: 31, z: 0 }, dir: { x: 26, y: 0, z: 0 }, label: 'V(S2/S0)', kind: 'velocity', solidId: 'S2', labelOffset: { dx: 0, dy: -12 } },
    { id: 'v-t1', origin: { x: Tip1.x - 3, y: Tip1.y + 4, z: 0 }, dir: { x: vTipX * 14, y: vTipY * 14, z: 0 }, label: 'V(P₁)', kind: 'velocity', solidId: 'S5', labelOffset: { dx: -26, dy: -12 } },
    { id: 'v-t2', origin: { x: Tip2.x - 3, y: Tip2.y - 4, z: 0 }, dir: { x: vTipX * 14, y: -vTipY * 14, z: 0 }, label: 'V(P₂)', kind: 'velocity', solidId: 'S6', labelOffset: { dx: -26, dy: 16 } },
    { id: 'f-s1', origin: { x: Tip1.x + 12, y: Math.max(18, Tip1.y + 8), z: 0 }, dir: { x: 0, y: -18, z: 0 }, label: 'F_serrage', kind: 'force', solidId: 'S5', labelOffset: { dx: 34, dy: -4 } },
    { id: 'f-s2', origin: { x: Tip2.x + 12, y: Math.min(-18, Tip2.y - 8), z: 0 }, dir: { x: 0, y: 18, z: 0 }, label: 'F_serrage', kind: 'force', solidId: 'S6', labelOffset: { dx: 34, dy: 8 } },
  ];

  const effRatio = Math.max(0.25, Math.abs(vTipY) > 0.05 ? 1 / Math.abs(vTipY) : 1.5);
  const fAxial = (0.45 * 2 * Math.PI * 0.42) / (pitch / 1000);
  const fClamp = Math.min(260, (fAxial / 2) * 0.36 * effRatio);

  return {
    segments,
    polygons,
    gears: [],
    joints,
    vectors,
    frames: [
      { id: 'R0', solidId: 'S0', origin: { x: -78, y: 0, z: 0 }, angleRad: 0, label: 'R₀' },
      { id: 'R5', solidId: 'S5', origin: D1, angleRad: alphaJaw1, label: 'R₅' },
    ],
    trajectories: [
      { id: 't-c1', solidId: 'S3', points: trajC1, color: '#F43F5E', label: 'Arc C₁' },
      { id: 't-tip1', solidId: 'S5', points: trajTip1, color: '#10B981', label: 'Mors sup.' },
      { id: 't-tip2', solidId: 'S6', points: trajTip2, color: '#38BDF8', label: 'Mors inf.' },
    ],
    groundSupports: [
      { pos: { x: -102, y: -46, z: 0 }, angleDeg: 0 },
      { pos: { x: 74, y: 46, z: 0 }, angleDeg: 180 },
      { pos: { x: 74, y: -46, z: 0 }, angleDeg: 0 },
    ],
    telemetry: [
      { label: 'Course écrou x', value: `${strokeMm.toFixed(1)}`, unit: 'mm', accent: '#F59E0B' },
      { label: 'Rotations vis', value: `${screwTurns.toFixed(2)}`, unit: 'tr', accent: '#00F5D4' },
      { label: 'Ouverture mors', value: `${openingMm.toFixed(1)}`, unit: 'mm', accent: '#10B981' },
      { label: 'Angle doigt', value: `${((alphaJaw1 * 180) / Math.PI).toFixed(1)}`, unit: '°', accent: '#38BDF8' },
      { label: 'Effort axial vis', value: `${fAxial.toFixed(0)}`, unit: 'N', accent: '#A78BFA' },
      { label: 'Serrage estimé', value: `${fClamp.toFixed(0)}`, unit: 'N / mors', accent: '#F43F5E' },
    ],
    worldBounds: { cx: 36, cy: 0, cz: 0, radius: 175 },
  };
}

/* ============================================================================
 * 3. EPICYCLIC PLANETARY GEAR TRAIN — Exact Willis formula
 * ========================================================================== */
function solvePlanetaryGear(project: MechaProject, thetaSunDeg: number): KinematicSnapshot {
  const sunBlk = project.bddBlocks.find((b) => b.id === 'BLK-SUN');
  const satBlk = project.bddBlocks.find((b) => b.id === 'BLK-SAT');
  const ringBlk = project.bddBlocks.find((b) => b.id === 'BLK-RING');

  const Z1 = Number(sunBlk?.values.find((v) => v.name === 'dents_Z1')?.value) || (project.kinematics.dimensions.Z1 ?? 20);
  const Z2 = Number(satBlk?.values.find((v) => v.name === 'dents_Z2')?.value) || (project.kinematics.dimensions.Z2 ?? 20);
  const Z0 = Number(ringBlk?.values.find((v) => v.name === 'dents_Z0')?.value) || (project.kinematics.dimensions.Z0 ?? Z1 + 2 * Z2);
  const m = 2.6; // visual pitch scale

  const R1 = (m * Z1) / 2;
  const R2 = (m * Z2) / 2;
  const R0 = R1 + 2 * R2; // exact visual mesh radius
  const Rc = R1 + R2; // carrier radius OB

  // Willis: r = ω3/ω1 = Z1 / (Z1 + Z0)
  const ratio = Z1 / (Z1 + Z0);
  const theta1 = (thetaSunDeg * Math.PI) / 180;
  const theta3 = theta1 * ratio;
  // ω2/0 = ω3/0 - (Z1/Z2)*(ω1/0 - ω3/0)
  const omega2Ratio = ratio - (Z1 / Z2) * (1 - ratio);
  const theta2 = theta1 * omega2Ratio;

  const numPlanets = 3;
  const gears: RenderedCircleGear[] = [
    { id: 'g-ring', solidId: 'S0', center: { x: 0, y: 0, z: 0 }, radius: R0, teeth: Z0, angleRad: 0, internal: true, label: `Z₀=${Z0}` },
    { id: 'g-sun', solidId: 'S1', center: { x: 0, y: 0, z: 0 }, radius: R1, teeth: Z1, angleRad: theta1, label: `Z₁=${Z1}` },
  ];

  const segments: RenderedSegment[] = [
    // Input & output coaxial shafts in 3D
    { id: 'sh-in', solidId: 'S1', p1: { x: 0, y: 0, z: -40 }, p2: { x: 0, y: 0, z: 10 }, kind: 'thick', width: 5.5, label: 'Entrée ω₁' },
    { id: 'sh-out', solidId: 'S3', p1: { x: 0, y: 0, z: 18 }, p2: { x: 0, y: 0, z: 54 }, kind: 'thick', width: 6.5, label: 'Sortie ω₃' },
    // Sun radial index marker
    { id: 'sun-mark', solidId: 'S1', p1: { x: 0, y: 0, z: 2 }, p2: { x: R1 * 0.78 * Math.cos(theta1), y: R1 * 0.78 * Math.sin(theta1), z: 2 }, kind: 'bar', width: 3 },
  ];

  const planetCenters: Vec3[] = [];
  for (let k = 0; k < numPlanets; k++) {
    const phi = theta3 + (k * 2 * Math.PI) / numPlanets;
    const B: Vec3 = { x: Rc * Math.cos(phi), y: Rc * Math.sin(phi), z: 0 };
    planetCenters.push(B);
    const phaseTooth = Math.PI / Z2 + phi * (1 + Z1 / Z2);
    gears.push({
      id: `g-sat-${k}`,
      solidId: 'S2',
      center: B,
      radius: R2,
      teeth: Z2,
      angleRad: theta2 + phaseTooth,
      label: k === 0 ? `Z₂=${Z2}` : undefined,
    });
    // Carrier arm S3 offset in z = +18 for clear 3D readability
    segments.push({
      id: `car-arm-${k}`,
      solidId: 'S3',
      p1: { x: 0, y: 0, z: 18 },
      p2: { x: B.x, y: B.y, z: 18 },
      kind: 'thick',
      width: 4.5,
    });
    segments.push({
      id: `car-pin-${k}`,
      solidId: 'S3',
      p1: { x: B.x, y: B.y, z: 18 },
      p2: { x: B.x, y: B.y, z: -6 },
      kind: 'bar',
      width: 3,
    });
    // Planet spin marker line
    const pAngle = theta2 + (k * 2 * Math.PI) / numPlanets;
    segments.push({
      id: `sat-mark-${k}`,
      solidId: 'S2',
      p1: { x: B.x, y: B.y, z: 2 },
      p2: { x: B.x + R2 * 0.75 * Math.cos(pAngle), y: B.y + R2 * 0.75 * Math.sin(pAngle), z: 2 },
      kind: 'bar',
      width: 2.5,
    });
  }

  const B0 = planetCenters[0];
  const phi0 = theta3;
  const I1: Vec3 = { x: R1 * Math.cos(phi0), y: R1 * Math.sin(phi0), z: 0 };
  const I0: Vec3 = { x: R0 * Math.cos(phi0), y: R0 * Math.sin(phi0), z: 0 };

  // Carrier orbit + hypocycloid curve of a point on planet S2!
  const carrierTraj: Vec3[] = [];
  const hypoTraj: Vec3[] = [];
  for (let i = 0; i <= 144; i++) {
    const t1 = (i / 144) * 4 * Math.PI * (1 / ratio) * 0.5;
    const t3 = t1 * ratio;
    const t2 = t1 * omega2Ratio;
    const cx = Rc * Math.cos(t3);
    const cy = Rc * Math.sin(t3);
    if (i <= 72) {
      const a = (i / 72) * 2 * Math.PI;
      carrierTraj.push({ x: Rc * Math.cos(a), y: Rc * Math.sin(a), z: 0 });
    }
    hypoTraj.push({
      x: cx + R2 * 0.85 * Math.cos(t2),
      y: cy + R2 * 0.85 * Math.sin(t2),
      z: 0,
    });
  }

  // Tangential unit vector at phi0
  const tx = -Math.sin(phi0);
  const ty = Math.cos(phi0);

  const joints: RenderedJoint[] = [
    { id: 'L01', type: getJointType(project, 'L01', 'pivot'), solid1: 'S0', solid2: 'S1', label: 'O (L01)', pos: { x: 0, y: 0, z: -24 }, axisVec: { x: 0, y: 0, z: 1 } },
    { id: 'L03', type: getJointType(project, 'L03', 'pivot'), solid1: 'S0', solid2: 'S3', label: 'O (L03)', pos: { x: 0, y: 0, z: 32 }, axisVec: { x: 0, y: 0, z: 1 } },
    { id: 'L32', type: getJointType(project, 'L32', 'pivot'), solid1: 'S3', solid2: 'S2', label: 'B (L32)', pos: B0, axisVec: { x: 0, y: 0, z: 1 } },
    { id: 'L12', type: getJointType(project, 'L12', 'engrenage'), solid1: 'S1', solid2: 'S2', label: 'I₁ (L12)', pos: I1, axisVec: { x: tx, y: ty, z: 0 } },
    { id: 'L02', type: getJointType(project, 'L02', 'engrenage'), solid1: 'S0', solid2: 'S2', label: 'I₀ (L02)', pos: I0, axisVec: { x: tx, y: ty, z: 0 } },
  ];

  const vectors: RenderedVector[] = [
    { id: 'v-i1', origin: I1, dir: { x: tx * 34, y: ty * 34, z: 0 }, label: 'V(I₁) = R₁ω₁', kind: 'velocity', solidId: 'S1' },
    { id: 'v-b0', origin: B0, dir: { x: tx * 17, y: ty * 17, z: 0 }, label: 'V(B) = ½ V(I₁)', kind: 'velocity', solidId: 'S3' },
    { id: 'f-t1', origin: I1, dir: { x: tx * 22, y: ty * 22, z: 0 }, label: 'F_t1', kind: 'force', solidId: 'S2' },
  ];

  const assemblyOk = (Z1 + Z0) % numPlanets === 0;

  return {
    segments,
    polygons: [],
    gears,
    joints,
    vectors,
    frames: [
      { id: 'R0', solidId: 'S0', origin: { x: 0, y: 0, z: 0 }, angleRad: 0, label: 'R₀' },
      { id: 'R3', solidId: 'S3', origin: B0, angleRad: phi0, label: 'R₃' },
    ],
    trajectories: [
      { id: 't-car', solidId: 'S3', points: carrierTraj, color: '#10B981', closed: true, label: 'Orbite B' },
      { id: 't-hypo', solidId: 'S2', points: hypoTraj, color: '#F59E0B', closed: false, label: 'Hypocycloïde S2' },
    ],
    groundSupports: [
      { pos: { x: 0, y: -R0 - 10, z: 0 }, angleDeg: 0 },
      { pos: { x: 0, y: R0 + 10, z: 0 }, angleDeg: 180 },
    ],
    telemetry: [
      { label: 'Rapport Willis r', value: `${ratio.toFixed(3)}`, unit: `(1:${(1 / ratio).toFixed(2)})`, accent: '#00F5D4' },
      { label: 'Angle solaire θ₁', value: `${thetaSunDeg.toFixed(0)}`, unit: '°', accent: '#00F5D4' },
      { label: 'Angle sortie θ₃', value: `${(thetaSunDeg * ratio).toFixed(1)}`, unit: '°', accent: '#10B981' },
      { label: 'Spin sat. ω₂/ω₁', value: `${omega2Ratio.toFixed(2)}`, unit: '', accent: '#F59E0B' },
      { label: 'Dentures Z₁/Z₂/Z₀', value: `${Z1}/${Z2}/${Z0}`, unit: 'dents', accent: '#E2E8F0' },
      { label: 'Montage k=3', value: assemblyOk ? 'VALIDE' : 'NON ENTIER', unit: `(${((Z1 + Z0) / 3).toFixed(2)})`, accent: assemblyOk ? '#10B981' : '#F43F5E' },
    ],
    worldBounds: { cx: 0, cy: 0, cz: 0, radius: R0 + 42 },
  };
}

/* ============================================================================
 * 4. FOUR-BAR GRASHOF LINKAGE (QUADRILATÈRE ARTICULÉ 4R) — Exact loop closure
 * ========================================================================== */
function invalidKinematicSnapshot(
  project: MechaProject,
  message: string,
  solver: string,
  residualMm?: number,
): KinematicSnapshot {
  void project;
  return {
    segments: [], polygons: [], gears: [], joints: [], vectors: [], frames: [], trajectories: [], groundSupports: [],
    telemetry: [
      { label: 'Solveur', value: 'INVALIDE', unit: 'géométrie inaccessible ou modèle invalide', accent: '#F43F5E' },
      { label: 'Erreur', value: message, unit: '', accent: '#F43F5E' },
    ],
    worldBounds: { cx: 0, cy: 0, cz: 0, radius: 90 },
    validation: {
      status: 'invalid',
      solver,
      ...(residualMm !== undefined ? { residualMm } : {}),
      assumptions: [],
      errors: [message],
    },
  };
}

function solveFourBar(
  project: MechaProject,
  thetaDeg: number,
  override?: {
    groundId: string;
    crankId: string;
    couplerId: string;
    rockerId: string;
    O: Vec3;
    D: Vec3;
    a: number;
    b: number;
    c: number;
    d: number;
    jointIds: [string, string, string, string];
    jointLabels: [string, string, string, string];
  }
): KinematicSnapshot {
  const gId = override?.groundId ?? 'S0';
  const cId = override?.crankId ?? 'S1';
  const cpId = override?.couplerId ?? 'S2';
  const rId = override?.rockerId ?? 'S3';

  let a = override?.a ?? Number.NaN;
  let b = override?.b ?? Number.NaN;
  let c = override?.c ?? Number.NaN;
  let d = override?.d ?? Number.NaN;
  if (!override) {
    try {
      a = readDeclaredDimension(project, 'BLK-FB-CRANK', 'longueur_a', 'a');
      b = readDeclaredDimension(project, 'BLK-FB-COUPLER', 'longueur_b', 'b');
      c = readDeclaredDimension(project, 'BLK-FB-ROCKER', 'longueur_c', 'c');
      d = readDeclaredDimension(project, 'BLK-FB-GROUND', 'entraxe_d', 'd');
    } catch (error) {
      return invalidKinematicSnapshot(
        project,
        error instanceof Error ? error.message : 'Dimensions du quadrilatère invalides.',
        'planar-four-bar-closure',
        Number.POSITIVE_INFINITY,
      );
    }
  }
  if (![a, b, c, d].every((value) => Number.isFinite(value) && value > 0)) {
    return invalidKinematicSnapshot(
      project,
      'Les quatre longueurs du quadrilatère doivent être finies et strictement positives.',
      override ? 'inferred-four-bar-closure' : 'planar-four-bar-closure',
      Number.POSITIVE_INFINITY,
    );
  }

  const O: Vec3 = override?.O ?? { x: 0, y: 0, z: 0 };
  const D: Vec3 = override?.D ?? { x: d, y: 0, z: 0 };
  if (![O.x, O.y, O.z, D.x, D.y, D.z].every(Number.isFinite)) {
    return invalidKinematicSnapshot(
      project,
      'Les centres du quadrilatère doivent avoir des coordonnées finies.',
      override ? 'inferred-four-bar-closure' : 'planar-four-bar-closure',
      Number.POSITIVE_INFINITY,
    );
  }
  const theta = (thetaDeg * Math.PI) / 180;
  const pose = solvePlanarFourBarPose(O, D, a, b, c, theta, true);
  if (!pose.valid || !Number.isFinite(pose.residualMm) || pose.residualMm > 1e-5) {
    return invalidKinematicSnapshot(
      project,
      `Configuration 4R inaccessible à θ = ${thetaDeg.toFixed(2)}° ; aucune géométrie exacte ne peut être affirmée.`,
      override ? 'inferred-four-bar-closure' : 'planar-four-bar-closure',
      pose.residualMm,
    );
  }
  const A: Vec3 = { x: pose.A.x, y: pose.A.y, z: 6 };
  const B: Vec3 = { x: pose.B.x, y: pose.B.y, z: 6 };

  // Triangular coupler tracing point M (offset perpendicular to AB by 0.30*b)
  const ux = (B.x - A.x) / Math.max(1e-4, Math.hypot(B.x - A.x, B.y - A.y));
  const uy = (B.y - A.y) / Math.max(1e-4, Math.hypot(B.x - A.x, B.y - A.y));
  const nx = -uy;
  const ny = ux;
  const M: Vec3 = {
    x: (A.x + B.x) * 0.5 + nx * b * 0.28,
    y: (A.y + B.y) * 0.5 + ny * b * 0.28,
    z: 10,
  };

  // Numerical velocity vectors via finite difference (dθ = 1° at ω1 = 10 rad/s)
  const dTheta = 0.015;
  const omega1 = 10;
  const pNext = solvePlanarFourBarPose(O, D, a, b, c, theta + dTheta, true);
  const vAx = ((pNext.A.x - pose.A.x) / dTheta) * omega1;
  const vAy = ((pNext.A.y - pose.A.y) / dTheta) * omega1;
  const vBx = ((pNext.B.x - pose.B.x) / dTheta) * omega1;
  const vBy = ((pNext.B.y - pose.B.y) / dTheta) * omega1;
  const uxN = (pNext.B.x - pNext.A.x) / Math.max(1e-4, Math.hypot(pNext.B.x - pNext.A.x, pNext.B.y - pNext.A.y));
  const uyN = (pNext.B.y - pNext.A.y) / Math.max(1e-4, Math.hypot(pNext.B.x - pNext.A.x, pNext.B.y - pNext.A.y));
  const mxN = (pNext.A.x + pNext.B.x) * 0.5 - uyN * b * 0.28;
  const myN = (pNext.A.y + pNext.B.y) * 0.5 + uxN * b * 0.28;
  const vMx = ((mxN - M.x) / dTheta) * omega1;
  const vMy = ((myN - M.y) / dTheta) * omega1;

  // Trajectories: crank circle, rocker arc & exact coupler curve T(M)
  const trajA: Vec3[] = [];
  const trajB: Vec3[] = [];
  const trajM: Vec3[] = [];
  const gr = classifyGrashof(a, b, c, d);
  for (let i = 0; i <= 96; i++) {
    const t = (i / 96) * 2 * Math.PI;
    const sp = solvePlanarFourBarPose(O, D, a, b, c, t, true);
    if (!sp.valid) continue;
    trajA.push({ x: sp.A.x, y: sp.A.y, z: 6 });
    trajB.push({ x: sp.B.x, y: sp.B.y, z: 6 });
    const bux = (sp.B.x - sp.A.x) / Math.max(1e-4, Math.hypot(sp.B.x - sp.A.x, sp.B.y - sp.A.y));
    const buy = (sp.B.y - sp.A.y) / Math.max(1e-4, Math.hypot(sp.B.x - sp.A.x, sp.B.y - sp.A.y));
    trajM.push({
      x: (sp.A.x + sp.B.x) * 0.5 - buy * b * 0.28,
      y: (sp.A.y + sp.B.y) * 0.5 + bux * b * 0.28,
      z: 10,
    });
  }

  const [jOId, jAId, jBId, jDId] = override?.jointIds ?? ['L01', 'L12', 'L23', 'L03'];
  const [lO, lA, lB, lD] = override?.jointLabels ?? ['O (L01)', 'A (L12)', 'B (L23)', 'D (L03)'];
  const vScale = 0.068;

  const segments: RenderedSegment[] = [
    { id: 'fb-gnd', solidId: gId, p1: O, p2: D, kind: 'rail', width: 3.2, label: `d = ${d.toFixed(0)}` },
    { id: 'fb-axis', solidId: gId, p1: { x: O.x - a - 16, y: O.y, z: 0 }, p2: { x: D.x + c * 0.55, y: D.y, z: 0 }, kind: 'dashed' },
    // Crank S1 + 3D shaft
    { id: 'fb-sh1', solidId: cId, p1: { x: O.x, y: O.y, z: -18 }, p2: { x: O.x, y: O.y, z: 10 }, kind: 'bar', width: 4 },
    { id: 'fb-crank', solidId: cId, p1: { x: O.x, y: O.y, z: 6 }, p2: A, kind: 'thick', width: 6, label: `a = ${a.toFixed(0)}` },
    // Coupler S2
    { id: 'fb-coup', solidId: cpId, p1: A, p2: B, kind: 'thick', width: 5.5, label: `b = ${b.toFixed(0)}` },
    { id: 'fb-cm1', solidId: cpId, p1: A, p2: M, kind: 'bar', width: 2.2 },
    { id: 'fb-cm2', solidId: cpId, p1: B, p2: M, kind: 'bar', width: 2.2 },
    // Rocker S3 + 3D pivot pin
    { id: 'fb-sh3', solidId: rId, p1: { x: D.x, y: D.y, z: -16 }, p2: { x: D.x, y: D.y, z: 10 }, kind: 'bar', width: 4 },
    { id: 'fb-rock', solidId: rId, p1: { x: D.x, y: D.y, z: 6 }, p2: B, kind: 'thick', width: 6, label: `c = ${c.toFixed(0)}` },
  ];

  const polygons: RenderedPolygon[] = [
    {
      id: 'fb-coupler-plate',
      solidId: cpId,
      points: [A, B, M],
      fillOpacity: 0.14,
      strokeWidth: 1.4,
      dashed: false,
    },
  ];

  const joints: RenderedJoint[] = [
    { id: jOId, type: getJointType(project, jOId, 'pivot'), solid1: gId, solid2: cId, label: lO, pos: { x: O.x, y: O.y, z: 6 }, axisVec: getJointAxis(project, jOId, { x: 0, y: 0, z: 1 }), isAssumed: getJointAssumed(project, jOId) },
    { id: jAId, type: getJointType(project, jAId, 'pivot'), solid1: cId, solid2: cpId, label: lA, pos: A, axisVec: getJointAxis(project, jAId, { x: 0, y: 0, z: 1 }), isAssumed: getJointAssumed(project, jAId) },
    { id: jBId, type: getJointType(project, jBId, 'rotule'), solid1: cpId, solid2: rId, label: lB, pos: B, axisVec: getJointAxis(project, jBId, { x: 0, y: 0, z: 1 }), isAssumed: getJointAssumed(project, jBId) },
    { id: jDId, type: getJointType(project, jDId, 'pivot'), solid1: gId, solid2: rId, label: lD, pos: { x: D.x, y: D.y, z: 6 }, axisVec: getJointAxis(project, jDId, { x: 0, y: 0, z: 1 }), isAssumed: getJointAssumed(project, jDId) },
  ];

  const vectors: RenderedVector[] = [
    { id: 'v-fb-A', origin: A, dir: { x: vAx * vScale, y: vAy * vScale, z: 0 }, label: `V(A) = ${(Math.hypot(vAx, vAy) / 1000).toFixed(2)} m/s`, kind: 'velocity', solidId: cId },
    { id: 'v-fb-B', origin: B, dir: { x: vBx * vScale, y: vBy * vScale, z: 0 }, label: `V(B) = ${(Math.hypot(vBx, vBy) / 1000).toFixed(2)} m/s`, kind: 'velocity', solidId: rId },
    { id: 'v-fb-M', origin: M, dir: { x: vMx * vScale, y: vMy * vScale, z: 0 }, label: `V(M)`, kind: 'velocity', solidId: cpId },
  ];

  const maxSpan = Math.max(d + a + c * 0.5, a + b, c + b * 0.4);

  return {
    segments,
    polygons,
    gears: [],
    joints,
    vectors,
    frames: [
      { id: 'R0', solidId: gId, origin: O, angleRad: 0, label: 'R₀' },
      { id: 'R1', solidId: cId, origin: A, angleRad: theta, label: 'R₁' },
      { id: 'R2', solidId: cpId, origin: M, angleRad: pose.betaRad, label: 'R₂' },
    ],
    trajectories: [
      { id: 't-fb-A', solidId: cId, points: trajA, color: '#00F5D4', closed: gr.canFullRotate, label: 'T(A)' },
      { id: 't-fb-M', solidId: cpId, points: trajM, color: '#F59E0B', closed: gr.canFullRotate, label: 'Courbe coupleur M' },
      { id: 't-fb-B', solidId: rId, points: trajB, color: '#F43F5E', closed: false, label: 'Arc balancier B' },
    ],
    groundSupports: [
      { pos: { x: O.x, y: O.y - 16, z: 0 }, angleDeg: 0 },
      { pos: { x: D.x, y: D.y - 16, z: 0 }, angleDeg: 0 },
    ],
    telemetry: [
      { label: 'Angle θ₁', value: `${thetaDeg.toFixed(0)}`, unit: '°', accent: '#00F5D4' },
      { label: 'Coupleur β', value: `${((pose.betaRad * 180) / Math.PI).toFixed(1)}`, unit: '°', accent: '#F59E0B' },
      { label: 'Balancier ψ', value: `${((pose.gammaRad * 180) / Math.PI).toFixed(1)}`, unit: '°', accent: '#F43F5E' },
      { label: 'Transm. μ', value: `${pose.transmissionAngleDeg.toFixed(1)}`, unit: pose.transmissionAngleDeg < 35 ? '° (⚠ <35°)' : '° (OK)', accent: pose.transmissionAngleDeg < 35 ? '#F43F5E' : '#10B981' },
      { label: 'Résidu boucle', value: `${pose.residualMm < 1e-6 ? '0.00' : pose.residualMm.toFixed(3)}`, unit: 'mm', accent: '#38BDF8' },
      { label: 'Grashof', value: gr.canFullRotate ? '360° OK' : 'OSCILL.', unit: override ? '(auto-4R)' : `s+l=${gr.sumSL.toFixed(0)}`, accent: '#A78BFA' },
    ],
    worldBounds: { cx: (O.x + D.x) / 2, cy: (O.y + D.y) / 2 + 42, cz: 0, radius: maxSpan * 0.56 + 44 },
    validation: (() => {
      const geometry = override
        ? { exact: false, notes: ['Dimensions inférées des coordonnées du schéma IA ; validation dimensionnelle requise avant usage ingénierie.'] }
        : validatePlanarTemplate(project, 'four-bar', { a, b, c, d });
      return {
        // Do not promote a closed-loop template to exact FK: the exact-FK
        // contract is intentionally limited to validated serial chains.
        status: 'approximate' as const,
        solver: override ? 'inferred-four-bar-closure' : 'planar-four-bar-closure',
        residualMm: pose.residualMm,
        assumptions: override
          ? geometry.notes
          : [
              'Modèle plan 4R ; longueurs issues du gabarit paramétrique et fermeture par intersection de cercles.',
              ...(geometry.exact
                ? ['Pivots, centres et segments validés dans le plan XY ; statut exact réservé aux chaînes sérielles.']
                : geometry.notes),
            ],
        errors: [],
      };
    })(),
  };
}

/* ============================================================================
 * 5. GENERIC AI-GENERATED MECHANISM SOLVER
 *    Auto-upgrades planar 4-bar & slider-crank mechanisms to EXACT loop closure!
 *    Falls back to BFS 3D propagation for arbitrary multi-body mechanisms.
 * ========================================================================== */
function rotateAroundAxis(p: Vec3, origin: Vec3, axis: Vec3, angleRad: number): Vec3 {
  const vx = p.x - origin.x;
  const vy = p.y - origin.y;
  const vz = p.z - origin.z;
  const len = Math.hypot(axis.x, axis.y, axis.z) || 1;
  const ux = axis.x / len;
  const uy = axis.y / len;
  const uz = axis.z / len;
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const dot = ux * vx + uy * vy + uz * vz;
  return {
    x: origin.x + vx * c + (uy * vz - uz * vy) * s + ux * dot * (1 - c),
    y: origin.y + vy * c + (uz * vx - ux * vz) * s + uy * dot * (1 - c),
    z: origin.z + vz * c + (ux * vy - uy * vx) * s + uz * dot * (1 - c),
  };
}

function serialChainErrorSnapshot(project: MechaProject, error: unknown): KinematicSnapshot {
  const message = error instanceof Error ? error.message : 'Modèle sériel non supporté.';
  return {
    segments: [],
    polygons: [],
    gears: [],
    joints: [],
    vectors: [],
    frames: [],
    trajectories: [],
    groundSupports: [],
    telemetry: [
      { label: 'Solveur', value: 'NON SUPPORTÉ', unit: 'topologie ou dimensions invalides', accent: '#F43F5E' },
      { label: 'Erreur', value: message, unit: '', accent: '#F43F5E' },
    ],
    worldBounds: { cx: 0, cy: 0, cz: 0, radius: 90 },
    validation: {
      status: 'unsupported',
      solver: 'planar-serial-fk',
      residualMm: Number.POSITIVE_INFINITY,
      assumptions: [],
      errors: [message],
    },
  };
}

/** Exact planar forward kinematics for the explicitly supported open 2R/3R chains. */
function solveSerialChain(
  project: MechaProject,
  inputVal: number,
  inputValues: Record<string, number>,
): KinematicSnapshot {
  let model: SerialChainModel;
  let pose: SerialChainPose;
  let assumptions: string[];
  try {
    const resolved = resolveSerialChainAngles(project, inputVal, inputValues);
    model = resolved.model;
    assumptions = resolved.assumptions;
    pose = solvePlanarSerialChain(model, resolved.anglesDeg);
    if (pose.residualMm > 1e-5) throw new Error(`Résidu géométrique trop élevé : ${pose.residualMm} mm.`);
  } catch (error) {
    return serialChainErrorSnapshot(project, error);
  }

  const segments: RenderedSegment[] = [];
  try {
    const rawSegments = project.kinematics.segments;
    if (rawSegments.length > 0) {
      rawSegments.forEach((segment, index) => {
        const p1 = transformSerialChainPoint(model, pose, segment.solidId, segment.from);
        const p2 = transformSerialChainPoint(model, pose, segment.solidId, segment.to);
        segments.push({
          id: `serial-seg-${index}`,
          solidId: segment.solidId,
          p1,
          p2,
          kind: segment.solidId === model.groundId ? 'rail' : 'thick',
          width: segment.solidId === model.groundId ? 3 : 5,
          label: segment.label,
        });
      });
    } else {
      // Reconstruct only from declared rest vectors; never invent a terminal
      // stub when the terminal segment/dimension is absent.
      model.movingSolidIds.forEach((solidId, index) => {
        const restStart = model.joints[index].position;
        const restVector = model.restVectors[index];
        const restEnd = { x: restStart.x + restVector.x, y: restStart.y + restVector.y, z: restStart.z + restVector.z };
        segments.push({
          id: `serial-link-${index + 1}`,
          solidId,
          p1: transformSerialChainPoint(model, pose, solidId, restStart),
          p2: transformSerialChainPoint(model, pose, solidId, restEnd),
          kind: 'thick',
          width: 5,
          label: `L${index + 1}=${model.restLengths[index].toFixed(1)}`,
        });
      });
    }
  } catch (error) {
    return serialChainErrorSnapshot(project, error);
  }

  const joints: RenderedJoint[] = model.joints.map((joint, index) => ({
    id: joint.id,
    type: joint.type,
    solid1: joint.solid1,
    solid2: joint.solid2,
    label: `${joint.centerLabel} (${joint.id})`,
    pos: { ...pose.jointPositions[index] },
    axisVec: axisNameToVec3(joint.axis),
    isAssumed: joint.isAssumed,
  }));

  const allPoints: Vec3[] = [
    ...joints.map((joint) => joint.pos),
    ...segments.flatMap((segment) => [segment.p1, segment.p2]),
    pose.endEffector,
  ];
  const minX = Math.min(...allPoints.map((point) => point.x));
  const maxX = Math.max(...allPoints.map((point) => point.x));
  const minY = Math.min(...allPoints.map((point) => point.y));
  const maxY = Math.max(...allPoints.map((point) => point.y));
  const minZ = Math.min(...allPoints.map((point) => point.z));
  const maxZ = Math.max(...allPoints.map((point) => point.z));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const cz = (minZ + maxZ) / 2;
  const radius = Math.max(90, Math.hypot(maxX - minX, maxY - minY) * 0.65 + 45);

  const primary = project.kinematics.inputParam;
  const qSpan = Math.max(1e-6, primary.max - primary.min);
  const trajectoryPoints: Vec3[] = [];
  try {
    for (let index = 0; index <= 36; index += 1) {
      const value = primary.min + (index / 36) * qSpan;
      const sampled = resolveSerialChainAngles(project, value, inputValues);
      trajectoryPoints.push(solvePlanarSerialChain(sampled.model, sampled.anglesDeg).endEffector);
    }
  } catch {
    // The current pose is already validated; a trajectory is optional and must
    // never invalidate an otherwise exact static pose.
  }
  const trajectories: RenderedTrajectory[] = trajectoryPoints.length > 2 ? [{
    id: 'serial-end-effector',
    solidId: model.movingSolidIds[model.movingSolidIds.length - 1],
    points: trajectoryPoints,
    color: '#00F5D4',
    closed: false,
    label: 'Trajectoire de l’effecteur (FK exacte)',
  }] : [];

  let vectors: RenderedVector[] = [];
  try {
    const delta = 0.05;
    const beforeResolved = resolveSerialChainAngles(project, inputVal - delta, inputValues);
    const before = solvePlanarSerialChain(beforeResolved.model, beforeResolved.anglesDeg).endEffector;
    const afterResolved = resolveSerialChainAngles(project, inputVal + delta, inputValues);
    const after = solvePlanarSerialChain(afterResolved.model, afterResolved.anglesDeg).endEffector;
    const dx = after.x - before.x;
    const dy = after.y - before.y;
    const length = Math.hypot(dx, dy) || 1;
    vectors = [{
      id: 'serial-end-velocity',
      origin: pose.endEffector,
      dir: { x: (dx / length) * 26, y: (dy / length) * 26, z: 0 },
      label: 'V(effecteur)',
      kind: 'velocity',
      solidId: model.movingSolidIds[model.movingSolidIds.length - 1],
    }];
  } catch {
    vectors = [];
  }

  const telemetry: KinematicTelemetryItem[] = [
    { label: primary.label, value: inputVal.toFixed(1), unit: primary.unit, accent: '#00F5D4' },
    { label: 'Solveur', value: 'FK EXACTE', unit: 'planar serial', accent: '#10B981' },
    { label: 'Résidu géométrique', value: pose.residualMm.toFixed(6), unit: 'mm · chaîne ouverte', accent: '#38BDF8' },
    ...model.inputDefs.slice(1).map((def, index) => ({
      label: def.label,
      value: pose.anglesDeg[index + 1].toFixed(1),
      unit: def.unit,
      accent: '#F59E0B',
    })),
  ];

  return {
    segments,
    polygons: [],
    gears: [],
    joints,
    vectors,
    frames: [{ id: 'R0', solidId: model.groundId, origin: { ...model.joints[0].position }, angleRad: 0, label: 'R₀' }],
    trajectories,
    groundSupports: joints
      .filter((joint) => joint.solid1 === model.groundId || joint.solid2 === model.groundId)
      .map((joint) => ({ pos: { x: joint.pos.x, y: joint.pos.y - 16, z: joint.pos.z }, angleDeg: 0 })),
    telemetry,
    worldBounds: { cx, cy, cz, radius },
    endEffector: pose.endEffector,
    validation: {
      status: 'exact',
      solver: 'planar-serial-fk',
      residualMm: pose.residualMm,
      assumptions: [
        'Modèle plan XY avec axes de rotation parallèles à Z.',
        'Angles relatifs à la pose de repos ; longueurs issues des segments et dimensions déclarées.',
        'Chaîne ouverte : pas d’équation de fermeture de boucle ; résidu de longueurs et coïncidence des pivots.',
        ...assumptions,
      ],
      errors: [],
    },
  };
}

function solveGenericMechanism(project: MechaProject, inputVal: number): KinematicSnapshot {
  // Auto-detect planar Four-Bar (4R) loop -> exact Freudenstein/circle-circle loop closure!
  if (project.solids.length === 4 && project.joints.length === 4) {
    const fb = detectGenericFourBarGeometry(project);
    if (fb) {
      return solveFourBar(project, inputVal, {
        groundId: fb.groundId,
        crankId: fb.crankId,
        couplerId: fb.couplerId,
        rockerId: fb.rockerId,
        O: fb.jO.position,
        D: fb.jD.position,
        a: fb.a,
        b: fb.b,
        c: fb.c,
        d: fb.d,
        jointIds: [fb.jO.id, fb.jA.id, fb.jB.id, fb.jD.id],
        jointLabels: [
          `${fb.jO.centerLabel} (${fb.jO.id})`,
          `${fb.jA.centerLabel} (${fb.jA.id})`,
          `${fb.jB.centerLabel} (${fb.jB.id})`,
          `${fb.jD.centerLabel} (${fb.jD.id})`,
        ],
      });
    }
    // Auto-detect planar Slider-Crank (3R+1P) loop -> exact closed-form kinematics!
    const sc = detectGenericSliderCrankGeometry(project);
    if (sc) {
      const theta = (inputVal * Math.PI) / 180;
      const ox = sc.jO.position.x;
      const oy = sc.jO.position.y;
      if (![sc.R, sc.L, ox, oy, inputVal].every(Number.isFinite) || sc.R <= 0 || sc.L <= 0) {
        return invalidKinematicSnapshot(
          project,
          'Les dimensions inférées du slider-crank sont invalides.',
          'inferred-slider-crank-closure',
          Number.POSITIVE_INFINITY,
        );
      }
      const lam = sc.R / sc.L;
      const ax = ox + sc.R * Math.cos(theta);
      const ay = oy + sc.R * Math.sin(theta);
      const sinB = -lam * Math.sin(theta);
      if (Math.abs(sinB) > 1 + 1e-9) {
        return invalidKinematicSnapshot(
          project,
          'Le slider-crank inféré n’a pas d’intersection réelle à cette position.',
          'inferred-slider-crank-closure',
          Number.POSITIVE_INFINITY,
        );
      }
      const cosB = Math.sqrt(Math.max(0, 1 - Math.min(1, sinB * sinB)));
      const bx = ax + sc.L * cosB;
      const by = oy;
      const closureResidualMm = Math.max(
        Math.abs(Math.hypot(bx - ax, by - ay) - sc.L),
        Math.abs(by - oy),
      );
      if (!Number.isFinite(closureResidualMm) || closureResidualMm > 1e-5) {
        return invalidKinematicSnapshot(
          project,
          'La fermeture du slider-crank inféré est non convergente.',
          'inferred-slider-crank-closure',
          closureResidualMm,
        );
      }
      const trajA: Vec3[] = Array.from({ length: 64 }, (_, i) => {
        const t = (i / 64) * Math.PI * 2;
        return { x: ox + sc.R * Math.cos(t), y: oy + sc.R * Math.sin(t), z: 0 };
      });
      return {
        segments: [
          { id: 'asc-rail1', solidId: sc.groundId, p1: { x: ox + sc.L - sc.R - 24, y: oy + 18, z: 0 }, p2: { x: ox + sc.L + sc.R + 24, y: oy + 18, z: 0 }, kind: 'rail' },
          { id: 'asc-rail2', solidId: sc.groundId, p1: { x: ox + sc.L - sc.R - 24, y: oy - 18, z: 0 }, p2: { x: ox + sc.L + sc.R + 24, y: oy - 18, z: 0 }, kind: 'rail' },
          { id: 'asc-crank', solidId: sc.crankId, p1: { x: ox, y: oy, z: 0 }, p2: { x: ax, y: ay, z: 0 }, kind: 'thick', width: 5.5, label: `R=${sc.R.toFixed(0)}` },
          { id: 'asc-rod', solidId: sc.rodId, p1: { x: ax, y: ay, z: 0 }, p2: { x: bx, y: by, z: 0 }, kind: 'thick', width: 5, label: `L=${sc.L.toFixed(0)}` },
        ],
        polygons: [
          {
            id: 'asc-slider',
            solidId: sc.sliderId,
            points: [
              { x: bx - 18, y: by - 13, z: 0 },
              { x: bx + 18, y: by - 13, z: 0 },
              { x: bx + 18, y: by + 13, z: 0 },
              { x: bx - 18, y: by + 13, z: 0 },
            ],
            fillOpacity: 0.22,
            strokeWidth: 2,
          },
        ],
        gears: [],
        joints: [
          { id: sc.jO.id, type: sc.jO.type, solid1: sc.groundId, solid2: sc.crankId, label: `${sc.jO.centerLabel} (${sc.jO.id})`, pos: { x: ox, y: oy, z: 0 }, axisVec: axisNameToVec3(sc.jO.axis), isAssumed: sc.jO.isAssumed },
          { id: sc.jA.id, type: sc.jA.type, solid1: sc.crankId, solid2: sc.rodId, label: `${sc.jA.centerLabel} (${sc.jA.id})`, pos: { x: ax, y: ay, z: 0 }, axisVec: axisNameToVec3(sc.jA.axis), isAssumed: sc.jA.isAssumed },
          { id: sc.jB.id, type: sc.jB.type, solid1: sc.rodId, solid2: sc.sliderId, label: `${sc.jB.centerLabel} (${sc.jB.id})`, pos: { x: bx, y: by, z: 0 }, axisVec: axisNameToVec3(sc.jB.axis), isAssumed: sc.jB.isAssumed },
          { id: sc.jSlide.id, type: sc.jSlide.type, solid1: sc.sliderId, solid2: sc.groundId, label: sc.jSlide.id, pos: { x: bx, y: by - 18, z: 0 }, axisVec: axisNameToVec3(sc.jSlide.axis), isAssumed: sc.jSlide.isAssumed },
        ],
        vectors: [],
        frames: [{ id: 'R0', solidId: sc.groundId, origin: { x: ox, y: oy, z: 0 }, angleRad: 0, label: 'R₀' }],
        trajectories: [{ id: 't-asc', solidId: sc.crankId, points: trajA, color: '#00F5D4', closed: true }],
        groundSupports: [{ pos: { x: ox, y: oy - 16, z: 0 }, angleDeg: 0 }],
        telemetry: [
          { label: 'Angle θ', value: inputVal.toFixed(0), unit: '°', accent: '#00F5D4' },
          { label: 'Position x_B', value: (bx - ox).toFixed(1), unit: 'mm', accent: '#F43F5E' },
          { label: 'Solveur', value: 'FK INFÉRÉE', unit: 'fermeture 3R+1P · validation requise', accent: '#F59E0B' },
          { label: 'Résidu', value: closureResidualMm.toFixed(6), unit: 'mm', accent: '#38BDF8' },
        ],
        worldBounds: { cx: ox + sc.L * 0.55, cy: oy, cz: 0, radius: (sc.L + sc.R) * 0.6 + 40 },
        validation: {
          status: closureResidualMm > 1e-5 ? 'invalid' : 'approximate',
          solver: 'inferred-slider-crank-closure',
          residualMm: closureResidualMm,
          assumptions: ['Dimensions inférées des coordonnées du schéma IA ; validation dimensionnelle requise avant usage ingénierie.'],
          errors: closureResidualMm > 1e-5 ? [`Résidu de fermeture : ${closureResidualMm} mm.`] : [],
        },
      };
    }
  }

  const qMin = project.kinematics.inputParam.min;
  const qMax = project.kinematics.inputParam.max;
  const qSpan = Math.max(1e-4, qMax - qMin);
  const qNorm = (inputVal - qMin) / qSpan; // 0..1
  const qAngle = (qNorm - 0.5) * 1.4; // -0.7..+0.7 rad unless 360 deg
  const isFullRev = qSpan >= 300 && project.kinematics.inputParam.unit.includes('°');
  const drivenRad = isFullRev ? (inputVal * Math.PI) / 180 : qAngle;

  const groundId = project.solids.find((s) => s.isGround)?.id ?? project.solids[0]?.id ?? 'S0';
  const drivenJointId = project.kinematics.inputParam.drivenJointId ?? project.joints[0]?.id;

  // Compute transform per solid via BFS from ground
  type Transform = (p: Vec3) => Vec3;
  const transforms = new Map<string, Transform>();
  transforms.set(groundId, (p) => ({ ...p }));

  const depthMap = new Map<string, number>();
  depthMap.set(groundId, 0);

  const queue = [groundId];
  const visitedJoints = new Set<string>();

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const curTf = transforms.get(cur)!;
    const curDepth = depthMap.get(cur) ?? 0;

    for (const j of project.joints) {
      if (visitedJoints.has(j.id)) continue;
      const other = j.solid1 === cur ? j.solid2 : j.solid2 === cur ? j.solid1 : null;
      if (!other || transforms.has(other)) continue;

      visitedJoints.add(j.id);
      const isDriven = j.id === drivenJointId;
      const ax = axisNameToVec3(j.axis);
      const jPosWorld = curTf(j.position);
      const damping = isDriven ? 1 : Math.pow(-0.55, curDepth);

      let nextTf: Transform;
      if (j.type === 'glissiere') {
        const disp = (qNorm - 0.5) * 44 * (isDriven ? 1 : 0.45);
        nextTf = (p) => {
          const base = curTf(p);
          return { x: base.x + ax.x * disp, y: base.y + ax.y * disp, z: base.z + ax.z * disp };
        };
      } else if (j.type === 'helicoidale') {
        const pitch = j.pitchMm ?? 5;
        const rot = drivenRad * (isDriven ? 1 : 0.8);
        const disp = (rot / (2 * Math.PI)) * pitch * 4;
        nextTf = (p) => {
          const base = curTf(p);
          const r = rotateAroundAxis(base, jPosWorld, ax, rot);
          return { x: r.x + ax.x * disp, y: r.y + ax.y * disp, z: r.z + ax.z * disp };
        };
      } else if (j.type === 'pivot_glissant') {
        const disp = Math.sin(drivenRad) * 18 * damping;
        const rot = drivenRad * 0.45 * damping;
        nextTf = (p) => {
          const base = curTf(p);
          const r = rotateAroundAxis(base, jPosWorld, ax, rot);
          return { x: r.x + ax.x * disp, y: r.y + ax.y * disp, z: r.z + ax.z * disp };
        };
      } else if (j.type === 'encastrement') {
        nextTf = curTf;
      } else {
        // Revolute / spherical / gear / planar motion
        const rot = (isDriven ? drivenRad : Math.sin(drivenRad) * 0.42 * damping);
        nextTf = (p) => rotateAroundAxis(curTf(p), jPosWorld, ax, rot);
      }

      transforms.set(other, nextTf);
      depthMap.set(other, curDepth + 1);
      queue.push(other);
    }
  }

  // Fallback for disconnected solids
  for (const s of project.solids) {
    if (!transforms.has(s.id)) {
      transforms.set(s.id, (p) => ({ ...p }));
    }
  }

  const segments: RenderedSegment[] = [];
  const gears: RenderedCircleGear[] = [];
  const polygons: RenderedPolygon[] = [];
  const rawSegs = project.kinematics.segments || [];

  const gammaLoops = Math.max(0, project.joints.length - project.solids.length + 1);
  const hasGearsOrHelix = project.joints.some((j) => j.type === 'engrenage' || j.type === 'helicoidale');
  const usePbd = (gammaLoops >= 1 && project.joints.length >= 3) || hasGearsOrHelix;
  const pbd = usePbd ? solveCustomJointPositions(project, inputVal) : null;

  if (rawSegs.length > 0) {
    rawSegs.forEach((seg, idx) => {
      const tf = transforms.get(seg.solidId) ?? ((p: Vec3) => p);
      if (seg.kind === 'wheel') {
        const radius = seg.radius ?? Math.max(16, Math.hypot(seg.to.x - seg.from.x, seg.to.y - seg.from.y));
        const teeth = Math.max(10, Math.min(48, Math.round(radius * 0.48)));
        const angleRad = pbd?.gearAngles.get(seg.solidId) ?? (seg.solidId === groundId ? 0 : drivenRad);
        gears.push({
          id: `gwheel-${idx}`,
          solidId: seg.solidId,
          center: seg.from,
          radius,
          teeth,
          angleRad,
          label: seg.label,
        });
        return;
      }
      if (seg.kind === 'piston') {
        const p1 = tf(seg.from);
        const p2 = tf(seg.to);
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2;
        const hw = Math.max(18, Math.hypot(p2.x - p1.x, p2.y - p1.y) / 2);
        const hh = 13;
        polygons.push({
          id: `gpiston-${idx}`,
          solidId: seg.solidId,
          points: [
            { x: mx - hw, y: my - hh, z: p1.z },
            { x: mx + hw, y: my - hh, z: p1.z },
            { x: mx + hw, y: my + hh, z: p1.z },
            { x: mx - hw, y: my + hh, z: p1.z },
          ],
          fillOpacity: 0.24,
          strokeWidth: 2,
        });
        return;
      }
      // If PBD solved updated joint positions matching segment endpoints, track them cleanly!
      let p1 = tf(seg.from);
      let p2 = tf(seg.to);
      if (pbd && seg.kind !== 'screw' && seg.solidId !== groundId) {
        const jMatch1 = project.joints.find(
          (j) => (j.solid1 === seg.solidId || j.solid2 === seg.solidId) &&
            Math.hypot(j.position.x - seg.from.x, j.position.y - seg.from.y) < 3
        );
        const jMatch2 = project.joints.find(
          (j) => (j.solid1 === seg.solidId || j.solid2 === seg.solidId) &&
            Math.hypot(j.position.x - seg.to.x, j.position.y - seg.to.y) < 3
        );
        if (jMatch1 && pbd.jointPos.has(jMatch1.id)) p1 = pbd.jointPos.get(jMatch1.id)!;
        if (jMatch2 && pbd.jointPos.has(jMatch2.id)) p2 = pbd.jointPos.get(jMatch2.id)!;
      }
      segments.push({
        id: `gseg-${idx}`,
        solidId: seg.solidId,
        p1,
        p2,
        kind:
          seg.kind === 'screw'
            ? 'screw'
            : seg.kind === 'ground' || seg.solidId === groundId
              ? 'rail'
              : 'thick',
        width: seg.solidId === groundId ? 3 : 5,
        label: seg.label,
      });
    });
  } else {
    // Auto-connect joints belonging to the same solid
    for (const s of project.solids) {
      const sJoints = project.joints.filter((j) => j.solid1 === s.id || j.solid2 === s.id);
      const tf = transforms.get(s.id)!;
      for (let i = 0; i < sJoints.length - 1; i++) {
        const jA = sJoints[i];
        const jB = sJoints[i + 1];
        segments.push({
          id: `auto-${s.id}-${i}`,
          solidId: s.id,
          p1: pbd?.jointPos.get(jA.id) ?? tf(jA.position),
          p2: pbd?.jointPos.get(jB.id) ?? tf(jB.position),
          kind: s.isGround ? 'rail' : 'thick',
          width: s.isGround ? 2.8 : 4.8,
          label: i === 0 ? s.shortName : undefined,
        });
      }
      if (sJoints.length === 1 && !s.isGround) {
        const j0 = sJoints[0];
        const baseP = pbd?.jointPos.get(j0.id) ?? tf(j0.position);
        segments.push({
          id: `stub-${s.id}`,
          solidId: s.id,
          p1: baseP,
          p2: { x: baseP.x + 42, y: baseP.y + 12, z: baseP.z },
          kind: 'thick',
          width: 4.5,
          label: s.shortName,
        });
      }
    }
  }

  const joints: RenderedJoint[] = project.joints.map((j) => {
    const tf = transforms.get(j.solid1) ?? ((p: Vec3) => p);
    return {
      id: j.id,
      type: j.type,
      solid1: j.solid1,
      solid2: j.solid2,
      label: `${j.centerLabel} (${j.id})`,
      pos: pbd?.jointPos.get(j.id) ?? tf(j.position),
      axisVec: axisNameToVec3(j.axis),
      isAssumed: j.isAssumed,
    };
  });

  // Compute bounding box
  const allPts: Vec3[] = [
    ...joints.map((j) => j.pos),
    ...segments.flatMap((s) => [s.p1, s.p2]),
  ];
  if (allPts.length === 0) allPts.push({ x: 0, y: 0, z: 0 });

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of allPts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const cz = (minZ + maxZ) / 2;
  const radius = Math.max(90, Math.hypot(maxX - minX, maxY - minY) * 0.65 + 45);

  // Sample trajectory of first non-ground mobile joint
  const trajectories: RenderedTrajectory[] = [];
  const sampleJoint = project.joints.find((j) => j.solid1 !== groundId && j.solid2 !== groundId) ?? project.joints[1];
  if (sampleJoint) {
    const pts: Vec3[] = [];
    for (let i = 0; i <= 30; i++) {
      const t = qMin + (i / 30) * qSpan;
      const r = isFullRev ? (t * Math.PI) / 180 : ((t - qMin) / qSpan - 0.5) * 1.4;
      const rootJ = project.joints.find((j) => j.id === drivenJointId) ?? project.joints[0];
      if (rootJ && rootJ.type !== 'glissiere') {
        pts.push(rotateAroundAxis(sampleJoint.position, rootJ.position, axisNameToVec3(rootJ.axis), r));
      }
    }
    if (pts.length > 2) {
      trajectories.push({
        id: 't-gen',
        solidId: sampleJoint.solid2,
        points: pts,
        color: '#00F5D4',
        closed: isFullRev,
        label: `Trajectoire ${sampleJoint.centerLabel}`,
      });
    }
  }

  // Ground support hatches under joints linked to ground
  const groundSupports = joints
    .filter((j) => j.solid1 === groundId || j.solid2 === groundId)
    .map((j) => ({ pos: { x: j.pos.x, y: j.pos.y - 16, z: j.pos.z }, angleDeg: 0 }));

  // Velocity arrow on last joint
  const vectors: RenderedVector[] = [];
  if (joints.length > 1) {
    const jEnd = joints[joints.length - 1];
    vectors.push({
      id: 'v-gen',
      origin: jEnd.pos,
      dir: { x: -Math.sin(drivenRad) * 26, y: Math.cos(drivenRad) * 26, z: 0 },
      label: `V(${jEnd.label.split(' ')[0]})`,
      kind: 'velocity',
      solidId: jEnd.solid2,
    });
  }

  return {
    segments,
    polygons,
    gears,
    joints,
    vectors,
    frames: [
      { id: 'R0', solidId: groundId, origin: joints[0]?.pos ?? { x: 0, y: 0, z: 0 }, angleRad: 0, label: 'R₀' },
    ],
    trajectories,
    groundSupports,
    telemetry: [
      { label: project.kinematics.inputParam.label, value: inputVal.toFixed(1), unit: project.kinematics.inputParam.unit, accent: '#00F5D4' },
      { label: 'Solides actifs', value: `${project.solids.length}`, unit: 'classes', accent: '#10B981' },
      { label: 'Liaisons ISO', value: `${project.joints.length}`, unit: 'liaisons', accent: '#F59E0B' },
      {
        label: pbd ? 'Solveur PBD' : 'Solveur',
        value: pbd ? `err ${pbd.residualMm} mm` : 'BFS 3D',
        unit: pbd ? `${gammaLoops} boucle(s)` : 'temps réel',
        accent: '#A78BFA',
      },
    ],
    worldBounds: { cx, cy, cz, radius },
    validation: {
      status: pbd && (!Number.isFinite(pbd.residualMm) || pbd.residualMm >= 0.05) ? 'invalid' : 'approximate',
      solver: pbd ? 'PBD approximation' : 'BFS approximation',
      ...(pbd ? { residualMm: pbd.residualMm } : {}),
      assumptions: [
        'Animation générique indicative : les transformations ne constituent pas une preuve de fermeture géométrique.',
        'Les coordonnées et dimensions issues d’une génération IA ou d’une image doivent être validées avant usage ingénierie.',
      ],
      errors: pbd && (!Number.isFinite(pbd.residualMm) || pbd.residualMm >= 0.05)
        ? [`Résidu PBD non convergent : ${pbd.residualMm} mm.`]
        : [],
    },
  };
}
