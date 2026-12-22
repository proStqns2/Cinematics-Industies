import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createExpressApp } from '../src/server/expressServer.mjs';
import {
  ISO_20_JOINTS,
  computeHyperstatism,
  solveKinematicLoop,
  computeVarignonTransport,
  validateSysmlBundle,
  auditSystemDesign,
} from '../src/server/expressCore.mjs';

describe('SI-Studio V6 Pure Server Kernel', () => {
  test('ISO 3952 catalog exposes exactly 20 distinct normalized joints', () => {
    assert.equal(ISO_20_JOINTS.length, 20);
    const unique = new Set(ISO_20_JOINTS.map((j) => j.type));
    assert.equal(unique.size, 20);
    for (const j of ISO_20_JOINTS) {
      assert.equal(j.ddl + j.ns, 6, `Joint ${j.type} must satisfy ddl + ns = 6`);
    }
  });

  test('computeHyperstatism balances h = m + Ns - Es = m + 6γ - Nc for reference topologies', () => {
    // 4-bar with 4 spatial pivots: N=4, L=4, γ=1, Ic=4, m=1 => h = 1 - 4 + 6 = 3
    const r = computeHyperstatism({
      N: 4,
      L: 4,
      mu: 1,
      mi: 0,
      joints: [
        { type: 'pivot' },
        { type: 'pivot' },
        { type: 'pivot' },
        { type: 'pivot' },
      ],
    });
    assert.equal(r.gamma, 1);
    assert.equal(r.Ic, 4);
    assert.equal(r.Ns, 20);
    assert.equal(r.Es, 18);
    assert.equal(r.h, 3);
    assert.equal(r.h, r.m + r.Ns - r.Es);
    assert.equal(r.h, r.m + 6 * r.gamma - r.Ic);
    assert.equal(r.status, 'hyperstatique_modere');
    assert.equal(r.chainType, 'chaine_fermee_simple');

    // Planar 4-bar: N=4, L=4, γ=1, Ic=4, m=1, dim=3 => h = 1 - 4 + 3 = 0 (isostatique!)
    const planar = computeHyperstatism({
      N: 4,
      L: 4,
      mu: 1,
      mi: 0,
      mode: 'planar',
      joints: [{ type: 'pivot' }, { type: 'pivot' }, { type: 'pivot' }, { type: 'pivot' }],
    });
    assert.equal(planar.h, 0);
    assert.equal(planar.status, 'isostatique');

    const cases = [
      {
        label: 'pivot seul', N: 2, L: 1, mu: 1, mi: 0,
        joints: [{ type: 'pivot' }], expected: { gamma: 0, Ns: 5, Es: 6, h: 0 },
      },
      {
        label: 'arbre rotule + linéaire annulaire', N: 3, L: 2, mu: 7, mi: 0,
        joints: [{ type: 'rotule' }, { type: 'lineaire_annulaire' }],
        expected: { gamma: 0, Ns: 5, Es: 12, h: 0 },
      },
      {
        label: 'quadrilatère articulé spatial 4R', N: 4, L: 4, mu: 1, mi: 0,
        joints: Array.from({ length: 4 }, () => ({ type: 'pivot' })),
        expected: { gamma: 1, Ns: 20, Es: 18, h: 3 },
      },
      {
        label: 'bielle-manivelle plane idéalisée : 3 pivots parallèles + glissière perpendiculaire', N: 4, L: 4, mu: 1, mi: 0,
        joints: [{ type: 'pivot' }, { type: 'pivot' }, { type: 'pivot' }, { type: 'glissiere' }],
        expected: { gamma: 1, Ns: 20, Es: 18, h: 3 },
      },
      {
        label: 'chaîne spatiale distincte avec rotule et pivot glissant', N: 4, L: 4, mu: 1, mi: 0,
        joints: [{ type: 'pivot' }, { type: 'rotule' }, { type: 'pivot' }, { type: 'pivot_glissant' }],
        expected: { gamma: 1, Ns: 17, Es: 18, h: 0 },
      },
    ];
    for (const fixture of cases) {
      const result = computeHyperstatism(fixture);
      assert.deepEqual(
        { gamma: result.gamma, Ns: result.Ns, Es: result.Es, h: result.h },
        fixture.expected,
        fixture.label,
      );
      assert.equal(result.h, result.m + result.Ns - result.Es, `${fixture.label}: constraint-count form`);
      assert.equal(result.h, result.m + 6 * result.gamma - result.Ic, `${fixture.label}: mobility form`);
    }
  });

  test('solveKinematicLoop closes planar 4-bar and slider-crank to machine precision', () => {
    const fourBar = solveKinematicLoop({ kind: 'four_bar', a: 140, b: 50, c: 130, d: 95, thetaDeg: 42 });
    assert.equal(fourBar.ok, true);
    assert.ok(fourBar.residual < 1e-8);
    assert.equal(fourBar.grashof, true);

    const sc = solveKinematicLoop({ kind: 'slider_crank', r: 40, l: 120, thetaDeg: 90, omega: 10 });
    assert.equal(sc.ok, true);
    assert.ok(sc.residual < 1e-12);
    assert.ok(Math.abs(sc.xPiston - Math.sqrt(120 * 120 - 40 * 40)) < 1e-3);
  });

  test('computeVarignonTransport computes exact M_P = M_A + PA ∧ R', () => {
    // A=(0,0,0), P=(1000,0,0) mm => PA=(-1,0,0) m; F=(0,10,0) N; M_A=(0,0,0) => M_P=(0,0,-10) N·m
    const v = computeVarignonTransport({
      A: [0, 0, 0],
      P: [1000, 0, 0],
      R: [0, 10, 0],
      Ma: [0, 0, 0],
      units: 'mm',
    });
    assert.deepEqual(v.Mp, [0, 0, -10]);
    assert.equal(v.automoment, 0);
  });

  test('validateSysmlBundle scores a full 7-diagram bundle at 100', () => {
    const rep = validateSysmlBundle({
      requirements: [{ id: 'REQ-1', satisfiedBy: ['BLK-1'] }],
      bddBlocks: [{ id: 'BLK-0' }, { id: 'BLK-1' }],
      ibdFlows: [{ id: 'F1' }],
      stm: { states: [{ id: 's1' }, { id: 's2' }], transitions: [{ id: 't1' }] },
      seq: { lifelines: [{ id: 'l1' }], messages: [{ id: 'm1' }] },
      uc: { actors: [{ id: 'a1' }], useCases: [{ id: 'u1' }] },
      act: { nodes: [{ id: 'n1' }, { id: 'n2' }] },
    });
    assert.equal(rep.valid, true);
    assert.equal(rep.coveredDiagrams, 7);
    assert.equal(rep.score, 100);
  });

  test('auditSystemDesign flags single-replica SPOF nodes', () => {
    const rep = auditSystemDesign({
      nodes: [
        { id: 'n1', kind: 'api', replicas: 1 },
        { id: 'n2', kind: 'db_sql', replicas: 2 },
      ],
      edges: [{ from: 'n1', to: 'n2' }],
    });
    assert.deepEqual(rep.spofIds, ['n1']);
    assert.ok(rep.findings.some((f) => f.code === 'SPOF'));
    assert.ok(rep.findings.some((f) => f.code === 'NO_CACHE'));
  });
});

