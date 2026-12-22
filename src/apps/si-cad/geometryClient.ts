import type { CadObject } from './model';

type GeometryRequest =
  | { type: 'generate'; object: CadObject }
  | { type: 'boolean'; positionsA: Float32Array; positionsB: Float32Array; operation: 'union' | 'subtract' | 'intersect' };
type GeometryResult = { positions: Float32Array; engine: string };
type Pending = { resolve: (result: GeometryResult) => void; reject: (error: Error) => void };

let worker: Worker | null = null;
const pending = new Map<string, Pending>();
let sequence = 0;

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./geometry.worker.ts', import.meta.url), { type: 'module', name: 'si-cad-geometry' });
    worker.onmessage = (event: MessageEvent<{ id: string; ok: boolean; positions?: Float32Array; engine?: string; error?: string }>) => {
      const job = pending.get(event.data.id);
      if (!job) return;
      pending.delete(event.data.id);
      if (event.data.ok && event.data.positions) job.resolve({ positions: event.data.positions, engine: event.data.engine ?? 'geometry-worker' });
      else job.reject(new Error(event.data.error ?? 'Geometry worker returned no mesh.'));
    };
    worker.onerror = () => {
      for (const job of pending.values()) job.reject(new Error('Geometry worker stopped unexpectedly.'));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

function requestGeometry(payload: GeometryRequest, transfer: Transferable[] = []): Promise<GeometryResult> {
  const id = `geometry-${Date.now().toString(36)}-${++sequence}`;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    try {
      getWorker().postMessage({ id, ...payload }, transfer);
    } catch (error) {
      pending.delete(id);
      reject(error instanceof Error ? error : new Error('Unable to submit geometry job.'));
    }
  });
}

export function generateObjectGeometry(object: CadObject): Promise<Float32Array> {
  return requestGeometry({ type: 'generate', object }).then((result) => result.positions);
}

export function evaluateBooleanGeometry(
  positionsA: Float32Array,
  positionsB: Float32Array,
  operation: 'union' | 'subtract' | 'intersect'
): Promise<GeometryResult> {
  // Copy because worker transfer detaches buffers that may still be used by the renderer.
  return requestGeometry({ type: 'boolean', positionsA: positionsA.slice(), positionsB: positionsB.slice(), operation });
}

export function terminateGeometryWorker(): void {
  worker?.terminate();
  worker = null;
  for (const job of pending.values()) job.reject(new Error('Geometry worker terminated.'));
  pending.clear();
}
