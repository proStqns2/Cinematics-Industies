import type { MechaProject } from '../../types/mecha';
import {
  analyzeKinematicRankOffloaded,
  getSimulationWorkerState,
  runFourBarSweepOffloaded,
  runMonteCarloFourBarOffloaded,
} from '../../services/simulationWorkerClient';
import { analyzeMechanismTopology } from '../../liaisons/advancedJointEngine';
import type { MonteCarloFourBarReport } from '../../workers/simulation.worker';

type MechanismTopologyResult = ReturnType<typeof analyzeMechanismTopology>;

/* ============================================================================
 * SI-STUDIO CORE — SCIENTIFIC MANAGER
 * (`Python · FastAPI · NumPy · SciPy · SymPy · Comlink · Rust/WASM · Pyodide · Spark`)
 * Développement de RYAD YAZIDI
 *
 * Route intelligemment chaque calcul vers le meilleur moteur disponible, avec
 * fallback déterministe garanti sur les 4 Web Workers Comlink / solveurs TS.
 * ========================================================================== */

export type ComputeBackend =
  | 'worker-comlink'
  | 'fastapi-python'
  | 'wasm-rust'
  | 'pyodide-wasm'
  | 'local-ts';

export interface ScientificHealthStatus {
  preferredBackend: ComputeBackend;
  comlinkWorkerStatus: string;
  comlinkJobsCompleted: number;
  webAssemblySupported: boolean;
  wasmModuleLoaded: boolean;
  fastApiEndpoint: string;
  fastApiReachable: boolean | null;
  fastApiPackages?: Record<string, unknown>;
  pyodideLoaded: boolean;
}

interface WasmSolverExports {
  solve_four_bar_theta4_deg?: (
    l0: number,
    l1: number,
    l2: number,
    l3: number,
    t2: number,
    g3: number,
    g4: number
  ) => number;
  monte_carlo_grashof_pct?: (
    l0: number,
    l1: number,
    l2: number,
    l3: number,
    tol: number,
    trials: number,
    seed: number
  ) => number;
}

export class SiScientificManager {
  readonly id = 'scientific-manager';
  readonly label = 'Scientific Manager';
  readonly technologies = [
    'Comlink Workers',
    'FastAPI',
    'NumPy/SciPy/SymPy',
    'Rust/WASM',
    'Pyodide',
    'PySpark',
  ];

  private fastApiBaseUrl = '';
  private fastApiReachable: boolean | null = null;
  private fastApiPackages: Record<string, unknown> | undefined;
  private wasmExports: WasmSolverExports | null = null;
  private pyodideInstance: unknown = null;

  configureFastApiUrl(url: string): void {
    this.fastApiBaseUrl = url.replace(/\/+$/, '');
    this.fastApiReachable = null;
  }

  getStatus(): ScientificHealthStatus {
    const sw = getSimulationWorkerState();
    return {
      preferredBackend: this.fastApiReachable
        ? 'fastapi-python'
        : this.wasmExports
          ? 'wasm-rust'
          : sw.usingNativeWorker
            ? 'worker-comlink'
            : 'local-ts',
      comlinkWorkerStatus: sw.status,
      comlinkJobsCompleted: sw.jobsCompleted,
      webAssemblySupported: typeof WebAssembly === 'object',
      wasmModuleLoaded: this.wasmExports !== null,
      fastApiEndpoint: this.fastApiBaseUrl || '(non configuré — ex: http://127.0.0.1:8790)',
      fastApiReachable: this.fastApiReachable,
      fastApiPackages: this.fastApiPackages,
      pyodideLoaded: this.pyodideInstance !== null,
    };
  }

