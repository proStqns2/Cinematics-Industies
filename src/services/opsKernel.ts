export type OpsPriority = 'user-blocking' | 'user-visible' | 'background';
export type OpsRuntime = 'main' | 'worker' | 'idle' | 'server';
export type OpsEvent = {
  operation: string;
  phase: 'queued' | 'started' | 'progress' | 'succeeded' | 'failed' | 'cancelled' | 'cache-hit' | 'retry' | 'circuit-open';
  at: number;
  progress?: number;
  message?: string;
  durationMs?: number;
  attempt?: number;
};

export interface OpsContext {
  signal: AbortSignal;
  attempt: number;
  progress(percent: number, message?: string): void;
}
export interface OpsDefinition<Input, Output> {
  name: string;
  priority: OpsPriority;
  runtime: OpsRuntime;
  cacheKey?: (input: Input) => string;
  cacheTtlMs?: number;
  staleTtlMs?: number;
  cancellable?: boolean;
  idempotent?: boolean;
  timeoutMs?: number;
  provider?: 'llm' | 'supabase' | 'huggingface' | string;
  retries?: number;
  handler(input: Input, context: OpsContext): Promise<Output>;
}

interface QueueItem {
  rank: number;
  order: number;
  run: () => Promise<void>;
}
interface CacheEntry<T> { value: T; freshUntil: number; staleUntil: number; }
const PRIORITY: Record<OpsPriority, number> = { 'user-blocking': 0, 'user-visible': 1, background: 2 };
const CACHE_PREFIX = 'si-ops:v1:';

/** In-process scheduler with opt-in persistence, dedupe, cancellation, timeout and bounded retries. */
class OpsKernel {
  private queue: QueueItem[] = [];
  private running = 0;
  private sequence = 0;
  private inFlight = new Map<string, Promise<unknown>>();
  private memoryCache = new Map<string, CacheEntry<unknown>>();
  private listeners = new Set<(event: OpsEvent) => void>();
  private circuits = new Map<string, { failures: number; openedAt: number }>();
  private storage: Promise<typeof import('idb-keyval') | null> | null = null;