describe('SI-Studio V6 Express 5 HTTP Server', () => {
  let server;
  let baseUrl;

  before(async () => {
    const app = createExpressApp({ persistFile: null, serveStatic: false });
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  test('GET /api/v1/health returns ok + express@5 metadata', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('x-request-id'));
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.framework, 'express@5');
    assert.equal(body.isoJointCount, 20);
    assert.equal(body.sysmlDiagrams.length, 7);
    assert.ok(Array.isArray(body.llmProviders));
    assert.equal(body.totalProviders, 18);
    assert.equal(body.configuredProviderCount, body.llmProviders.filter((provider) => provider.keyPresent).length);
    assert.ok(body.llmProviders.every((provider) => typeof provider.keyPresent === 'boolean' && typeof provider.lastStatus === 'string'));
    assert.ok(!JSON.stringify(body.llmProviders).includes('API_KEY='));
    assert.match(body.rateLimiterScope, /non partagé/);
  });

  test('GET /api/v1/pyspark/health never reports the browser simulator as an active Spark session', async () => {
    const previous = process.env.PYSPARK_ENGINE_URL;
    delete process.env.PYSPARK_ENGINE_URL;
    try {
      const res = await fetch(`${baseUrl}/api/v1/pyspark/health`);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.configured, false);
      assert.equal(body.active, false);
      assert.equal(body.engine, 'browser-typescript-simulator');
      assert.match(body.message, /pas Apache PySpark/);
    } finally {
      if (previous === undefined) delete process.env.PYSPARK_ENGINE_URL;
      else process.env.PYSPARK_ENGINE_URL = previous;
    }
  });

  test('GET /api/v1/catalog/joints returns 20 ISO 3952 joints', async () => {
    const res = await fetch(`${baseUrl}/api/v1/catalog/joints`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.count, 20);
  });

  test('POST /api/v1/solve/hyperstatism computes exact result & rejects invalid payload', async () => {
    const ok = await fetch(`${baseUrl}/api/v1/solve/hyperstatism`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ N: 3, L: 2, mu: 2, mi: 0, joints: [{ type: 'pivot' }, { type: 'glissiere' }] }),
    });
    assert.equal(ok.status, 200);
    const data = await ok.json();
    assert.equal(data.gamma, 0);
    assert.equal(data.h, 0);

    const bad = await fetch(`${baseUrl}/api/v1/solve/hyperstatism`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ N: -5 }),
    });
    assert.equal(bad.status, 400);
  });

  test('POST /api/v1/solve/loop & /solve/varignon & /sysml/validate & /system-design/audit', async () => {
    const loopRes = await fetch(`${baseUrl}/api/v1/solve/loop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'four_bar', a: 140, b: 50, c: 130, d: 95, thetaDeg: 30 }),
    });
    assert.equal(loopRes.status, 200);
    assert.equal((await loopRes.json()).ok, true);

    const varRes = await fetch(`${baseUrl}/api/v1/solve/varignon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ A: [0, 0, 0], P: [0, 500, 0], R: [20, 0, 0], Ma: [0, 0, 0], units: 'mm' }),
    });
    assert.equal(varRes.status, 200);
    assert.deepEqual((await varRes.json()).Mp, [0, 0, 10]);

    const sysRes = await fetch(`${baseUrl}/api/v1/sysml/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requirements: [{ id: 'R1', satisfiedBy: ['B1'] }], bddBlocks: [{ id: 'B0' }, { id: 'B1' }] }),
    });
    assert.equal(sysRes.status, 200);
    assert.equal((await sysRes.json()).valid, true);

    const sdRes = await fetch(`${baseUrl}/api/v1/system-design/audit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodes: [{ id: 'gw', kind: 'api', replicas: 2 }], edges: [] }),
    });
    assert.equal(sdRes.status, 200);
    assert.deepEqual((await sdRes.json()).spofIds, []);
  });

  test('POST /api/v1/spark/vision-to-schema falls back cleanly without server key', async () => {
    const res = await fetch(`${baseUrl}/api/v1/spark/vision-to-schema`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Réducteur à engrenage et poulie-courroie' }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.ok(body.hintPrompt.includes('engrenage'));
  });

  test('Projects CRUD lifecycle (create, list, get, delete)', async () => {
    const c = await fetch(`${baseUrl}/api/v1/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'test-crank', name: 'Bielle V6', payload: { N: 4, L: 4 } }),
    });
    assert.equal(c.status, 201);

    const g = await fetch(`${baseUrl}/api/v1/projects/test-crank`);
    assert.equal(g.status, 200);
    assert.equal((await g.json()).project.name, 'Bielle V6');

    const d = await fetch(`${baseUrl}/api/v1/projects/test-crank`, { method: 'DELETE' });
    assert.equal(d.status, 200);

    const missing = await fetch(`${baseUrl}/api/v1/projects/test-crank`);
    assert.equal(missing.status, 404);
  });
});
