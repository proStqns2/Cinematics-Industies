import { ExecutionRequestSchema } from '../protocols/SceneCommandProtocol.ts';
import type { SystemsCore } from './SystemsCore.ts';
import { SandboxedJavaScriptRuntime, type BrowserExecutionResult } from '../runtimes/browser/SandboxedJavaScriptRuntime.ts';
import { transpileTypeScript } from '../runtimes/browser/TypeScriptTranspiler.ts';

export interface GatewayExecutionResult extends BrowserExecutionResult {
  languageId: 'javascript' | 'typescript';
  appliedCommandCount: number;
  scene: ReturnType<SystemsCore['scene']['getSnapshot']>;
}

export class ExecutionGateway {
  private readonly active = new Map<string, AbortController>();
  private readonly javascript = new SandboxedJavaScriptRuntime();

  constructor(private readonly core: SystemsCore) {}

  async execute(input: unknown): Promise<GatewayExecutionResult> {
    const request = ExecutionRequestSchema.parse(input);
    const runtimeId = request.languageId === 'javascript' ? 'browser-javascript' : 'browser-typescript';
    const runtime = this.core.runtimes.get(runtimeId);
    if (!runtime || !['ready', 'initializing', 'failed'].includes(runtime.status)) throw new Error(`Runtime indisponible: ${request.languageId}`);
    if (request.projectId !== this.core.scene.getSnapshot().projectId || request.sceneId !== this.core.scene.getSnapshot().id) {
      throw new Error('Le projet ou la scène demandée ne correspond pas au document actif.');
    }
    if (request.source.length > runtime.maxSourceBytes) throw new Error(`Le script dépasse la limite de ${runtime.maxSourceBytes} caractères.`);
    if (this.active.has(request.executionId)) throw new Error(`Exécution déjà en cours: ${request.executionId}`);

    const controller = new AbortController();
    const initialRuntimeStatus = runtime.status;
    let runtimeInitialized = initialRuntimeStatus === 'ready';
    let runtimeAttempted = false;
    this.active.set(request.executionId, controller);
    let source = request.source;
    let compileMs = 0;
    try {
      if (request.languageId === 'typescript') {
        const compiled = await transpileTypeScript(request.source, controller.signal);
        compileMs = compiled.elapsedMs;
        if (!compiled.ok) {
          return { executionId: request.executionId, languageId: request.languageId, status: 'failed', commands: [], logs: [], diagnostics: compiled.diagnostics, elapsedMs: compileMs, runtimeInitialized: false, appliedCommandCount: 0, scene: this.core.scene.getSnapshot() };
        }
        source = compiled.javascript;
      }
      this.core.runtimes.update(runtimeId, { status: 'running', lastHealthCheck: Date.now() });
      runtimeAttempted = true;
      const result = await this.javascript.execute({
        source,
        executionId: request.executionId,
        projectId: request.projectId,
        sceneId: request.sceneId,
        timeoutMs: request.timeoutMs,
        signal: controller.signal,
      });
      runtimeInitialized = runtimeInitialized || result.runtimeInitialized;
      let appliedCommandCount = 0;
      if (result.status === 'completed' && result.commands.length > 0) {
        const scene = this.core.scene.applyBatch(result.commands);
        appliedCommandCount = result.commands.length;
        return { ...result, languageId: request.languageId, appliedCommandCount, scene, elapsedMs: result.elapsedMs + compileMs };
      }
      return { ...result, languageId: request.languageId, diagnostics: result.diagnostics, appliedCommandCount, scene: this.core.scene.getSnapshot(), elapsedMs: result.elapsedMs + compileMs };
    } finally {
      this.active.delete(request.executionId);
      const current = this.core.runtimes.get(runtimeId);
      if (current) {
        const status = runtimeInitialized ? 'ready' : runtimeAttempted && initialRuntimeStatus !== 'ready' ? 'failed' : initialRuntimeStatus;
        this.core.runtimes.update(runtimeId, { status, lastHealthCheck: runtimeInitialized || runtimeAttempted ? Date.now() : current.lastHealthCheck });
      }
    }
  }

  cancel(executionId: string): boolean {
    const controller = this.active.get(executionId);
    if (!controller) return false;
    controller.abort();
    return true;
  }

  cancelAll(): void { for (const controller of this.active.values()) controller.abort(); }
}
