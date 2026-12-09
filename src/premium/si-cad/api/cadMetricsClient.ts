import * as Comlink from 'comlink';
import {
  computeCadAssemblyMetricsPure,
  type CadMetricsWorkerApi,
  type WorkerCadMateInput,
  type WorkerCadMetricsOutput,
  type WorkerCadPartInput,
} from '../../../workers/cadMetrics.worker';
import {
  CAD_MATERIALS,
  type CadAssemblyMate,
  type CadFeaturePart,
} from '../model/siCadSchema';

let workerInstance: Worker | null = null;
let workerProxy: Comlink.Remote<CadMetricsWorkerApi> | null = null;
let workerInitFailed = false;
let jobsCompleted = 0;

function ensureWorker(): Comlink.Remote<CadMetricsWorkerApi> | null {
  if (workerInitFailed || typeof window === 'undefined' || typeof Worker === 'undefined') {
    return null;
  }
  if (workerProxy) return workerProxy;
  try {
    workerInstance = new Worker(
      new URL('../../../workers/cadMetrics.worker.ts', import.meta.url),
      { type: 'module' }
    );
    workerProxy = Comlink.wrap<CadMetricsWorkerApi>(workerInstance);
    return workerProxy;
  } catch {
    workerInitFailed = true;
    workerInstance = null;
    workerProxy = null;
    return null;
  }
}

export function getCadWorkerDiagnostics() {
  return {
    nativeWorkerActive: Boolean(workerProxy) && !workerInitFailed,
    jobsCompleted,
  };
}

export function mapPartsForWorker(parts: CadFeaturePart[]): WorkerCadPartInput[] {
  return parts.map((p) => ({
    id: p.id,
    name: p.name,
    kind: p.kind,
    visible: p.visible,
    suppressed: p.suppressed,
    densityKgM3: (CAD_MATERIALS[p.materialId] ?? CAD_MATERIALS.alu_6061).densityKgM3,
    position: p.position,
    dimensions: {
      width: p.dimensions.width,
      height: p.dimensions.height,
      depth: p.dimensions.depth,
      radius: p.dimensions.radius,
      innerRadius: p.dimensions.innerRadius,
      teeth: p.dimensions.teeth,
      moduleMm: p.dimensions.moduleMm,
    },
    patternMode: p.patternMode,
    patternCount: p.patternCount,
    patternRadius: p.patternRadius,
    patternStep: p.patternStep,
  }));
}

export function mapMatesForWorker(mates: CadAssemblyMate[]): WorkerCadMateInput[] {
  return mates.map((m) => ({
    id: m.id,
    partA: m.partA,
    partB: m.partB,
    type: m.type,
    dof: m.dof,
  }));
}

export async function computeCadMetricsAsync(
  parts: CadFeaturePart[],
  mates: CadAssemblyMate[]
): Promise<WorkerCadMetricsOutput> {
  const wp = mapPartsForWorker(parts);
  const wm = mapMatesForWorker(mates);
  const proxy = ensureWorker();
  if (proxy) {
    try {
      const result = await proxy.computeMetrics(wp, wm);
      jobsCompleted += 1;
      return result;
    } catch {
      workerInitFailed = true;
    }
  }
  jobsCompleted += 1;
  return computeCadAssemblyMetricsPure(wp, wm, false);
}
