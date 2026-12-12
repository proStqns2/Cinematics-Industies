import { SceneCommandSchema, type SceneCommand } from '../../protocols/SceneCommandProtocol.ts';

export interface BrowserExecutionResult {
  executionId: string;
  status: 'completed' | 'failed' | 'timeout' | 'cancelled';
  commands: SceneCommand[];
  logs: string[];
  diagnostics: string[];
  elapsedMs: number;
  runtimeInitialized: boolean;
}

const WORKER_SOURCE = String.raw`
(() => {
const sendToFrame = self.postMessage.bind(self);
Object.defineProperty(self, 'postMessage', { value: () => { throw new Error('Direct runtime messaging is disabled.'); }, writable: false, configurable: false });
for (const key of ['fetch','XMLHttpRequest','WebSocket','EventSource','importScripts','Worker','SharedWorker','BroadcastChannel']) {
  try { Object.defineProperty(self, key, { value: undefined, writable: false, configurable: false }); } catch {}
}
const send = (message) => sendToFrame(message);
self.onmessage = async ({ data }) => {
  if (data.type !== 'run') return;
  const commands = [];
  const logs = [];
  let sequence = 0;
  const safeString = (value) => {
    try { return typeof value === 'string' ? value : JSON.stringify(value); }
    catch { return String(value); }
  };
  const add = (name, geometry, material, position) => {
    if (commands.length >= 500) throw new Error('Limite de 500 objets par exécution atteinte.');
    const id = 'runtime-' + data.executionId.replace(/[^a-zA-Z0-9_-]/g, '_') + '-' + (++sequence);
    commands.push({ type: 'CREATE_OBJECT', object: {
      id, name: String(name || geometry.kind).slice(0, 120), type: 'object3d', parentId: null,
      transform: { position, rotation: [0,0,0], scale: [1,1,1] },
      components: [{ type: 'mesh', geometry, material: { color: material || '#38bdf8', roughness: 0.48, metalness: 0.05, wireframe: false } }],
      visible: true, enabled: true, metadata: { createdBy: 'browser-runtime' }
    }});
    return id;
  };
  const SI = Object.freeze({
    createBox: (name='Box', width=1, height=1, depth=1, color='#38bdf8', x=0, y=0, z=0) => add(name, {kind:'box',width,height,depth}, color, [x,y,z]),
    createSphere: (name='Sphere', radius=0.5, color='#34d399', x=0, y=0, z=0) => add(name, {kind:'sphere',radius,widthSegments:24,heightSegments:16}, color, [x,y,z]),
    createCylinder: (name='Cylinder', radius=0.5, height=1, color='#f59e0b', x=0, y=0, z=0) => add(name, {kind:'cylinder',radiusTop:radius,radiusBottom:radius,height,radialSegments:24}, color, [x,y,z]),
    createPlane: (name='Plane', width=1, height=1, color='#64748b', x=0, y=0, z=0) => add(name, {kind:'plane',width,height}, color, [x,y,z]),
    setTransform: (id, position, rotation=[0,0,0], scale=[1,1,1]) => commands.push({type:'SET_TRANSFORM',targetObjectId:String(id),transform:{position,rotation,scale}}),
    deleteObject: (id) => commands.push({type:'DELETE_OBJECT',targetObjectId:String(id)}),
  });
  const output = Object.freeze({
    log: (...args) => { if (logs.length < 500) logs.push(args.map(safeString).join(' ').slice(0, 2000)); },
    warn: (...args) => { if (logs.length < 500) logs.push('[warn] ' + args.map(safeString).join(' ').slice(0, 1900)); },
    error: (...args) => { if (logs.length < 500) logs.push('[error] ' + args.map(safeString).join(' ').slice(0, 1900)); },
  });
  try {
    const run = new Function('SI', 'console', '"use strict"; return (async () => {\n' + data.source + '\n})();');
    await run(SI, output);
    send({type:'result',executionId:data.executionId,ok:true,commands,logs});
  } catch (error) {
    send({type:'result',executionId:data.executionId,ok:false,commands:[],logs,diagnostic:String(error && error.message || error).slice(0,2000)});
  }
};
send({type:'ready'});
})();
`;

const FRAME_BOOTSTRAP = (workerSource: string) => {
  const workerUrl = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
  const worker = new Worker(workerUrl);
  let workerUrlRevoked = false;
  worker.onmessage = (event) => {
    if (event.data?.type === 'ready' && !workerUrlRevoked) { URL.revokeObjectURL(workerUrl); workerUrlRevoked = true; }
    parent.postMessage({ channel: 'si-systems-sandbox', ...event.data }, '*');
  };
  addEventListener('message', (event) => {
    if (event.source !== parent || event.data?.channel !== 'si-systems-host') return;
    if (event.data.type === 'run') worker.postMessage(event.data);
    if (event.data.type === 'cancel') { worker.terminate(); parent.postMessage({channel:'si-systems-sandbox',type:'cancelled',executionId:event.data.executionId}, '*'); }
  });
};

