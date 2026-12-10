import * as Comlink from 'comlink';
import { create, all } from 'mathjs';
import type { MechaProject } from '../types/mecha';
import type {
  KinematicsSweepPoint,
  KinematicsTopologySummary,
  KinematicsWorkerResult,
  NewtonFourBarResult,
} from '../types/liveWorkers';
import { solveKinematics } from '../engine/kinematicEngine';

const math = create(all, {});

function findConnectedComponents(solidIds: string[], edges: Array<[string, string]>): number {
  const adj = new Map<string, string[]>();
  for (const id of solidIds) adj.set(id, []);
  for (const [u, v] of edges) {
    if (adj.has(u) && adj.has(v)) {
      adj.get(u)!.push(v);
      adj.get(v)!.push(u);
    }
  }
  const visited = new Set<string>();
  let count = 0;
  for (const id of solidIds) {
    if (visited.has(id)) continue;
    count++;
    const stack = [id];
    visited.add(id);
    while (stack.length > 0) {
      const cur = stack.pop()!;
      for (const nb of adj.get(cur) ?? []) {
        if (!visited.has(nb)) {
          visited.add(nb);
          stack.push(nb);
        }
      }
    }
  }
  return Math.max(1, count);
}

function extractFundamentalCycles(solidIds: string[], edges: Array<[string, string]>): string[][] {
  const adj = new Map<string, Array<{ to: string; idx: number }>>();
  for (const id of solidIds) adj.set(id, []);
  edges.forEach(([u, v], idx) => {
    if (adj.has(u) && adj.has(v)) {
      adj.get(u)!.push({ to: v, idx });
      adj.get(v)!.push({ to: u, idx });
    }
  });

  const parent = new Map<string, string | null>();
  const depth = new Map<string, number>();
  const treeEdges = new Set<number>();
  const cycles: string[][] = [];

  for (const root of solidIds) {
    if (parent.has(root)) continue;
    parent.set(root, null);
    depth.set(root, 0);
    const queue = [root];
    while (queue.length > 0) {
      const u = queue.shift()!;
      for (const { to: v, idx } of adj.get(u) ?? []) {
        if (!parent.has(v)) {
          parent.set(v, u);
          depth.set(v, (depth.get(u) ?? 0) + 1);
          treeEdges.add(idx);
          queue.push(v);
        }
      }
    }
  }

  edges.forEach(([u, v], idx) => {
    if (treeEdges.has(idx) || !parent.has(u) || !parent.has(v)) return;
    const pathU: string[] = [];
    const pathV: string[] = [];
    let a: string | null = u;
    let b: string | null = v;
    while (a && b && (depth.get(a) ?? 0) > (depth.get(b) ?? 0)) {
      pathU.push(a);
      a = parent.get(a) ?? null;
    }
    while (a && b && (depth.get(b) ?? 0) > (depth.get(a) ?? 0)) {
      pathV.push(b);
      b = parent.get(b) ?? null;
    }
    while (a && b && a !== b) {
      pathU.push(a);
      pathV.push(b);
      a = parent.get(a) ?? null;
      b = parent.get(b) ?? null;
    }
    if (a) {
      cycles.push([...pathU, a, ...pathV.reverse(), u]);
    }
  });

  return cycles;
}

