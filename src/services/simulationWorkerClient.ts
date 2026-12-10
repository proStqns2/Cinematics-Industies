import * as Comlink from 'comlink';
import type { MechaProject } from '../types/mecha';
import { runFourBarKinematicSweep } from '../liaisons/advancedJointEngine';
import {
  buildAndAnalyzeKinematicMatrix,
  solveSliderCrankSweep,
} from '../liaisons/multiChainSolver';
import {
  runMonteCarloFourBarCore,
  type MonteCarloFourBarParams,
  type MonteCarloFourBarReport,
  type SimulationWorkerApi,
} from '../workers/simulation.worker';

export interface SimulationWorkerTelemetry {
  id: 'simulation';
  label: string;
  file: string;
  status: 'idle' | 'ready' | 'running' | 'fallback' | 'error';
  usingNativeWorker: boolean;
  jobsCompleted: number;
  lastDurationMs: number | null;
  lastMessage: string;
  lastRunAt: string | null;
}

let rawWorker: Worker | null = null;
let proxy: Comlink.Remote<SimulationWorkerApi> | null = null;
let initAttempted = false;

const listeners = new Set<(st: SimulationWorkerTelemetry) => void>();

let telemetry: SimulationWorkerTelemetry = {
  id: 'simulation',
  label: 'Simulation & Monte-Carlo',
  file: 'src/workers/simulation.worker.ts',
  status: 'idle',
  usingNativeWorker: false,
  jobsCompleted: 0,
  lastDurationMs: null,
  lastMessage: 'En attente (initialisation paresseuse).',
  lastRunAt: null,
};

function updateTelemetry(patch: Partial<SimulationWorkerTelemetry>): void {
  telemetry = { ...telemetry, ...patch };
  for (const fn of listeners) fn(telemetry);
}

export function getSimulationWorkerState(): SimulationWorkerTelemetry {
  return telemetry;
}

export function subscribeSimulationWorker(
  cb: (st: SimulationWorkerTelemetry) => void
): () => void {
  listeners.add(cb);
  cb(telemetry);
  return () => listeners.delete(cb);
}

function ensureWorkerProxy(): Comlink.Remote<SimulationWorkerApi> | null {
  if (proxy) return proxy;
  if (initAttempted) return null;
  initAttempted = true;

  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    updateTelemetry({
      status: 'fallback',
      usingNativeWorker: false,
      lastMessage: 'Web Worker indisponible (repli thread principal).',
    });
    return null;
  }

  try {
    rawWorker = new Worker(new URL('../workers/simulation.worker.ts', import.meta.url), {
      type: 'module',
    });
    proxy = Comlink.wrap<SimulationWorkerApi>(rawWorker);
    updateTelemetry({
      status: 'ready',
      usingNativeWorker: true,
      lastMessage: 'Worker Comlink simulation prêt.',
    });
    return proxy;
  } catch (err) {
    updateTelemetry({
      status: 'fallback',
      usingNativeWorker: false,
      lastMessage: `Repli local : ${err instanceof Error ? err.message : 'erreur init'}`,
    });
    return null;
  }
}

export function disposeSimulationWorker(): void {
  if (rawWorker) {
    rawWorker.terminate();
    rawWorker = null;
  }
  proxy = null;
  initAttempted = false;
  updateTelemetry({
    status: 'idle',
    usingNativeWorker: false,
    lastMessage: 'Worker arrêté proprement.',
  });
}

export async function runFourBarSweepOffloaded(
  params: Parameters<typeof runFourBarKinematicSweep>[0]
) {
  const t0 = Date.now();
  const wp = ensureWorkerProxy();
  updateTelemetry({ status: 'running', lastMessage: 'Balayage Newton-Raphson 4R…' });
  try {
    if (wp) {
      const res = await wp.runFourBarSweep(params);
      updateTelemetry({
        status: 'ready',
        jobsCompleted: telemetry.jobsCompleted + 1,
        lastDurationMs: res.durationMs,
        lastMessage: `Sweep 4R (${res.samples.length} pts) en Worker`,
        lastRunAt: new Date().toISOString(),
      });
      return res;
    }
  } catch {
    // graceful fallback below
  }
  const fallback = runFourBarKinematicSweep(params);
  const ms = Math.max(1, Date.now() - t0);
  updateTelemetry({
    status: 'fallback',
    jobsCompleted: telemetry.jobsCompleted + 1,
    lastDurationMs: ms,
    lastMessage: `Sweep 4R (${fallback.samples.length} pts) en fallback local`,
    lastRunAt: new Date().toISOString(),
  });
  return { ...fallback, executedInWorker: false, durationMs: ms };
}