  subscribe(listener: (event: OpsEvent) => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  private emit(event: Omit<OpsEvent, 'at'>) {
    const record = { ...event, at: Date.now() } as OpsEvent;
    for (const listener of this.listeners) listener(record);
  }

  private concurrency() {
    const cores = typeof navigator === 'undefined' ? 2 : navigator.hardwareConcurrency || 2;
    return Math.max(1, Math.min(6, cores - 1));
  }

  private pump() {
    while (this.running < this.concurrency() && this.queue.length) {
      this.queue.sort((a, b) => a.rank - b.rank || a.order - b.order);
      const item = this.queue.shift()!;
      this.running += 1;
      void item.run().finally(() => { this.running -= 1; this.pump(); });
    }
  }

  private async yieldBeforeRun(priority: OpsPriority, runtime: OpsRuntime) {
    if (priority !== 'background' && runtime !== 'idle') return;
    const scheduler = (globalThis as typeof globalThis & { scheduler?: { postTask?: (callback: () => void, options?: { priority?: string }) => Promise<void> } }).scheduler;
    if (scheduler?.postTask) {
      await scheduler.postTask(() => undefined, { priority: 'background' });
      return;
    }
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const idleWindow = window as Window & { requestIdleCallback: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number };
      await new Promise<void>((resolve) => idleWindow.requestIdleCallback(() => resolve(), { timeout: 1200 }));
      return;
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  private async idb() {
    if (!this.storage) this.storage = import('idb-keyval').catch((error) => {
      this.emit({ operation: 'ops.cache', phase: 'failed', message: `IndexedDB indisponible: ${error instanceof Error ? error.message : String(error)}` });
      return null;
    });
    return this.storage;
  }

  private async readCache<T>(key: string): Promise<CacheEntry<T> | null> {
    const memory = this.memoryCache.get(key) as CacheEntry<T> | undefined;
    if (memory) return memory;
    try {
      const store = await this.idb();
      const value = store ? await store.get<CacheEntry<T>>(`${CACHE_PREFIX}${key}`) : null;
      if (value) this.memoryCache.set(key, value);
      return value ?? null;
    } catch (error) {
      this.emit({ operation: 'ops.cache', phase: 'failed', message: `Lecture cache impossible: ${error instanceof Error ? error.message : String(error)}` });
      return null;
    }
  }

  private async writeCache<T>(key: string, value: T, ttl: number, staleTtl: number) {
    const entry = { value, freshUntil: Date.now() + ttl, staleUntil: Date.now() + ttl + staleTtl };
    this.memoryCache.set(key, entry);
    try {
      const store = await this.idb();
      await store?.set(`${CACHE_PREFIX}${key}`, entry);
    } catch (error) {
      this.emit({ operation: 'ops.cache', phase: 'failed', message: `Écriture cache impossible: ${error instanceof Error ? error.message : String(error)}` });
    }
  }

  invalidate(key: string) {
    this.memoryCache.delete(key);
    void this.idb().then(async (store) => { if (store) await store.del(`${CACHE_PREFIX}${key}`); });
  }

  async run<Input, Output>(definition: OpsDefinition<Input, Output>, input: Input, options: { signal?: AbortSignal; forceRefresh?: boolean } = {}): Promise<Output> {
    const cacheId = definition.cacheKey?.(input);
    const dedupeId = definition.idempotent && cacheId ? `${definition.name}:${cacheId}` : null;
    if (dedupeId && this.inFlight.has(dedupeId)) return this.inFlight.get(dedupeId) as Promise<Output>;
    if (cacheId && definition.cacheTtlMs && !options.forceRefresh) {
      const entry = await this.readCache<Output>(`${definition.name}:${cacheId}`);
      if (entry && entry.staleUntil > Date.now()) {
        this.emit({ operation: definition.name, phase: 'cache-hit', message: entry.freshUntil > Date.now() ? 'Cache frais' : 'Cache obsolète; actualisation en arrière-plan' });
        if (entry.freshUntil <= Date.now()) void this.run(definition, input, { forceRefresh: true }).catch((error) => {
          this.emit({ operation: definition.name, phase: 'failed', message: `Actualisation en arrière-plan: ${error instanceof Error ? error.message : String(error)}` });
        });
        return entry.value;
      }
    }

    const promise = new Promise<Output>((resolve, reject) => {
      const controller = new AbortController();
      const canCancel = definition.cancellable !== false;
      const cancelFromCaller = () => controller.abort(options.signal?.reason ?? new Error('Annulé par l’utilisateur.'));
      if (canCancel && options.signal?.aborted) cancelFromCaller();
      else if (canCancel) options.signal?.addEventListener('abort', cancelFromCaller, { once: true });
      const provider = definition.provider;
      const circuit = provider ? this.circuits.get(provider) : undefined;
      if (circuit && circuit.failures >= 3 && Date.now() - circuit.openedAt < 30_000) {
        const error = new Error(`Le service ${provider} est temporairement suspendu après plusieurs échecs. Réessayez dans quelques secondes.`);
        this.emit({ operation: definition.name, phase: 'circuit-open', message: error.message });
        if (canCancel) options.signal?.removeEventListener('abort', cancelFromCaller);
        reject(error);
        return;
      }
      this.emit({ operation: definition.name, phase: 'queued' });
      this.queue.push({ rank: PRIORITY[definition.priority], order: this.sequence++, run: async () => {
        const started = performance.now();
        let attempt = 0;
        const maxAttempts = 1 + Math.max(0, definition.retries ?? 0);
        try {
          await this.yieldBeforeRun(definition.priority, definition.runtime);
          this.emit({ operation: definition.name, phase: 'started' });
          while (attempt < maxAttempts) {
            if (controller.signal.aborted) throw controller.signal.reason ?? new Error('Opération annulée.');
            attempt += 1;
            let timeout: ReturnType<typeof setTimeout> | undefined;
            try {
              const work = definition.handler(input, {
                signal: controller.signal,
                attempt,
                progress: (percent, message) => this.emit({ operation: definition.name, phase: 'progress', progress: Math.min(100, Math.max(0, percent)), message }),
              });
              const result = definition.timeoutMs
                ? await Promise.race([work, new Promise<never>((_, rejectTimeout) => { timeout = setTimeout(() => { controller.abort(new Error('Délai maximal dépassé.')); rejectTimeout(new Error(`Délai maximal dépassé (${definition.timeoutMs} ms).`)); }, definition.timeoutMs); })])
                : await work;
              if (cacheId && definition.cacheTtlMs) await this.writeCache(`${definition.name}:${cacheId}`, result, definition.cacheTtlMs, definition.staleTtlMs ?? 0);
              if (provider) this.circuits.delete(provider);
              this.emit({ operation: definition.name, phase: 'succeeded', durationMs: Math.round(performance.now() - started), progress: 100 });
              resolve(result);
              return;
            } catch (error) {
              const aborted = controller.signal.aborted || options.signal?.aborted;
              if (aborted || attempt >= maxAttempts) throw error;
              this.emit({ operation: definition.name, phase: 'retry', attempt, message: `Nouvelle tentative ${attempt + 1}/${maxAttempts}` });
              await new Promise((done) => setTimeout(done, Math.min(4000, 250 * 2 ** (attempt - 1))));
            } finally {
              if (timeout) clearTimeout(timeout);
            }
          }
        } catch (error) {
          if (provider) {
            const previous = this.circuits.get(provider) ?? { failures: 0, openedAt: 0 };
            const failures = previous.failures + 1;
            this.circuits.set(provider, { failures, openedAt: failures >= 3 ? Date.now() : previous.openedAt });
          }
          const message = error instanceof Error ? error.message : String(error);
          this.emit({ operation: definition.name, phase: controller.signal.aborted ? 'cancelled' : 'failed', durationMs: Math.round(performance.now() - started), message });
          reject(error);
        } finally {
          if (canCancel) options.signal?.removeEventListener('abort', cancelFromCaller);
          if (dedupeId) this.inFlight.delete(dedupeId);
        }
      } });
      this.pump();
    });
    if (dedupeId) this.inFlight.set(dedupeId, promise);
    return promise;
  }
}

export const opsKernel = new OpsKernel();
