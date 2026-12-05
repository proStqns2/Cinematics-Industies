import * as Comlink from 'comlink';
import type { MechaProject } from '../types/mecha';
import type {
  KinematicsTopologySummary,
  KinematicsWorkerResult,
  MediaFrameInput,
  MediaWorkerResult,
  NewtonFourBarResult,
  SysmlAuditWorkerResult,
  WorkerId,
  WorkerRuntimeState,
} from '../types/liveWorkers';
import {
  computeTopologyCore,
  evaluateMathExpressionCore,
  runKinematicsSweepCore,
  solveFourBarNewtonCore,
  type KinematicsWorkerApi,
} from '../workers/kinematics.worker';
import {
  analyzeVideoFramesCore,
  inspectImageBufferCore,
  runSyntheticVisionBenchmarkCore,
  type MediaWorkerApi,
} from '../workers/media.worker';
import {
  runSysmlAuditCore,
  type SysmlAuditWorkerApi,
} from '../workers/sysml-audit.worker';

type StateListener = (states: Record<WorkerId, WorkerRuntimeState>) => void;

function initialState(id: WorkerId, label: string, file: string): WorkerRuntimeState {
  return {
    id,
    label,
    file,
    status: 'idle',
    usingNativeWorker: false,
    jobsCompleted: 0,
    lastDurationMs: null,
    lastMessage: 'Prêt (démarrage paresseux à la demande)',
    lastRunAt: null,
  };
}

class MultiWorkerPool {
  private kinWorker: Worker | null = null;
  private kinProxy: Comlink.Remote<KinematicsWorkerApi> | null = null;

  private mediaWorker: Worker | null = null;
  private mediaProxy: Comlink.Remote<MediaWorkerApi> | null = null;

  private sysmlWorker: Worker | null = null;
  private sysmlProxy: Comlink.Remote<SysmlAuditWorkerApi> | null = null;

  private listeners = new Set<StateListener>();

  private states: Record<WorkerId, WorkerRuntimeState> = {
    kinematics: initialState('kinematics', 'Cinématique & Topologie', 'kinematics.worker.ts'),
    media: initialState('media', 'Extraction Multimédia', 'media.worker.ts'),
    sysmlAudit: initialState('sysmlAudit', 'Audit SysML & Cohérence', 'sysml-audit.worker.ts'),
  };

