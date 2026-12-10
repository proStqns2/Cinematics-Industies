import * as Comlink from 'comlink';
import type { MechaProject } from '../types/mecha';
import {
  runFourBarKinematicSweep,
  type FourBarSweepReport,
} from '../liaisons/advancedJointEngine';
import {
  buildAndAnalyzeKinematicMatrix,
  solvePlanetaryWillis,
  solveScrewNutMechanism,
  solveSliderCrankSweep,
  type KinematicRankReport,
  type PlanetaryWillisReport,
  type ScrewNutResult,
  type SliderCrankReport,
} from '../liaisons/multiChainSolver';

/* ============================================================================
 * 4e WEB WORKER DÉDIÉ : `simulation.worker.ts` (Comlink ESM)
 * Réutilise directement les solveurs scientifiques existants (zéro duplication)
 * et ajoute la simulation de dispersion de tolérances par Monte-Carlo.
 * ========================================================================== */

export interface MonteCarloFourBarParams {
  l0: number;
  l1: number;
  l2: number;
  l3: number;
  toleranceMm: number; // demi-intervalle ±IT (ex: 0.15 mm)
  trials: number; // ex: 200..2000
  omega2RadS?: number;
  seed?: number;
}

export interface MonteCarloFourBarReport {
  trials: number;
  grashofPassCount: number;
  grashofPassRatePct: number;
  minTransmissionMeanDeg: number;
  minTransmissionP05Deg: number;
  minTransmissionWorstDeg: number;
  maxOmega4MeanRadS: number;
  maxOmega4StdRadS: number;
  durationMs: number;
  executedInWorker: boolean;
}

/** PRNG déterministe (Mulberry32) pour des simulations reproductibles */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tirage gaussien tronqué à ±3σ dans [-tol, +tol] (Box-Muller) */
function sampleTolerance(rng: () => number, tol: number): number {
  const u1 = Math.max(1e-9, rng());
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const clamped = Math.max(-3, Math.min(3, z));
  return (clamped / 3) * tol;
}

/**
 * Simule la dispersion de fabrication (±toleranceMm sur chaque barre L0..L3)
 * d'un quadrilatère articulé 4R par méthode de Monte-Carlo :
 * vérifie la tenue de la condition de Grashof et l'angle de transmission minimal μ_min.
 */
export function runMonteCarloFourBarCore(
  params: MonteCarloFourBarParams,
  executedInWorker = false
): MonteCarloFourBarReport {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const trials = Math.max(10, Math.min(3000, Math.round(params.trials)));
  const tol = Math.max(0, Math.abs(params.toleranceMm));
  const omega2 = params.omega2RadS ?? 10;
  const rng = mulberry32(params.seed ?? 20261205);

  let grashofOk = 0;
  const minMus: number[] = [];
  const maxW4s: number[] = [];

  for (let i = 0; i < trials; i++) {
    const l0 = Math.max(1, params.l0 + sampleTolerance(rng, tol));
    const l1 = Math.max(0.5, params.l1 + sampleTolerance(rng, tol));
    const l2 = Math.max(1, params.l2 + sampleTolerance(rng, tol));
    const l3 = Math.max(1, params.l3 + sampleTolerance(rng, tol));

    const arr = [l0, l1, l2, l3].sort((a, b) => a - b);
    const isG = arr[0] + arr[3] <= arr[1] + arr[2];
    if (isG) grashofOk++;

    // Angle de transmission extrême analytique (loi des cosinus aux positions θ2 = 0° et 180°)
    const dMin = Math.abs(l0 - l1);
    const dMax = l0 + l1;
    const cosMu1 = (l2 * l2 + l3 * l3 - dMin * dMin) / (2 * l2 * l3);
    const cosMu2 = (l2 * l2 + l3 * l3 - dMax * dMax) / (2 * l2 * l3);
    const clampC = (v: number) => Math.max(-1, Math.min(1, v));
    const mu1 = (Math.acos(clampC(cosMu1)) * 180) / Math.PI;
    const mu2 = (Math.acos(clampC(cosMu2)) * 180) / Math.PI;
    const devMin = Math.min(mu1, 180 - mu1, mu2, 180 - mu2);
    minMus.push(devMin);

    // Estimation rapide de pic |ω4| via rapport de bras de levier
    const sinMu = Math.max(0.08, Math.sin((devMin * Math.PI) / 180));
    maxW4s.push(Math.abs(omega2) * (l1 / Math.max(1, l3 * sinMu)));
  }

  minMus.sort((a, b) => a - b);
  const meanMu = minMus.reduce((a, b) => a + b, 0) / trials;
  const p05Idx = Math.max(0, Math.floor(trials * 0.05));
  const meanW4 = maxW4s.reduce((a, b) => a + b, 0) / trials;
  const varW4 = maxW4s.reduce((acc, v) => acc + (v - meanW4) ** 2, 0) / trials;

  const durationMs = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
  );

  return {
    trials,
    grashofPassCount: grashofOk,
    grashofPassRatePct: Number(((grashofOk / trials) * 100).toFixed(2)),
    minTransmissionMeanDeg: Number(meanMu.toFixed(2)),
    minTransmissionP05Deg: Number(minMus[p05Idx].toFixed(2)),
    minTransmissionWorstDeg: Number(minMus[0].toFixed(2)),
    maxOmega4MeanRadS: Number(meanW4.toFixed(3)),
    maxOmega4StdRadS: Number(Math.sqrt(varW4).toFixed(4)),
    durationMs,
    executedInWorker,
  };
}