export function computeTopologyCore(project: MechaProject): KinematicsTopologySummary {
  const solidIds = project.solids.map((s) => s.id);
  const edges: Array<[string, string]> = project.joints.map((j) => [j.solid1, j.solid2]);
  const N = solidIds.length;
  const L = project.joints.length;
  const components = findConnectedComponents(solidIds, edges);
  const cyclomaticGamma = Math.max(0, L - N + components);
  const sumDdl = project.joints.reduce((acc, j) => acc + (j.ddl ?? 0), 0);
  const staticUnknowns = Math.max(0, 6 * L - sumDdl);
  const m = Math.max(0, (project.mu ?? 1) + (project.mi ?? 0));
  const hyperstaticSpatial = m - sumDdl + 6 * cyclomaticGamma;

  // Planar DDL estimate (Tx, Ty, Rz active)
  const planarDdl = project.joints.reduce((acc, j) => {
    const d = j.dof;
    if (!d) return acc + Math.min(3, j.ddl ?? 1);
    return acc + (d.tx ? 1 : 0) + (d.ty ? 1 : 0) + (d.rz ? 1 : 0);
  }, 0);
  const mobilityPlanar = Math.max(0, 3 * (N - components) - (3 * L - planarDdl));
  const hyperstaticPlanar = m - planarDdl + 3 * cyclomaticGamma;

  const deg = new Map<string, number>();
  for (const id of solidIds) deg.set(id, 0);
  for (const [u, v] of edges) {
    deg.set(u, (deg.get(u) ?? 0) + 1);
    deg.set(v, (deg.get(v) ?? 0) + 1);
  }
  const openChainSolids = solidIds.filter((id) => (deg.get(id) ?? 0) <= 1);
  const cycles = extractFundamentalCycles(solidIds, edges);

  // Grashof criterion if 4-bar dimensions are available
  const dims = project.kinematics.dimensions ?? {};
  const dVals = [dims.l0 ?? dims.a ?? dims.d, dims.l1 ?? dims.b ?? dims.r, dims.l2 ?? dims.c ?? dims.l, dims.l3]
    .filter((v): v is number => typeof v === 'number' && v > 0);
  let grashofSummary: string | null = null;
  if (dVals.length === 4) {
    const sorted = [...dVals].sort((x, y) => x - y);
    const sl = sorted[0] + sorted[3];
    const pq = sorted[1] + sorted[2];
    if (sl < pq) grashofSummary = `Grashof classe I (s+l=${sl.toFixed(1)} < p+q=${pq.toFixed(1)}) — rotation complète possible`;
    else if (Math.abs(sl - pq) < 1e-3) grashofSummary = `Cas limite repliable (s+l = p+q = ${sl.toFixed(1)})`;
    else grashofSummary = `Non-Grashof (s+l=${sl.toFixed(1)} > p+q=${pq.toFixed(1)}) — double balancier`;
  }

  return {
    N,
    L,
    components,
    cyclomaticGamma,
    sumDdl,
    staticUnknowns,
    mobilitySpatial: m,
    mobilityPlanar,
    hyperstaticSpatial,
    hyperstaticPlanar,
    openChainSolids,
    closedLoopCount: cycles.length,
    cycles,
    isIsostaticSpatial: hyperstaticSpatial === 0,
    isIsostaticPlanar: hyperstaticPlanar === 0,
    grashofSummary,
  };
}

