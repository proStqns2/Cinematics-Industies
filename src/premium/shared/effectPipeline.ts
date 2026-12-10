import { Duration, Effect, Result, Schedule } from 'effect';

/**
 * Typed domain errors used by SI-CAD & IDE Pro 3D Effect pipelines.
 */
export class CadSyntaxError {
  readonly _tag = 'CadSyntaxError';
  constructor(
    readonly message: string,
    readonly line: number = 1,
    readonly file: string = 'Generator.cs'
  ) {}
}

export class CadRuntimeError {
  readonly _tag = 'CadRuntimeError';
  constructor(
    readonly message: string,
    readonly cause?: unknown
  ) {}
}

export class CadTimeoutError {
  readonly _tag = 'CadTimeoutError';
  constructor(
    readonly label: string,
    readonly timeoutMs: number
  ) {}
}

export class GeometryBudgetError {
  readonly _tag = 'GeometryBudgetError';
  constructor(
    readonly actual: number,
    readonly limit: number,
    readonly metric: 'vertices' | 'triangles' | 'parts'
  ) {}
  get message(): string {
    return `Budget géométrique dépassé (${this.metric}: ${this.actual} > ${this.limit}).`;
  }
}

export class NetworkFallbackError {
  readonly _tag = 'NetworkFallbackError';
  constructor(
    readonly endpoint: string,
    readonly reason: string
  ) {}
}

export type PremiumPipelineError =
  | CadSyntaxError
  | CadRuntimeError
  | CadTimeoutError
  | GeometryBudgetError
  | NetworkFallbackError;

export interface EffectRunOptions {
  label: string;
  timeoutMs?: number;
  retries?: number;
  baseDelayMs?: number;
}

export interface EffectRunResult<T> {
  ok: boolean;
  value?: T;
  error?: PremiumPipelineError;
  durationMs: number;
  attempts: number;
  timedOut: boolean;
}

/**
 * Runs an async step inside a real `effect` pipeline with bounded timeout,
 * exponential retry backoff, and structured error wrapping.
 */
export async function runWithEffectPipeline<T>(
  task: (attempt: number) => Promise<T>,
  options: EffectRunOptions
): Promise<EffectRunResult<T>> {
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxRetries = Math.max(0, Math.min(4, options.retries ?? 1));
  const baseDelayMs = Math.max(20, options.baseDelayMs ?? 120);
  const started = performance.now();
  let attempts = 0;

  const baseEffect = Effect.tryPromise({
    try: async () => {
      attempts += 1;
      return await task(attempts);
    },
    catch: (cause): PremiumPipelineError => {
      if (
        cause instanceof CadSyntaxError ||
        cause instanceof CadRuntimeError ||
        cause instanceof CadTimeoutError ||
        cause instanceof GeometryBudgetError ||
        cause instanceof NetworkFallbackError
      ) {
        return cause;
      }
      return new CadRuntimeError(
        cause instanceof Error ? cause.message : String(cause),
        cause
      );
    },
  });

  const timed: Effect.Effect<T, PremiumPipelineError, never> = baseEffect.pipe(
    Effect.timeoutOrElse({
      duration: Duration.millis(timeoutMs),
      orElse: () => Effect.fail<PremiumPipelineError>(new CadTimeoutError(options.label, timeoutMs)),
    })
  );

  // Only retry transient runtime/network/timeout faults — never retry syntax or budget faults
  const withRetry: Effect.Effect<T, PremiumPipelineError, never> =
    maxRetries > 0
      ? timed.pipe(
          Effect.retry({
            times: maxRetries,
            schedule: Schedule.exponential(Duration.millis(baseDelayMs)),
            while: (err: PremiumPipelineError) =>
              err._tag === 'NetworkFallbackError' ||
              err._tag === 'CadTimeoutError' ||
              err._tag === 'CadRuntimeError',
          })
        )
      : timed;

  const outcome = await Effect.runPromise(Effect.result(withRetry));
  const durationMs = Math.max(0, Math.round((performance.now() - started) * 10) / 10);

  if (Result.isSuccess(outcome)) {
    return {
      ok: true,
      value: outcome.success,
      durationMs,
      attempts,
      timedOut: false,
    };
  }

  return {
    ok: false,
    error: outcome.failure,
    durationMs,
    attempts,
    timedOut: outcome.failure._tag === 'CadTimeoutError',
  };
}

/* ============================================================================
 * Temporal-compatible durable workflow step tracker (local replay + checkpoint)
 * When an external Temporal server is NOT configured, workflows run cleanly
 * in-browser with real Effect step execution, retry count & checkpoint JSON.
 * ========================================================================== */

