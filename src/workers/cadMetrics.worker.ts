import * as Comlink from 'comlink';

export interface WorkerCadPartInput {
  id: string;
  name: string;
  kind: string;
  visible: boolean;
  suppressed: boolean;
  densityKgM3: number;
  position: [number, number, number];
  dimensions: {
    width: number;
    height: number;
    depth: number;
    radius: number;
    innerRadius: number;
    teeth: number;
    moduleMm: number;
  };
  patternMode: 'none' | 'circular' | 'linear';
  patternCount: number;
  patternRadius: number;
  patternStep: number;
}

export interface WorkerCadMateInput {
  id: string;
  partA: string;
  partB: string;
  type: string;
  dof: number;
}

export interface WorkerInterferencePair {
  partAId: string;
  partAName: string;
  partBId: string;
  partBName: string;
  overlapVolumeCm3: number;
  penetrationMm: number;
  severity: 'contact' | 'collision';
}

export interface WorkerCadPartMetric {
  id: string;
  volumeCm3: number;
  massKg: number;
  bboxMin: [number, number, number];
  bboxMax: [number, number, number];
  instances: number;
}

export interface WorkerCadMetricsOutput {
  totalVolumeCm3: number;
  totalMassKg: number;
  centerOfGravityMm: [number, number, number];
  inertiaKgMm2: [number, number, number];
  activePartsCount: number;
  totalInstances: number;
  interferences: WorkerInterferencePair[];
  grubler: {
    solids: number;
    mates: number;
    gamma: number;
    sumDof: number;
    estimatedMobility: number;
    hyperstatism3D: number;
  };
  partMetrics: WorkerCadPartMetric[];
  computedInMs: number;
  viaWorker: boolean;
}

function computeSinglePartVolumeMm3(p: WorkerCadPartInput): number {
  const { width, height, depth, radius, innerRadius, teeth, moduleMm } = p.dimensions;
  const r = Math.max(1, radius);
  const ri = Math.max(0, Math.min(r - 0.5, innerRadius));
  const h = Math.max(1, height);
  switch (p.kind) {
    case 'cylinder_shaft':
      return Math.PI * r * r * h;
    case 'tube_bore':
    case 'flange_ring':
      return Math.PI * (r * r - ri * ri) * h;
    case 'spur_gear': {
      const pitchR = Math.max(6, (teeth * moduleMm) / 2);
      const boreR = Math.min(pitchR * 0.65, ri);
      return Math.PI * (pitchR * pitchR * 1.03 - boreR * boreR) * h;
    }
    case 'revolve_pulley':
      return Math.PI * (r * r * 0.86 - ri * ri) * h;
    case 'torus_seal': {
      const tubeR = Math.max(1.5, Math.min(r * 0.45, depth * 0.3));
      return 2 * Math.PI * Math.PI * r * tubeR * tubeR;
    }
    case 'cone_taper':
      return (Math.PI * h * (r * r + r * ri + ri * ri)) / 3;
    case 'bracket_l':
      return Math.max(1, width * height * depth * 0.48);
    case 'chamfer_block':
      return Math.max(1, width * height * depth * 0.92);
    default:
      return Math.max(1, width * height * depth);
  }
}

function computeHalfExtents(p: WorkerCadPartInput): [number, number, number] {
  const { width, height, depth, radius, teeth, moduleMm } = p.dimensions;
  switch (p.kind) {
    case 'cylinder_shaft':
    case 'tube_bore':
    case 'flange_ring':
    case 'revolve_pulley':
    case 'cone_taper':
      return [radius, height / 2, radius];
    case 'spur_gear': {
      const outerR = Math.max(8, (teeth * moduleMm) / 2 + moduleMm);
      return [outerR, height / 2, outerR];
    }
    case 'torus_seal': {
      const tubeR = Math.max(1.5, Math.min(radius * 0.45, depth * 0.3));
      return [radius + tubeR, tubeR, radius + tubeR];
    }
    default:
      return [width / 2, height / 2, depth / 2];
  }
}