export function runKinematicsSweepCore(
  project: MechaProject,
  steps = 36,
  executedInWorker = false
): KinematicsWorkerResult {
  const t0 = performance.now();
  const clampedSteps = Math.max(8, Math.min(180, Math.round(steps)));
  const topology = computeTopologyCore(project);
  const { min, max } = project.kinematics.inputParam;
  const span = max === min ? 360 : max - min;
  const dq = span / clampedSteps;

  const rawPoints: Array<{ q: number; joints: Record<string, { x: number; y: number; z: number }>; residual: number }> = [];

  for (let i = 0; i <= clampedSteps; i++) {
    const q = min + (span * i) / clampedSteps;
    const snap = solveKinematics(project, q);
    const jMap: Record<string, { x: number; y: number; z: number }> = {};
    for (const j of snap.joints) {
      jMap[j.id] = {
        x: Number(j.pos.x.toFixed(3)),
        y: Number(j.pos.y.toFixed(3)),
        z: Number(j.pos.z.toFixed(3)),
      };
    }
    const resTele = snap.telemetry.find((t) => t.label.toLowerCase().includes('résidu') || t.label.toLowerCase().includes('residu'));
    const parsedRes = resTele ? parseFloat(String(resTele.value).replace(/[^\d.-]/g, '')) : 0;
    rawPoints.push({ q: Number(q.toFixed(2)), joints: jMap, residual: Number.isFinite(parsedRes) ? parsedRes : 0 });
  }

  let peakSpeed = 0;
  let peakSpeedQ = min;
  let peakAccel = 0;

  const sweep: KinematicsSweepPoint[] = rawPoints.map((pt, i) => {
    const prev = rawPoints[Math.max(0, i - 1)];
    const next = rawPoints[Math.min(rawPoints.length - 1, i + 1)];
    const h = i === 0 || i === rawPoints.length - 1 ? Math.max(1e-4, Math.abs(dq)) : Math.max(1e-4, 2 * Math.abs(dq));
    const speeds: Record<string, number> = {};
    const accels: Record<string, number> = {};
    let maxS = 0;

    for (const jid of Object.keys(pt.joints)) {
      const p0 = prev.joints[jid] ?? pt.joints[jid];
      const p1 = pt.joints[jid];
      const p2 = next.joints[jid] ?? pt.joints[jid];
      const vx = (p2.x - p0.x) / h;
      const vy = (p2.y - p0.y) / h;
      const vz = (p2.z - p0.z) / h;
      const spd = Math.hypot(vx, vy, vz);
      speeds[jid] = Number(spd.toFixed(4));
      if (spd > maxS) maxS = spd;
      if (spd > peakSpeed) {
        peakSpeed = spd;
        peakSpeedQ = pt.q;
      }
      const ax = (p2.x - 2 * p1.x + p0.x) / Math.max(1e-6, dq * dq);
      const ay = (p2.y - 2 * p1.y + p0.y) / Math.max(1e-6, dq * dq);
      const az = (p2.z - 2 * p1.z + p0.z) / Math.max(1e-6, dq * dq);
      const acc = Math.hypot(ax, ay, az);
      accels[jid] = Number(acc.toFixed(4));
      if (acc > peakAccel) peakAccel = acc;
    }

    return {
      q: pt.q,
      joints: pt.joints,
      speeds,
      accels,
      maxSpeed: Number(maxS.toFixed(4)),
    };
  });

  const meanResidualError =
    rawPoints.length > 0
      ? Number((rawPoints.reduce((s, r) => s + r.residual, 0) / rawPoints.length).toFixed(4))
      : 0;

  return {
    topology,
    sweep,
    peakSpeed: Number(peakSpeed.toFixed(4)),
    peakSpeedQ: Number(peakSpeedQ.toFixed(2)),
    peakAccel: Number(peakAccel.toFixed(4)),
    meanResidualError,
    durationMs: Number((performance.now() - t0).toFixed(2)),
    executedInWorker,
  };
}

/**
 * Newton-Raphson vector loop closure solver for a planar 4-bar linkage using math.js:
 * L1*cos(t2) + L2*cos(t3) - L3*cos(t4) - L0 = 0
 * L1*sin(t2) + L2*sin(t3) - L3*sin(t4)      = 0
 */
