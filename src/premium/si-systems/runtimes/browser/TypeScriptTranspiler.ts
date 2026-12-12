export interface TypeScriptTranspileResult {
  ok: boolean;
  javascript: string;
  diagnostics: string[];
  elapsedMs: number;
}

export function transpileTypeScript(source: string, signal?: AbortSignal): Promise<TypeScriptTranspileResult> {
  if (source.length > 256_000) return Promise.resolve({ ok: false, javascript: '', diagnostics: ['Le script dépasse la limite de 256 Ko.'], elapsedMs: 0 });
  if (signal?.aborted) return Promise.resolve({ ok: false, javascript: '', diagnostics: ['Transpilation annulée.'], elapsedMs: 0 });
  const started = performance.now();
  return new Promise((resolve) => {
    let settled = false;
    const worker = new Worker(new URL('../../workers/typescript.worker.ts', import.meta.url), { type: 'module', name: 'si-systems-typescript-compiler' });
    const finish = (result: Omit<TypeScriptTranspileResult, 'elapsedMs'>) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
      worker.terminate();
      resolve({ ...result, elapsedMs: Math.round(performance.now() - started) });
    };
    const abort = () => finish({ ok: false, javascript: '', diagnostics: ['Transpilation annulée.'] });
    const timeout = window.setTimeout(() => finish({ ok: false, javascript: '', diagnostics: ['Le compilateur TypeScript a dépassé 15 secondes.'] }), 15_000);
    signal?.addEventListener('abort', abort, { once: true });
    worker.onmessage = (event: MessageEvent<{ ok: boolean; code?: string; diagnostics?: string[] }>) => {
      const response = event.data;
      finish({ ok: response.ok, javascript: response.code ?? '', diagnostics: response.diagnostics ?? [] });
    };
    worker.onerror = (event) => finish({ ok: false, javascript: '', diagnostics: [event.message || 'Échec du Worker TypeScript.'] });
    worker.postMessage({ id: crypto.randomUUID(), source });
  });
}