export async function runSliderCrankOffloaded(
  params: Parameters<typeof solveSliderCrankSweep>[0]
) {
  const t0 = Date.now();
  const wp = ensureWorkerProxy();
  updateTelemetry({ status: 'running', lastMessage: 'Balayage Bielle-Manivelle…' });
  try {
    if (wp) {
      const res = await wp.runSliderCrank(params);
      updateTelemetry({
        status: 'ready',
        jobsCompleted: telemetry.jobsCompleted + 1,
        lastDurationMs: res.durationMs,
        lastMessage: `Bielle-Manivelle (${res.samples.length} pts) en Worker`,
        lastRunAt: new Date().toISOString(),
      });
      return res;
    }
  } catch {
    // fallback
  }
  const fb = solveSliderCrankSweep(params);
  const ms = Math.max(1, Date.now() - t0);
  updateTelemetry({
    status: 'fallback',
    jobsCompleted: telemetry.jobsCompleted + 1,
    lastDurationMs: ms,
    lastMessage: `Bielle-Manivelle (${fb.samples.length} pts) en fallback local`,
    lastRunAt: new Date().toISOString(),
  });
  return { ...fb, executedInWorker: false, durationMs: ms };
}

export async function analyzeKinematicRankOffloaded(project: MechaProject) {
  const t0 = Date.now();
  const wp = ensureWorkerProxy();
  updateTelemetry({ status: 'running', lastMessage: 'Gauss-Jordan rang (6γ × Ic)…' });
  try {
    if (wp) {
      const res = await wp.analyzeKinematicRank(project);
      updateTelemetry({
        status: 'ready',
        jobsCompleted: telemetry.jobsCompleted + 1,
        lastDurationMs: res.durationMs,
        lastMessage: `Rang r_c = ${res.rankSpatial} (h = ${res.hyperstatismFromRank})`,
        lastRunAt: new Date().toISOString(),
      });
      return res;
    }
  } catch {
    // fallback
  }
  const fb = buildAndAnalyzeKinematicMatrix(project);
  const ms = Math.max(1, Date.now() - t0);
  updateTelemetry({
    status: 'fallback',
    jobsCompleted: telemetry.jobsCompleted + 1,
    lastDurationMs: ms,
    lastMessage: `Rang r_c = ${fb.rankSpatial} (fallback local)`,
    lastRunAt: new Date().toISOString(),
  });
  return { ...fb, executedInWorker: false, durationMs: ms };
}

export async function runMonteCarloFourBarOffloaded(
  params: MonteCarloFourBarParams
): Promise<MonteCarloFourBarReport> {
  const wp = ensureWorkerProxy();
  updateTelemetry({ status: 'running', lastMessage: `Monte-Carlo (${params.trials} tirages)…` });
  try {
    if (wp) {
      const res = await wp.runMonteCarloFourBar(params);
      updateTelemetry({
        status: 'ready',
        jobsCompleted: telemetry.jobsCompleted + 1,
        lastDurationMs: res.durationMs,
        lastMessage: `Monte-Carlo Grashof ${res.grashofPassRatePct}%`,
        lastRunAt: new Date().toISOString(),
      });
      return res;
    }
  } catch {
    // fallback
  }
  const fb = runMonteCarloFourBarCore(params, false);
  updateTelemetry({
    status: 'fallback',
    jobsCompleted: telemetry.jobsCompleted + 1,
    lastDurationMs: fb.durationMs,
    lastMessage: `Monte-Carlo ${fb.grashofPassRatePct}% (fallback)`,
    lastRunAt: new Date().toISOString(),
  });
  return fb;
}