  public getStates(): Record<WorkerId, WorkerRuntimeState> {
    return {
      kinematics: { ...this.states.kinematics },
      media: { ...this.states.media },
      sysmlAudit: { ...this.states.sysmlAudit },
    };
  }

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.getStates());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    const snap = this.getStates();
    for (const fn of this.listeners) fn(snap);
  }

  private patch(id: WorkerId, patch: Partial<WorkerRuntimeState>) {
    this.states[id] = { ...this.states[id], ...patch };
    this.emit();
  }

  private canSpawnWorker(): boolean {
    return typeof window !== 'undefined' && typeof Worker !== 'undefined';
  }

  private ensureKinematicsProxy(): Comlink.Remote<KinematicsWorkerApi> | null {
    if (this.kinProxy) return this.kinProxy;
    if (!this.canSpawnWorker()) {
      this.patch('kinematics', { status: 'fallback', usingNativeWorker: false });
      return null;
    }
    try {
      this.kinWorker = new Worker(new URL('../workers/kinematics.worker.ts', import.meta.url), {
        type: 'module',
        name: 'ci-kinematics-worker',
      });
      this.kinWorker.onerror = () => {
        this.kinProxy = null;
        this.patch('kinematics', {
          status: 'fallback',
          usingNativeWorker: false,
          lastMessage: 'Repli sûr sur thread principal (Worker indisponible)',
        });
      };
      this.kinProxy = Comlink.wrap<KinematicsWorkerApi>(this.kinWorker);
      this.patch('kinematics', { status: 'ready', usingNativeWorker: true, lastMessage: 'Worker Comlink actif' });
      return this.kinProxy;
    } catch {
      this.patch('kinematics', {
        status: 'fallback',
        usingNativeWorker: false,
        lastMessage: 'Mode fallback sûr (navigateur / SSR)',
      });
      return null;
    }
  }

  private ensureMediaProxy(): Comlink.Remote<MediaWorkerApi> | null {
    if (this.mediaProxy) return this.mediaProxy;
    if (!this.canSpawnWorker()) {
      this.patch('media', { status: 'fallback', usingNativeWorker: false });
      return null;
    }
    try {
      this.mediaWorker = new Worker(new URL('../workers/media.worker.ts', import.meta.url), {
        type: 'module',
        name: 'ci-media-worker',
      });
      this.mediaWorker.onerror = () => {
        this.mediaProxy = null;
        this.patch('media', {
          status: 'fallback',
          usingNativeWorker: false,
          lastMessage: 'Repli sûr sur thread principal',
        });
      };
      this.mediaProxy = Comlink.wrap<MediaWorkerApi>(this.mediaWorker);
      this.patch('media', { status: 'ready', usingNativeWorker: true, lastMessage: 'Worker Comlink actif' });
      return this.mediaProxy;
    } catch {
      this.patch('media', { status: 'fallback', usingNativeWorker: false, lastMessage: 'Mode fallback sûr' });
      return null;
    }
  }

  private ensureSysmlProxy(): Comlink.Remote<SysmlAuditWorkerApi> | null {
    if (this.sysmlProxy) return this.sysmlProxy;
    if (!this.canSpawnWorker()) {
      this.patch('sysmlAudit', { status: 'fallback', usingNativeWorker: false });
      return null;
    }
    try {
      this.sysmlWorker = new Worker(new URL('../workers/sysml-audit.worker.ts', import.meta.url), {
        type: 'module',
        name: 'ci-sysml-audit-worker',
      });
      this.sysmlWorker.onerror = () => {
        this.sysmlProxy = null;
        this.patch('sysmlAudit', {
          status: 'fallback',
          usingNativeWorker: false,
          lastMessage: 'Repli sûr sur thread principal',
        });
      };
      this.sysmlProxy = Comlink.wrap<SysmlAuditWorkerApi>(this.sysmlWorker);
      this.patch('sysmlAudit', { status: 'ready', usingNativeWorker: true, lastMessage: 'Worker Comlink actif' });
      return this.sysmlProxy;
    } catch {
      this.patch('sysmlAudit', { status: 'fallback', usingNativeWorker: false, lastMessage: 'Mode fallback sûr' });
      return null;
    }
  }

  // ---- Public RPC API (with transparent safe fallback) ----

  public async runKinematicsSweep(project: MechaProject, steps = 48): Promise<KinematicsWorkerResult> {
    const t0 = performance.now();
    this.patch('kinematics', {
      status: 'running',
      lastMessage: `Balayage ${steps} pas & topologie sur « ${project.name} »…`,
    });
    const proxy = this.ensureKinematicsProxy();
    try {
      const res = proxy
        ? await proxy.runSweep(project, steps)
        : runKinematicsSweepCore(project, steps, false);
      const dt = Number((performance.now() - t0).toFixed(2));
      this.patch('kinematics', {
        status: res.executedInWorker ? 'ready' : 'fallback',
        usingNativeWorker: res.executedInWorker,
        jobsCompleted: this.states.kinematics.jobsCompleted + 1,
        lastDurationMs: dt,
        lastMessage: `γ=${res.topology.cyclomaticGamma}, h=${res.topology.hyperstaticSpatial}, v_max=${res.peakSpeed.toFixed(2)} (${dt} ms)`,
        lastRunAt: new Date().toLocaleTimeString('fr-FR'),
      });
      return res;
    } catch {
      const res = runKinematicsSweepCore(project, steps, false);
      const dt = Number((performance.now() - t0).toFixed(2));
      this.patch('kinematics', {
        status: 'fallback',
        usingNativeWorker: false,
        jobsCompleted: this.states.kinematics.jobsCompleted + 1,
        lastDurationMs: dt,
        lastMessage: `Fallback OK : γ=${res.topology.cyclomaticGamma}, h=${res.topology.hyperstaticSpatial} (${dt} ms)`,
        lastRunAt: new Date().toLocaleTimeString('fr-FR'),
      });
      return res;
    }
  }

  public async analyzeTopology(project: MechaProject): Promise<KinematicsTopologySummary> {
    const proxy = this.ensureKinematicsProxy();
    try {
      return proxy ? await proxy.analyzeTopology(project) : computeTopologyCore(project);
    } catch {
      return computeTopologyCore(project);
    }
  }

  public async solveFourBarNewton(
    params: Parameters<typeof solveFourBarNewtonCore>[0]
  ): Promise<NewtonFourBarResult> {
    const t0 = performance.now();
    this.patch('kinematics', { status: 'running', lastMessage: 'Newton-Raphson 4 barres (math.js)…' });
    const proxy = this.ensureKinematicsProxy();
    try {
      const res = proxy ? await proxy.solveFourBarNewton(params) : solveFourBarNewtonCore(params);
      const dt = Number((performance.now() - t0).toFixed(2));
      this.patch('kinematics', {
        status: proxy ? 'ready' : 'fallback',
        jobsCompleted: this.states.kinematics.jobsCompleted + 1,
        lastDurationMs: dt,
        lastMessage: `${res.converged ? 'Convergé' : 'Limite'} en ${res.iterations} itér. (résidu ${res.residual.toExponential(1)})`,
        lastRunAt: new Date().toLocaleTimeString('fr-FR'),
      });
      return res;
    } catch {
      return solveFourBarNewtonCore(params);
    }
  }

  public async evaluateMath(expr: string, scope: Record<string, number> = {}) {
    const proxy = this.ensureKinematicsProxy();
    try {
      return proxy ? await proxy.evaluateMath(expr, scope) : evaluateMathExpressionCore(expr, scope);
    } catch {
      return evaluateMathExpressionCore(expr, scope);
    }
  }

  public async analyzeVideoFrames(frames: MediaFrameInput[], maxKeyframes = 6): Promise<MediaWorkerResult> {
    const t0 = performance.now();
    this.patch('media', { status: 'running', lastMessage: `Analyse de ${frames.length} frames vidéo…` });
    const proxy = this.ensureMediaProxy();
    try {
      const res = proxy
        ? await proxy.analyzeVideoFrames(frames, maxKeyframes)
        : analyzeVideoFramesCore(frames, maxKeyframes, false);
      const dt = Number((performance.now() - t0).toFixed(2));
      this.patch('media', {
        status: res.executedInWorker ? 'ready' : 'fallback',
        usingNativeWorker: res.executedInWorker,
        jobsCompleted: this.states.media.jobsCompleted + 1,
        lastDurationMs: dt,
        lastMessage: `${res.keyframeIndices.length} keyframes extraites · pic ${(res.peakMotion * 100).toFixed(0)}% (${dt} ms)`,
        lastRunAt: new Date().toLocaleTimeString('fr-FR'),
      });
      return res;
    } catch {
      const res = analyzeVideoFramesCore(frames, maxKeyframes, false);
      const dt = Number((performance.now() - t0).toFixed(2));
      this.patch('media', {
        status: 'fallback',
        usingNativeWorker: false,
        jobsCompleted: this.states.media.jobsCompleted + 1,
        lastDurationMs: dt,
        lastMessage: `Fallback OK : ${res.keyframeIndices.length} keyframes (${dt} ms)`,
        lastRunAt: new Date().toLocaleTimeString('fr-FR'),
      });
      return res;
    }
  }

  public async runSyntheticVisionBenchmark(frameCount = 16): Promise<MediaWorkerResult> {
    const t0 = performance.now();
    this.patch('media', {
      status: 'running',
      lastMessage: `Benchmark tracking optique (${frameCount} frames)…`,
    });
    const proxy = this.ensureMediaProxy();
    try {
      const res = proxy
        ? await proxy.runSyntheticBenchmark(frameCount)
        : runSyntheticVisionBenchmarkCore(frameCount, 48, 36, false);
      const dt = Number((performance.now() - t0).toFixed(2));
      this.patch('media', {
        status: res.executedInWorker ? 'ready' : 'fallback',
        usingNativeWorker: res.executedInWorker,
        jobsCompleted: this.states.media.jobsCompleted + 1,
        lastDurationMs: dt,
        lastMessage: `${res.totalFrames} frames · ${res.keyframeIndices.length} keyframes · traj. suivie (${dt} ms)`,
        lastRunAt: new Date().toLocaleTimeString('fr-FR'),
      });
      return res;
    } catch {
      const res = runSyntheticVisionBenchmarkCore(frameCount, 48, 36, false);
      const dt = Number((performance.now() - t0).toFixed(2));
      this.patch('media', {
        status: 'fallback',
        usingNativeWorker: false,
        jobsCompleted: this.states.media.jobsCompleted + 1,
        lastDurationMs: dt,
        lastMessage: `Fallback tracking OK (${dt} ms)`,
        lastRunAt: new Date().toLocaleTimeString('fr-FR'),
      });
      return res;
    }
  }

  public async inspectImageBuffer(rgba: Uint8ClampedArray, width: number, height: number) {
    const proxy = this.ensureMediaProxy();
    try {
      return proxy ? await proxy.inspectImageBuffer(rgba, width, height) : inspectImageBufferCore(rgba, width, height);
    } catch {
      return inspectImageBufferCore(rgba, width, height);
    }
  }

  public async runSysmlAudit(project: MechaProject): Promise<SysmlAuditWorkerResult> {
    const t0 = performance.now();
    this.patch('sysmlAudit', {
      status: 'running',
      lastMessage: `Audit REQ/BDD/IBD de « ${project.name} »…`,
    });
    const proxy = this.ensureSysmlProxy();
    try {
      const res = proxy ? await proxy.auditProject(project) : runSysmlAuditCore(project, false);
      const dt = Number((performance.now() - t0).toFixed(2));
      this.patch('sysmlAudit', {
        status: res.executedInWorker ? 'ready' : 'fallback',
        usingNativeWorker: res.executedInWorker,
        jobsCompleted: this.states.sysmlAudit.jobsCompleted + 1,
        lastDurationMs: dt,
        lastMessage: `Score ${res.score}/100 (${res.grade}) · ${res.issues.length} point(s) (${dt} ms)`,
        lastRunAt: new Date().toLocaleTimeString('fr-FR'),
      });
      return res;
    } catch {
      const res = runSysmlAuditCore(project, false);
      const dt = Number((performance.now() - t0).toFixed(2));
      this.patch('sysmlAudit', {
        status: 'fallback',
        usingNativeWorker: false,
        jobsCompleted: this.states.sysmlAudit.jobsCompleted + 1,
        lastDurationMs: dt,
        lastMessage: `Fallback OK : ${res.score}/100 (${res.grade}) (${dt} ms)`,
        lastRunAt: new Date().toLocaleTimeString('fr-FR'),
      });
      return res;
    }
  }

  public terminateAll() {
    this.kinWorker?.terminate();
    this.mediaWorker?.terminate();
    this.sysmlWorker?.terminate();
    this.kinWorker = null;
    this.mediaWorker = null;
    this.sysmlWorker = null;
    this.kinProxy = null;
    this.mediaProxy = null;
    this.sysmlProxy = null;
    this.patch('kinematics', { status: 'idle', usingNativeWorker: false, lastMessage: 'Worker arrêté' });
    this.patch('media', { status: 'idle', usingNativeWorker: false, lastMessage: 'Worker arrêté' });
    this.patch('sysmlAudit', { status: 'idle', usingNativeWorker: false, lastMessage: 'Worker arrêté' });
  }
}

export const workerPool = new MultiWorkerPool();