export function solveFourBarNewtonCore(params: {
  l0: number;
  l1: number;
  l2: number;
  l3: number;
  theta2Deg: number;
  guessTheta3Deg?: number;
  guessTheta4Deg?: number;
  maxIter?: number;
  tol?: number;
}): NewtonFourBarResult {
  const { l0, l1, l2, l3, theta2Deg, maxIter = 20, tol = 1e-8 } = params;
  const t2 = (theta2Deg * Math.PI) / 180;
  let t3 = ((params.guessTheta3Deg ?? 25) * Math.PI) / 180;
  let t4 = ((params.guessTheta4Deg ?? 95) * Math.PI) / 180;
  const history: NewtonFourBarResult['history'] = [];
  let residual = Infinity;
  let converged = false;

  for (let iter = 1; iter <= maxIter; iter++) {
    const f1 = l1 * Math.cos(t2) + l2 * Math.cos(t3) - l3 * Math.cos(t4) - l0;
    const f2 = l1 * Math.sin(t2) + l2 * Math.sin(t3) - l3 * Math.sin(t4);
    residual = Math.hypot(f1, f2);
    history.push({
      iter,
      residual: Number(residual.toExponential(3)),
      theta3Deg: Number(((t3 * 180) / Math.PI).toFixed(4)),
      theta4Deg: Number(((t4 * 180) / Math.PI).toFixed(4)),
    });
    if (residual < tol) {
      converged = true;
      break;
    }
    // 2x2 Jacobian J = [[df1/dt3, df1/dt4], [df2/dt3, df2/dt4]]
    const j11 = -l2 * Math.sin(t3);
    const j12 = l3 * Math.sin(t4);
    const j21 = l2 * Math.cos(t3);
    const j22 = -l3 * Math.cos(t4);
    const det = j11 * j22 - j12 * j21;
    if (Math.abs(det) < 1e-10) break;
    const dt3 = (-f1 * j22 + f2 * j12) / det;
    const dt4 = (-j11 * f2 + j21 * f1) / det;
    t3 += Math.max(-0.6, Math.min(0.6, dt3));
    t4 += Math.max(-0.6, Math.min(0.6, dt4));
  }

  // First-order velocity ratios omega3/omega2, omega4/omega2 via math.js lusolve
  let omega3Ratio = 0;
  let omega4Ratio = 0;
  try {
    const J = [
      [-l2 * Math.sin(t3), l3 * Math.sin(t4)],
      [l2 * Math.cos(t3), -l3 * Math.cos(t4)],
    ];
    const rhs = [l1 * Math.sin(t2), -l1 * Math.cos(t2)];
    const sol = math.lusolve(J, rhs) as number[][];
    omega3Ratio = Number((sol[0]?.[0] ?? 0).toFixed(4));
    omega4Ratio = Number((sol[1]?.[0] ?? 0).toFixed(4));
  } catch {
    omega3Ratio = 0;
    omega4Ratio = 0;
  }

  const transmissionRad = Math.abs(t4 - t3) % Math.PI;
  const transmissionAngleDeg = Number(
    ((Math.min(transmissionRad, Math.PI - transmissionRad) * 180) / Math.PI).toFixed(2)
  );

  const normDeg = (rad: number) => {
    const d = ((rad * 180) / Math.PI) % 360;
    return Number((d < -180 ? d + 360 : d > 180 ? d - 360 : d).toFixed(3));
  };

  return {
    converged,
    iterations: history.length,
    residual,
    theta3Deg: normDeg(t3),
    theta4Deg: normDeg(t4),
    omega3Ratio,
    omega4Ratio,
    history,
    transmissionAngleDeg,
    equationLatex: `\\begin{cases} ${l1}\\cos(${theta2Deg.toFixed(1)}^\\circ) + ${l2}\\cos\\theta_3 - ${l3}\\cos\\theta_4 - ${l0} = 0 \\\\ ${l1}\\sin(${theta2Deg.toFixed(1)}^\\circ) + ${l2}\\sin\\theta_3 - ${l3}\\sin\\theta_4 = 0 \\end{cases}`,
  };
}

/** Safe math.js expression evaluation (sandboxed to numerical / matrix ops). */
export function evaluateMathExpressionCore(
  expr: string,
  scope: Record<string, number> = {}
): { ok: boolean; formatted: string; latex?: string; error?: string } {
  try {
    const trimmed = expr.trim();
    if (!trimmed) return { ok: false, formatted: '', error: 'Expression vide.' };
    const node = math.parse(trimmed);
    const val = node.evaluate({ ...scope });
    const formatted = math.format(val, { precision: 6 });
    let latex: string | undefined;
    try {
      latex = `${node.toTex()} = ${formatted}`;
    } catch {
      latex = undefined;
    }
    return { ok: true, formatted, latex };
  } catch (err) {
    return {
      ok: false,
      formatted: '',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export const kinematicsWorkerApi = {
  analyzeTopology(project: MechaProject): KinematicsTopologySummary {
    return computeTopologyCore(project);
  },
  runSweep(project: MechaProject, steps = 36): KinematicsWorkerResult {
    return runKinematicsSweepCore(project, steps, true);
  },
  solveFourBarNewton(params: Parameters<typeof solveFourBarNewtonCore>[0]): NewtonFourBarResult {
    return solveFourBarNewtonCore(params);
  },
  evaluateMath(expr: string, scope: Record<string, number> = {}) {
    return evaluateMathExpressionCore(expr, scope);
  },
};

export type KinematicsWorkerApi = typeof kinematicsWorkerApi;

// Only expose via Comlink when running inside a real Web Worker global scope
if (typeof self !== 'undefined' && typeof (self as unknown as { postMessage?: unknown }).postMessage === 'function' && typeof window === 'undefined') {
  Comlink.expose(kinematicsWorkerApi);
}
