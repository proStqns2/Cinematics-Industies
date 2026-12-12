import { TransformSchema, type SceneDocument, type Transform3 } from '../model/SceneSchema.ts';

export type PhysicsAdapterStatus = 'initializing' | 'ready' | 'running' | 'paused' | 'failed' | 'disabled';
export interface PhysicsWorkerMessage {
  type: 'ready' | 'step' | 'state' | 'failed' | 'stopped';
  state?: string;
  message?: string;
  simTimeSec?: number;
  bodies?: number;
  fixedStep?: number;
  runtime?: string;
  version?: string;
  transforms?: Array<{ id: string; position: unknown; rotation: unknown; scale: unknown }>;
  approximation?: string;
}

/** Fixed-timestep Rapier worker adapter. Worker callbacks only carry validated transforms. */
export class RapierPhysicsAdapter {
  private worker: Worker | null = null;
  private allowedIds = new Set<string>();
  private onState?: (status: PhysicsAdapterStatus, detail?: string) => void;
  private onStep?: (data: { simTimeSec: number; transforms: Record<string, Transform3> }) => void;

  start(scene: SceneDocument, callbacks: {
    onState: (status: PhysicsAdapterStatus, detail?: string) => void;
    onStep: (data: { simTimeSec: number; transforms: Record<string, Transform3> }) => void;
  }): void {
    this.stop();
    this.allowedIds = new Set(scene.objects.filter((object) => object.components.some((component) => component.type === 'physicsBody' && component.bodyType === 'dynamic')).map((object) => object.id));
    if (this.allowedIds.size === 0) { callbacks.onState('failed', 'Add at least one dynamic physics body to the scene.'); return; }
    this.onState = callbacks.onState;
    this.onStep = callbacks.onStep;
    callbacks.onState('initializing', 'Loading Rapier 3D WASM…');
    try {
      const worker = new Worker(new URL('../workers/physics.worker.ts', import.meta.url), { type: 'module', name: 'si-systems-rapier-physics' });
      this.worker = worker;
      worker.onmessage = (event: MessageEvent<PhysicsWorkerMessage>) => this.handleMessage(event.data);
      worker.onerror = (event) => { this.onState?.('failed', event.message || 'Physics worker failed.'); this.stop(); };
      worker.postMessage({ type: 'start', scene });
    } catch (error) {
      callbacks.onState('failed', error instanceof Error ? error.message : 'Unable to start physics worker.');
    }
  }

  pause(paused: boolean): void { this.worker?.postMessage({ type: 'pause', paused }); }
  stop(): void {
    if (this.worker) {
      this.worker.postMessage({ type: 'stop' });
      this.worker.terminate();
      this.worker = null;
    }
    this.allowedIds.clear();
  }

  private handleMessage(message: PhysicsWorkerMessage): void {
    if (!message || typeof message.type !== 'string') return;
    if (message.type === 'ready') { this.onState?.('running', `${message.runtime} ${message.version} · fixed ${(message.fixedStep ?? 1 / 60).toFixed(4)} s · ${message.bodies} bodies`); return; }
    if (message.type === 'failed') { this.onState?.('failed', message.message || 'Rapier failed.'); this.stop(); return; }
    if (message.type === 'state') { this.onState?.(message.state === 'paused' ? 'paused' : 'running'); return; }
    if (message.type !== 'step' || !Array.isArray(message.transforms) || message.transforms.length > 2_000) return;
    const transforms: Record<string, Transform3> = {};
    for (const item of message.transforms) {
      if (!item || !this.allowedIds.has(item.id)) continue;
      const parsed = TransformSchema.safeParse({ position: item.position, rotation: item.rotation, scale: item.scale });
      if (parsed.success) transforms[item.id] = parsed.data;
    }
    this.onStep?.({ simTimeSec: Number.isFinite(message.simTimeSec) ? message.simTimeSec! : 0, transforms });
  }
}