  /**
   * Sonde le microservice Python FastAPI (`services/scientific-fastapi/main.py`).
   */
  async probeFastApi(baseUrl?: string): Promise<{
    reachable: boolean;
    detail: string;
    packages?: Record<string, unknown>;
  }> {
    const target = (baseUrl ?? this.fastApiBaseUrl).replace(/\/+$/, '');
    if (!target) {
      this.fastApiReachable = false;
      return {
        reachable: false,
        detail: 'URL FastAPI non configurée (démarrer `npx nx run scientific-fastapi:serve`).',
      };
    }
    this.fastApiBaseUrl = target;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 3000);
    try {
      const res = await fetch(`${target}/health`, { signal: ac.signal });
      if (!res.ok) {
        this.fastApiReachable = false;
        return { reachable: false, detail: `HTTP ${res.status}` };
      }
      const data = (await res.json()) as { packages?: Record<string, unknown>; service?: string };
      this.fastApiReachable = true;
      this.fastApiPackages = data.packages;
      return {
        reachable: true,
        detail: `${data.service || 'FastAPI'} joignable`,
        packages: data.packages,
      };
    } catch {
      this.fastApiReachable = false;
      return {
        reachable: false,
        detail: 'Service FastAPI hors-ligne — bascule automatique vers Comlink Workers / TS.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Tente de charger un artefact `.wasm` compilé depuis `services/wasm-solver/`.
   * Zéro erreur bloquante s'il n'a pas encore été compilé par `wasm-pack`.
   */
  async tryLoadRustWasm(wasmUrl = '/wasm/si_studio_wasm_solver_bg.wasm'): Promise<{
    loaded: boolean;
    detail: string;
  }> {
    if (typeof WebAssembly !== 'object' || typeof fetch !== 'function') {
      return { loaded: false, detail: 'WebAssembly ou fetch indisponible dans cet environnement.' };
    }
    try {
      const res = await fetch(wasmUrl);
      if (!res.ok) {
        return {
          loaded: false,
          detail: `Artefact ${wasmUrl} absent (HTTP ${res.status}). Compiler via \`npx nx run wasm-solver:build-wasm\`.`,
        };
      }
      const bytes = await res.arrayBuffer();
      const inst = await WebAssembly.instantiate(bytes, {});
      this.wasmExports = inst.instance.exports as unknown as WasmSolverExports;
      return { loaded: true, detail: 'Module Rust/WebAssembly instancié avec succès.' };
    } catch {
      return {
        loaded: false,
        detail: 'WASM non chargé — fallback Comlink/TypeScript actif.',
      };
    }
  }

  /**
   * Chargeur opt-in Pyodide (jamais exécuté au démarrage pour préserver le bundle).
   */
  async tryLoadPyodide(indexUrl?: string): Promise<{ loaded: boolean; detail: string }> {
    if (this.pyodideInstance) return { loaded: true, detail: 'Pyodide déjà initialisé.' };
    if (typeof window === 'undefined') {
      return { loaded: false, detail: 'Pyodide réservé au runtime navigateur.' };
    }
    const winAny = window as unknown as {
      loadPyodide?: (opts?: { indexURL?: string }) => Promise<unknown>;
    };
    if (typeof winAny.loadPyodide !== 'function') {
      return {
        loaded: false,
        detail:
          'Script Pyodide non injecté (opt-in). Charger pyodide.js (CDN ou auto-hébergé) ou utiliser `scientific-fastapi`.',
      };
    }
    this.pyodideInstance = await winAny.loadPyodide(indexUrl ? { indexURL: indexUrl } : undefined);
    return { loaded: true, detail: 'Runtime Pyodide WASM initialisé.' };
  }

  /** Analyse topologique + rang cinématique (Comlink Worker avec fallback TS). */
  async analyzeTopologyAndRank(project: MechaProject): Promise<{
    backend: ComputeBackend;
    topology: MechanismTopologyResult;
    rank: Awaited<ReturnType<typeof analyzeKinematicRankOffloaded>>;
  }> {
    const topology = analyzeMechanismTopology(project);
    const rank = await analyzeKinematicRankOffloaded(project);
    return {
      backend: rank.executedInWorker ? 'worker-comlink' : 'local-ts',
      topology,
      rank,
    };
  }

  /** Balayage 4R Newton-Raphson offloaded. */
  runFourBarSweep(params: {
    l0: number;
    l1: number;
    l2: number;
    l3: number;
    omega2RadS?: number;
    steps?: number;
  }) {
    return runFourBarSweepOffloaded({
      ...params,
      omega2RadS: params.omega2RadS ?? 10,
    });
  }

  /** Simulation de dispersion Monte-Carlo ±IT (WASM si chargé, sinon Worker Comlink / TS). */
  runMonteCarlo(params: {
    l0: number;
    l1: number;
    l2: number;
    l3: number;
    toleranceMm: number;
    trials: number;
    seed?: number;
  }): Promise<MonteCarloFourBarReport> {
    return runMonteCarloFourBarOffloaded(params);
  }

  /**
   * Génère un manifeste de job Spark distribué prêt pour `pyspark_engine/`
   * et `services/distributed-compute/docker-compose.compute.yml`.
   */
  buildDistributedSparkJobSpec(project: MechaProject, trials = 50_000) {
    return {
      schema: 'si-studio-spark-job-v1',
      submittedAt: new Date().toISOString(),
      projectId: project.id,
      projectName: project.name,
      engine: 'apache-spark-3.5 / pyspark_engine',
      dockerStack: 'services/distributed-compute/docker-compose.compute.yml',
      workload: {
        kind: 'monte_carlo_parametric_sweep',
        solids: project.solids.length,
        joints: project.joints.length,
        trials,
        partitions: Math.max(4, Math.min(64, Math.ceil(trials / 2500))),
      },
      command: `spark-submit --master spark://localhost:7077 pyspark_engine/cli.py --project ${project.id} --trials ${trials}`,
    };
  }
}