export class SandboxedJavaScriptRuntime {
  async execute(options: { source: string; executionId: string; projectId: string; sceneId: string; timeoutMs: number; signal?: AbortSignal }): Promise<BrowserExecutionResult> {
    const started = performance.now();
    const { source, executionId, projectId, sceneId, timeoutMs, signal } = options;
    if (source.length > 256_000) throw new Error('Le script dépasse la limite de 256 Ko.');
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined') throw new Error('Les Web Workers ne sont pas disponibles dans ce navigateur.');
    if (signal?.aborted) return result(executionId, 'cancelled', [], [], ['Exécution annulée.'], started);

    const frame = document.createElement('iframe');
    frame.title = 'SI-Systems isolated script runtime';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;width:1px;height:1px;left:-10px;top:-10px;opacity:0;pointer-events:none;border:0';
    const bootstrap = `(${FRAME_BOOTSTRAP.toString()})(${JSON.stringify(WORKER_SOURCE)});`;
    frame.srcdoc = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"><script>${bootstrap}<\/script>`;

    return new Promise<BrowserExecutionResult>((resolve) => {
      let done = false;
      let runtimeInitialized = false;
      let timeoutHandle = 0;
      const finish = (value: BrowserExecutionResult) => {
        if (done) return;
        done = true;
        window.clearTimeout(timeoutHandle);
        window.removeEventListener('message', onMessage);
        signal?.removeEventListener('abort', onAbort);
        frame.remove();
        resolve({ ...value, elapsedMs: Math.round(performance.now() - started) });
      };
      const onAbort = () => {
        frame.contentWindow?.postMessage({ channel: 'si-systems-host', type: 'cancel', executionId }, '*');
        finish(result(executionId, 'cancelled', [], [], ['Exécution annulée par l’utilisateur.'], started));
      };
      const onMessage = (event: MessageEvent) => {
        if (event.source !== frame.contentWindow || event.data?.channel !== 'si-systems-sandbox') return;
        if (event.data.type === 'ready') {
          runtimeInitialized = true;
          frame.contentWindow?.postMessage({ channel: 'si-systems-host', type: 'run', executionId, source }, '*');
          return;
        }
        if (event.data.executionId !== executionId) return;
        if (event.data.type === 'cancelled') { finish(result(executionId, 'cancelled', [], [], ['Exécution annulée.'], started, runtimeInitialized)); return; }
        if (event.data.type !== 'result') return;
        if (!event.data.ok) { finish(result(executionId, 'failed', [], safeLogs(event.data.logs), [String(event.data.diagnostic || 'Erreur d’exécution.')], started, runtimeInitialized)); return; }
        try {
          if (!Array.isArray(event.data.commands) || event.data.commands.length > 500) throw new Error('Réponse runtime invalide ou trop volumineuse.');
          const commands = event.data.commands.map((command: unknown, index: number) => {
            if (!command || typeof command !== 'object' || Array.isArray(command)) throw new Error(`Runtime command ${index + 1} is not an object.`);
            return SceneCommandSchema.parse({
              ...(command as Record<string, unknown>),
              protocolVersion: 1,
              projectId,
              sceneId,
              executionId,
              operationId: `${executionId}:${index + 1}`,
            });
          });
          finish(result(executionId, 'completed', commands, safeLogs(event.data.logs), [], started, runtimeInitialized));
        } catch (error) {
          finish(result(executionId, 'failed', [], safeLogs(event.data.logs), [error instanceof Error ? error.message : 'Invalid scene command.'], started, runtimeInitialized));
        }
      };
      if (!projectId || !sceneId) { finish(result(executionId, 'failed', [], [], ['Project/scene context is required.'], started)); return; }
      window.addEventListener('message', onMessage);
      signal?.addEventListener('abort', onAbort, { once: true });
      timeoutHandle = window.setTimeout(() => {
        frame.contentWindow?.postMessage({ channel: 'si-systems-host', type: 'cancel', executionId }, '*');
        finish(result(executionId, 'timeout', [], [], [`Délai d’exécution dépassé (${timeoutMs} ms).`], started, runtimeInitialized));
      }, timeoutMs);
      document.body.appendChild(frame);
    });
  }
}

function safeLogs(input: unknown): string[] { return Array.isArray(input) ? input.slice(0, 500).map((line) => String(line).slice(0, 2000)) : []; }
function result(executionId: string, status: BrowserExecutionResult['status'], commands: SceneCommand[], logs: string[], diagnostics: string[], started: number, runtimeInitialized = false): BrowserExecutionResult {
  return { executionId, status, commands, logs, diagnostics, elapsedMs: Math.round(performance.now() - started), runtimeInitialized };
}