export function computeCadAssemblyMetricsPure(
  parts: WorkerCadPartInput[],
  mates: WorkerCadMateInput[],
  viaWorker = false
): WorkerCadMetricsOutput {
  const t0 = performance.now();
  const active = parts.filter((p) => !p.suppressed && p.visible);

  let totalVolMm3 = 0;
  let totalMassKg = 0;
  let cogX = 0;
  let cogY = 0;
  let cogZ = 0;
  let totalInstances = 0;

  const partMetrics: WorkerCadPartMetric[] = [];
  const boxes: Array<{
    id: string;
    name: string;
    min: [number, number, number];
    max: [number, number, number];
  }> = [];

  for (const p of active) {
    const count =
      p.patternMode === 'none' ? 1 : Math.max(1, Math.min(16, Math.round(p.patternCount)));
    totalInstances += count;
    const unitVolMm3 = computeSinglePartVolumeMm3(p);
    const totalPartVolMm3 = unitVolMm3 * count;
    const volCm3 = totalPartVolMm3 / 1000;
    const massKg = (totalPartVolMm3 * 1e-9) * p.densityKgM3;

    const [hx, hy, hz] = computeHalfExtents(p);
    const [px, py, pz] = p.position;
    const min: [number, number, number] = [px - hx, py - hy, pz - hz];
    const max: [number, number, number] = [px + hx, py + hy, pz + hz];

    totalVolMm3 += totalPartVolMm3;
    totalMassKg += massKg;
    cogX += px * massKg;
    cogY += py * massKg;
    cogZ += pz * massKg;

    partMetrics.push({
      id: p.id,
      volumeCm3: Number(volCm3.toFixed(2)),
      massKg: Number(massKg.toFixed(4)),
      bboxMin: min,
      bboxMax: max,
      instances: count,
    });
    boxes.push({ id: p.id, name: p.name, min, max });
  }

  const gx = totalMassKg > 0 ? cogX / totalMassKg : 0;
  const gy = totalMassKg > 0 ? cogY / totalMassKg : 0;
  const gz = totalMassKg > 0 ? cogZ / totalMassKg : 0;

  // Principal diagonal inertia via parallel-axis theorem (Steiner)
  let ixx = 0;
  let iyy = 0;
  let izz = 0;
  for (let i = 0; i < active.length; i += 1) {
    const p = active[i];
    const pm = partMetrics[i];
    const m = pm.massKg;
    const [hx, hy, hz] = computeHalfExtents(p);
    const w = hx * 2;
    const h = hy * 2;
    const d = hz * 2;
    const dx = p.position[0] - gx;
    const dy = p.position[1] - gy;
    const dz = p.position[2] - gz;
    ixx += (m / 12) * (h * h + d * d) + m * (dy * dy + dz * dz);
    iyy += (m / 12) * (w * w + d * d) + m * (dx * dx + dz * dz);
    izz += (m / 12) * (w * w + h * h) + m * (dx * dx + dy * dy);
  }

  // Pairwise AABB interference detection
  const interferences: WorkerInterferencePair[] = [];
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i];
      const b = boxes[j];
      const ox = Math.min(a.max[0], b.max[0]) - Math.max(a.min[0], b.min[0]);
      const oy = Math.min(a.max[1], b.max[1]) - Math.max(a.min[1], b.min[1]);
      const oz = Math.min(a.max[2], b.max[2]) - Math.max(a.min[2], b.min[2]);
      if (ox > 0.25 && oy > 0.25 && oz > 0.25) {
        const overlapMm3 = ox * oy * oz;
        const pen = Math.min(ox, oy, oz);
        interferences.push({
          partAId: a.id,
          partAName: a.name,
          partBId: b.id,
          partBName: b.name,
          overlapVolumeCm3: Number((overlapMm3 / 1000).toFixed(3)),
          penetrationMm: Number(pen.toFixed(2)),
          severity: pen >= 2.0 ? 'collision' : 'contact',
        });
      }
    }
  }

  const solids = Math.max(1, active.length);
  const matesCount = mates.length;
  const gamma = Math.max(0, matesCount - solids + 1);
  const sumDof = mates.reduce((acc, m) => acc + Math.max(0, Math.min(6, m.dof)), 0);
  const rawMobility = 6 * (solids - 1) - (6 * matesCount - sumDof);
  const estimatedMobility = Math.max(0, rawMobility);
  const hyperstatism3D = estimatedMobility - sumDof + 6 * gamma;

  return {
    totalVolumeCm3: Number((totalVolMm3 / 1000).toFixed(2)),
    totalMassKg: Number(totalMassKg.toFixed(4)),
    centerOfGravityMm: [
      Number(gx.toFixed(1)),
      Number(gy.toFixed(1)),
      Number(gz.toFixed(1)),
    ],
    inertiaKgMm2: [
      Number(ixx.toFixed(1)),
      Number(iyy.toFixed(1)),
      Number(izz.toFixed(1)),
    ],
    activePartsCount: active.length,
    totalInstances,
    interferences,
    grubler: {
      solids,
      mates: matesCount,
      gamma,
      sumDof,
      estimatedMobility,
      hyperstatism3D,
    },
    partMetrics,
    computedInMs: Number((performance.now() - t0).toFixed(2)),
    viaWorker,
  };
}

const api = {
  computeMetrics(parts: WorkerCadPartInput[], mates: WorkerCadMateInput[]): WorkerCadMetricsOutput {
    return computeCadAssemblyMetricsPure(parts, mates, true);
  },
};

export type CadMetricsWorkerApi = typeof api;

if (typeof self !== 'undefined' && typeof (self as unknown as { postMessage?: unknown }).postMessage === 'function') {
  Comlink.expose(api);
}