export interface SimulationWorkerApi {
  ping(): string;
  runFourBarSweep(params: Parameters<typeof runFourBarKinematicSweep>[0]): FourBarSweepReport & {
    executedInWorker: boolean;
    durationMs: number;
  };
  runSliderCrank(params: Parameters<typeof solveSliderCrankSweep>[0]): SliderCrankReport & {
    executedInWorker: boolean;
    durationMs: number;
  };
  runScrewNut(params: Parameters<typeof solveScrewNutMechanism>[0]): ScrewNutResult;
  runWillis(params: Parameters<typeof solvePlanetaryWillis>[0]): PlanetaryWillisReport;
  analyzeKinematicRank(project: MechaProject): KinematicRankReport & {
    executedInWorker: boolean;
    durationMs: number;
  };
  runMonteCarloFourBar(params: MonteCarloFourBarParams): MonteCarloFourBarReport;
}

const workerApi: SimulationWorkerApi = {
  ping() {
    return 'simulation-worker-ready';
  },
  runFourBarSweep(params) {
    const t0 = performance.now();
    const res = runFourBarKinematicSweep(params);
    return {
      ...res,
      executedInWorker: true,
      durationMs: Math.max(1, Math.round(performance.now() - t0)),
    };
  },
  runSliderCrank(params) {
    const t0 = performance.now();
    const res = solveSliderCrankSweep(params);
    return {
      ...res,
      executedInWorker: true,
      durationMs: Math.max(1, Math.round(performance.now() - t0)),
    };
  },
  runScrewNut(params) {
    return solveScrewNutMechanism(params);
  },
  runWillis(params) {
    return solvePlanetaryWillis(params);
  },
  analyzeKinematicRank(project) {
    const t0 = performance.now();
    const res = buildAndAnalyzeKinematicMatrix(project);
    return {
      ...res,
      executedInWorker: true,
      durationMs: Math.max(1, Math.round(performance.now() - t0)),
    };
  },
  runMonteCarloFourBar(params) {
    return runMonteCarloFourBarCore(params, true);
  },
};

// Expose uniquement en contexte DedicatedWorkerGlobalScope (compatible SSR Node)
if (typeof self !== 'undefined' && typeof (self as unknown as { document?: unknown }).document === 'undefined' && typeof postMessage === 'function') {
  Comlink.expose(workerApi);
}