export type WorkflowStepStatus = 'pending' | 'running' | 'completed' | 'fallback' | 'failed';

export interface TemporalWorkflowStepLog {
  stepId: string;
  label: string;
  status: WorkflowStepStatus;
  attempts: number;
  durationMs: number;
  summary: string;
  timestamp: string;
}

export interface TemporalWorkflowCheckpoint {
  workflowId: string;
  workflowType: 'si-cad-build' | 'si-cad-copilot' | 'ide3d-compile' | 'ide3d-export';
  engine: 'local-effect-replay' | 'temporal-remote';
  status: 'running' | 'completed' | 'failed';
  startedAt: string;
  finishedAt?: string;
  totalDurationMs: number;
  steps: TemporalWorkflowStepLog[];
  metadata?: Record<string, unknown>;
}

export interface WorkflowStepDef<TContext> {
  stepId: string;
  label: string;
  timeoutMs?: number;
  retries?: number;
  run: (ctx: TContext) => Promise<{ summary: string; fallback?: boolean }>;
}

export async function executeTrackedWorkflow<TContext>(params: {
  workflowType: TemporalWorkflowCheckpoint['workflowType'];
  context: TContext;
  steps: Array<WorkflowStepDef<TContext>>;
  metadata?: Record<string, unknown>;
  onCheckpoint?: (cp: TemporalWorkflowCheckpoint) => void;
}): Promise<TemporalWorkflowCheckpoint> {
  const workflowId = `wf-${params.workflowType}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
  const startedAt = new Date().toISOString();
  const t0 = performance.now();

  const checkpoint: TemporalWorkflowCheckpoint = {
    workflowId,
    workflowType: params.workflowType,
    engine: 'local-effect-replay',
    status: 'running',
    startedAt,
    totalDurationMs: 0,
    steps: params.steps.map((s) => ({
      stepId: s.stepId,
      label: s.label,
      status: 'pending',
      attempts: 0,
      durationMs: 0,
      summary: 'En attente',
      timestamp: startedAt,
    })),
    metadata: params.metadata,
  };

  params.onCheckpoint?.({ ...checkpoint, steps: [...checkpoint.steps] });

  for (let i = 0; i < params.steps.length; i += 1) {
    const def = params.steps[i];
    checkpoint.steps[i] = {
      ...checkpoint.steps[i],
      status: 'running',
      summary: 'Exécution…',
      timestamp: new Date().toISOString(),
    };
    params.onCheckpoint?.({ ...checkpoint, steps: [...checkpoint.steps] });

    const res = await runWithEffectPipeline(() => def.run(params.context), {
      label: def.label,
      timeoutMs: def.timeoutMs ?? 8000,
      retries: def.retries ?? 0,
    });

    if (res.ok && res.value) {
      checkpoint.steps[i] = {
        stepId: def.stepId,
        label: def.label,
        status: res.value.fallback ? 'fallback' : 'completed',
        attempts: res.attempts,
        durationMs: res.durationMs,
        summary: res.value.summary,
        timestamp: new Date().toISOString(),
      };
    } else {
      const msg =
        res.error && 'message' in res.error
          ? String(res.error.message)
          : res.error?._tag === 'CadTimeoutError'
            ? `Timeout après ${res.error.timeoutMs} ms`
            : 'Erreur étape workflow';
      checkpoint.steps[i] = {
        stepId: def.stepId,
        label: def.label,
        status: 'failed',
        attempts: res.attempts,
        durationMs: res.durationMs,
        summary: msg,
        timestamp: new Date().toISOString(),
      };
      checkpoint.status = 'failed';
      checkpoint.finishedAt = new Date().toISOString();
      checkpoint.totalDurationMs = Math.round((performance.now() - t0) * 10) / 10;
      params.onCheckpoint?.({ ...checkpoint, steps: [...checkpoint.steps] });
      return checkpoint;
    }

    checkpoint.totalDurationMs = Math.round((performance.now() - t0) * 10) / 10;
    params.onCheckpoint?.({ ...checkpoint, steps: [...checkpoint.steps] });
  }

  checkpoint.status = 'completed';
  checkpoint.finishedAt = new Date().toISOString();
  checkpoint.totalDurationMs = Math.round((performance.now() - t0) * 10) / 10;
  params.onCheckpoint?.({ ...checkpoint, steps: [...checkpoint.steps] });
  return checkpoint;
}
