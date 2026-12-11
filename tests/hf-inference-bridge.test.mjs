import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { createExpressApp } from '../src/server/expressServer.mjs';

async function withServer(app, run) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  try { await run(`http://127.0.0.1:${port}`); }
  finally { await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
}

test('HF whoami tests the official identity endpoint using a transient/server token without returning it', async () => {
  let authorization = '';
  const app = createExpressApp({
    env: { HF_TOKEN: 'server-only-test-token', SI_SPARK_AI_RPM: '100' },
    customCopilotFetchImpl: async (_url, init) => {
      authorization = init.headers.Authorization;
      return new Response(JSON.stringify({ name: 'test-engineer', type: 'user' }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  await withServer(app, async (origin) => {
    const response = await fetch(`${origin}/api/v1/hf/whoami`, { method: 'POST' });
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.status, 'ACTIVE');
    assert.equal(payload.username, 'test-engineer');
    assert.equal(authorization, 'Bearer server-only-test-token');
    assert.doesNotMatch(JSON.stringify(payload), /server-only-test-token/);
  });
});

test('HF gateway returns an honest unavailable response when the GPU worker is not configured', async () => {
  let called = false;
  const app = createExpressApp({ env: {}, customCopilotFetchImpl: async () => { called = true; throw new Error('must not call'); } });
  await withServer(app, async (origin) => {
    const status = await (await fetch(`${origin}/api/v1/hf/status`)).json();
    assert.equal(status.worker.configured, false);
    const response = await fetch(`${origin}/api/v1/hf/graphpfn`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ taskType: 'binclass', nodes: [{ id: 'a', features: [1] }, { id: 'b', features: [0] }], edges: [{ source: 'a', target: 'b' }], targets: [0, 1], trainIndices: [0, 1] }),
    });
    const payload = await response.json();
    assert.equal(response.status, 503);
    assert.match(payload.error, /n’a été simulée/);
    assert.equal(called, false);
  });
});

test('GraphPFN requests are schema-validated and forwarded only to the configured worker', async () => {
  let forwarded;
  const app = createExpressApp({
    env: { HF_GPU_WORKER_URL: 'https://gpu-worker.example/', HF_GPU_WORKER_TOKEN: 'worker-secret', SI_SPARK_AI_RPM: '100' },
    customCopilotFetchImpl: async (url, init) => {
      forwarded = { url: String(url), headers: init.headers, body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ ok: true, engine: 'GraphPFN', predictions: [0.1, 0.9] }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  await withServer(app, async (origin) => {
    const body = { taskType: 'binclass', nodes: [{ id: 'a', features: [1, 0] }, { id: 'b', features: [0, 1] }], edges: [{ source: 'a', target: 'b' }], targets: [0, 1], trainIndices: [0, 1] };
    const response = await fetch(`${origin}/api/v1/hf/graphpfn`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-hf-token': 'user-hf-token' }, body: JSON.stringify(body),
    });
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.provider, 'HF GPU worker');
    assert.equal(forwarded.url, 'https://gpu-worker.example/graphpfn');
    assert.equal(forwarded.headers.Authorization, 'Bearer worker-secret');
    assert.equal(forwarded.headers['X-HF-Token'], 'user-hf-token');
    assert.deepEqual(forwarded.body, body);
    assert.doesNotMatch(JSON.stringify(payload), /user-hf-token|worker-secret/);
  });
});

test('Malformed engineering graph requests are rejected before the worker is called', async () => {
  let called = false;
  const app = createExpressApp({
    env: { HF_GPU_WORKER_URL: 'https://gpu-worker.example', HF_GPU_WORKER_TOKEN: 'worker-secret' },
    customCopilotFetchImpl: async () => { called = true; return new Response('{}', { headers: { 'content-type': 'application/json' } }); },
  });
  await withServer(app, async (origin) => {
    const response = await fetch(`${origin}/api/v1/hf/graphpfn`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ taskType: 'binclass', nodes: [{ id: 'a', features: [1] }, { id: 'b', features: [1, 2] }], edges: [], targets: [0, 1], trainIndices: [0, 1] }),
    });
    assert.equal(response.status, 400);
    assert.equal(called, false);
  });
});

test('TRELLIS and WorldDiT endpoints never claim a local substitute when their worker is absent', async () => {
  const app = createExpressApp({ env: {}, customCopilotFetchImpl: async () => { throw new Error('must not call'); } });
  await withServer(app, async (origin) => {
    const requests = [
      ['/api/v1/hf/trellis', { prompt: 'gear housing' }],
      ['/api/v1/hf/worlddit', { observationImages: ['data:image/png;base64,aGVsbG8='], robotJointState: [0, 0, 0, 0, 0, 0, 0], languageInstruction: 'Inspect assembly' }],
    ];
    for (const [path, body] of requests) {
      const response = await fetch(`${origin}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const payload = await response.json();
      assert.equal(response.status, 503);
      assert.equal(payload.ok, false);
      assert.match(payload.error, /n’a été simulée/);
    }
  });
});

test('HF configuration UI uses the encrypted vault and exposes model references without fake predictions', () => {
  const vault = fs.readFileSync('src/components/spark/FreeLlmRouterPanel.tsx', 'utf8');
  assert.match(vault, /Vérifier identité/);
  assert.match(vault, /api\/v1\/hf\/whoami/);
  assert.match(vault, /buildTransientProviderHeaders/);
  const graphUi = fs.readFileSync('src/components/graph/GraphPFNPanel.tsx', 'utf8');
  assert.match(graphUi, /https:\/\/github\.com\/yandex-research\/graphpfn/);
  assert.match(graphUi, /git@github\.com:yandex-research\/graphpfn\.git/);
  assert.match(graphUi, /sans modèle IA ni inférence GraphPFN/);
  const worker = fs.readFileSync('services/hf-ai-engine/main.py', 'utf8');
  assert.match(worker, /predict_icl\(dataset=dataset, device=device\)/);
  assert.match(worker, /no 3D result was fabricated|no action trajectory was fabricated/);
  const roboticsUi = fs.readFileSync('src/premium/robotics/WorldDiTRoboticsStudio.tsx', 'utf8');
  assert.match(roboticsUi, /worldditInference: false/);
  assert.match(roboticsUi, /aucune inférence WorldDiT, connexion robot ou exécution réelle/);
  const scanUi = fs.readFileSync('src/components/kinematics/MecaScanStudio.tsx', 'utf8');
  assert.match(scanUi, /image sert uniquement de référence visuelle; elle n’est pas interprétée/);
  const scanEngine = fs.readFileSync('src/core/kinematics/MecaScanEngine.ts', 'utf8');
  assert.match(scanEngine, /mobilité et hyperstatisme ne sont pas calculés/);
});
