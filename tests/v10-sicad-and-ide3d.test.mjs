import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createExpressApp } from '../src/server/expressServer.mjs';
import {
  analyzeCadAssemblyServer,
  generateBuild123dPython,
  generateCadQueryPython,
  generateOpenScadText,
  generateStepAp214Text,
  validateExternalRunnerUrl,
} from '../src/server/routes/premiumCadIdeRouter.mjs';
import { buildGeminiContents } from '../src/server/llmProviderGateway.mjs';

const ROOT = process.cwd();

async function withServer(app, fn) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const SAMPLE_PARTS = [
  {
    id: 'p1',
    name: 'Platine S0',
    kind: 'chamfer_block',
    materialId: 'steel_s235',
    densityKgM3: 7850,
    visible: true,
    suppressed: false,
    position: [0, 6, 0],
    rotationDeg: [0, 0, 0],
    dimensions: { width: 100, height: 12, depth: 80, radius: 20, innerRadius: 6, teeth: 20, moduleMm: 2, chamferMm: 2, boltCount: 4 },
  },
  {
    id: 'p2',
    name: 'Pignon Z18',
    kind: 'spur_gear',
    materialId: 'alu_6061',
    densityKgM3: 2700,
    visible: true,
    suppressed: false,
    position: [0, 8, 0], // deliberately overlaps p1 in Y to test AABB interference
    rotationDeg: [0, 0, 0],
    dimensions: { width: 45, height: 16, depth: 45, radius: 22.5, innerRadius: 6, teeth: 18, moduleMm: 2.5, chamferMm: 1, boltCount: 0 },
  },
];

const SAMPLE_MATES = [
  { id: 'm1', name: 'Pivot L1', type: 'iso_pivot', partA: 'p1', partB: 'p2', value: 0, dof: 1 },
];

test('V10-1: GET /api/v1/premium/status reports honest runtime capabilities & fallbacks', async () => {
  const app = createExpressApp({ storeFile: path.join(ROOT, '.tmp-v10-store-1.json') });
  try {
    await withServer(app, async (base) => {
      const resp = await fetch(`${base}/api/v1/premium/status`);
      assert.equal(resp.status, 200);
      const data = await resp.json();
      assert.equal(data.ok, true);
      assert.equal(data.service, 'si-studio-premium-v10');
      assert.equal(typeof data.modules.idePro3d.dotnetRunnerConfigured, 'boolean');
      assert.equal(data.modules.idePro3d.csharpFallbackActive, true);
      assert.equal(typeof data.modules.rustWasmKernel.remoteAxumConfigured, 'boolean');
      assert.equal(data.modules.rustWasmKernel.fallback, 'comlink-ts-worker');
      assert.equal(typeof data.modules.phoenixLive.configured, 'boolean');
      assert.equal(typeof data.modules.temporal.configured, 'boolean');
    });
  } finally {
    fs.rmSync(path.join(ROOT, '.tmp-v10-store-1.json'), { force: true });
  }
});

test('V10-2: analyzeCadAssemblyServer computes mass, CoG, inertia, Grübler 3D & detects AABB collision', () => {
  const result = analyzeCadAssemblyServer(SAMPLE_PARTS, SAMPLE_MATES);
  assert.ok(result.totalMassKg > 0.5, 'Expected realistic positive steel + alu mass');
  assert.ok(result.totalVolumeCm3 > 50, 'Expected positive volume in cm³');
  assert.equal(result.centerOfGravityMm.length, 3);
  assert.equal(result.inertiaKgMm2.length, 3);
  assert.equal(result.grubler.solids, 2);
  assert.equal(result.grubler.mates, 1);
  assert.equal(result.grubler.sumDof, 1);
  assert.ok(result.interferences.length >= 1, 'Expected overlapping AABB collision');
  assert.equal(result.interferences[0].severity, 'collision');
});

test('V10-3: POST /api/v1/si-cad/analyze rejects invalid payloads via Zod v4 (400)', async () => {
  const app = createExpressApp({ storeFile: path.join(ROOT, '.tmp-v10-store-2.json') });
  try {
    await withServer(app, async (base) => {
      const bad = await fetch(`${base}/api/v1/si-cad/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ parts: 'not-an-array' }),
      });
      assert.equal(bad.status, 400);
      const json = await bad.json();
      assert.equal(json.ok, false);
      assert.ok(Array.isArray(json.issues));
    });
  } finally {
    fs.rmSync(path.join(ROOT, '.tmp-v10-store-2.json'), { force: true });
  }
});

test('SI-CAD refuses unvalidated STEP and exposes source-code generators honestly', async () => {
  assert.throws(() => generateStepAp214Text('Reducteur Test', SAMPLE_PARTS), /désactivé.*Part 21 structurellement invalide/i);
  assert.ok(generateCadQueryPython('Reducteur Test', SAMPLE_PARTS).includes('cq.Assembly'));
  assert.ok(generateBuild123dPython('Reducteur Test', SAMPLE_PARTS).includes('from build123d import *'));
  assert.ok(generateOpenScadText('Reducteur Test', SAMPLE_PARTS).includes('cylinder('));

  const app = createExpressApp({ storeFile: path.join(ROOT, '.tmp-v10-store-3.json') });
  try {
    await withServer(app, async (base) => {
      for (const format of ['cadquery_py', 'build123d_py', 'openscad']) {
        const resp = await fetch(`${base}/api/v1/si-cad/export-step`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assemblyName: 'Reducteur Test', parts: SAMPLE_PARTS, mates: SAMPLE_MATES, format }),
        });
        assert.equal(resp.status, 200);
        const body = await resp.json();
        assert.equal(body.ok, true);
        assert.ok(body.content.length > 100);
        assert.doesNotMatch(body.content, /ISO-10303-21/);
      }
      const step = await fetch(`${base}/api/v1/si-cad/export-step`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assemblyName: 'Reducteur Test', parts: SAMPLE_PARTS, mates: SAMPLE_MATES, format: 'step_ap214' }),
      });
      assert.equal(step.status, 501);
      const body = await step.json();
      assert.equal(body.ok, false);
      assert.equal(body.code, 'STEP_EXPORT_UNAVAILABLE');
      assert.match(body.error, /B-Rep valide/);
    });
  } finally {
    fs.rmSync(path.join(ROOT, '.tmp-v10-store-3.json'), { force: true });
  }
});

test('V10-5: POST /api/v1/si-cad/copilot falls back deterministically with Zod-valid proposals', async () => {
  const app = createExpressApp({ storeFile: path.join(ROOT, '.tmp-v10-store-4.json') });
  try {
    await withServer(app, async (base) => {
      const resp = await fetch(`${base}/api/v1/si-cad/copilot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: 'Ajouter un engrenage et optimiser la masse de la platine',
          assemblyName: 'Test SI-CAD',
          parts: SAMPLE_PARTS,
          mates: SAMPLE_MATES,
        }),
      });
      assert.equal(resp.status, 200);
      const body = await resp.json();
      assert.equal(body.ok, true);
      assert.equal(body.mode, 'deterministic-fallback');
      assert.ok(Array.isArray(body.data.proposedOperations));
      assert.ok(body.data.proposedOperations.length >= 1);
      for (const op of body.data.proposedOperations) {
        assert.ok(['add_part', 'update_part', 'add_mate', 'optimize_mass', 'audit_note'].includes(op.tool));
      }
      const assembly = await fetch(`${base}/api/v1/si-cad/copilot`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Construire une machine à laver', parts: [], mates: [] }),
      });
      const assemblyBody = await assembly.json();
      assert.equal(assemblyBody.ok, true);
      assert.ok(assemblyBody.data.proposedOperations.filter((operation) => operation.tool === 'add_part').length >= 12);
      assert.ok(assemblyBody.data.proposedOperations.some((operation) => operation.tool === 'add_mate'));
      assert.ok(assemblyBody.data.assumptions.some((assumption) => assumption.includes('hypothèses')));
    });
  } finally {
    fs.rmSync(path.join(ROOT, '.tmp-v10-store-4.json'), { force: true });
  }
});

test('SI-CAD multi-key bundle forwards an OpenAI BYOK key transiently through the router', async () => {
  let authorization = '';
  const app = createExpressApp({
    env: {},
    customCopilotFetchImpl: async (_url, init) => {
      authorization = init.headers.Authorization;
      return new Response(JSON.stringify({ choices: [{ message: { content: '{\"ok\":true}' } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  await withServer(app, async (base) => {
    const response = await fetch(`${base}/api/v1/llm/route`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Provider-Keys': JSON.stringify([{ provider: 'openai', key: 'byok-openai-test' }]) },
      body: JSON.stringify({ userPrompt: 'Return JSON.', preferredProvider: 'openai', expectJson: true }),
    });
    const body = await response.json();
    assert.equal(response.status, 200, JSON.stringify(body));
    assert.equal(body.provider, 'openai');
    assert.equal(authorization, 'Bearer byok-openai-test');
    assert.doesNotMatch(JSON.stringify(body), /byok-openai-test/);
  });
});

test('V10-6: validateExternalRunnerUrl blocks SSRF metadata / private network / non-HTTP URLs', () => {
  assert.equal(validateExternalRunnerUrl('http://169.254.169.254/latest/meta-data').ok, false);
  assert.equal(validateExternalRunnerUrl('http://10.0.0.12:5000/run').ok, false);
  assert.equal(validateExternalRunnerUrl('http://192.168.1.44:8080/run').ok, false);
  assert.equal(validateExternalRunnerUrl('http://metadata.google.internal/').ok, false);
  assert.equal(validateExternalRunnerUrl('http://service.internal/run').ok, false);
  assert.equal(validateExternalRunnerUrl('http://printer.local/run').ok, false);
  assert.equal(validateExternalRunnerUrl('ftp://example.com/file').ok, false);
  assert.equal(validateExternalRunnerUrl('https://dotnet-runner.example.com/execute').ok, true);
  assert.equal(validateExternalRunnerUrl('http://127.0.0.1:5055/execute').ok, true);
});

test('V10-7: POST /api/v1/ide3d/execute-csharp returns graceful local fallback without DOTNET_RUNNER_URL', async () => {
  const app = createExpressApp({ storeFile: path.join(ROOT, '.tmp-v10-store-5.json') });
  try {
    await withServer(app, async (base) => {
      const resp = await fetch(`${base}/api/v1/ide3d/execute-csharp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: 'public class G { public void Build(MeshBuilder mb) { mb.AddBox(10,10,10,0,5,0); } }',
          params: { Width: 100 },
        }),
      });
      assert.equal(resp.status, 200);
      const body = await resp.json();
      assert.equal(body.ok, true);
      assert.equal(body.mode, 'client-transpiler-fallback');
      assert.equal(body.detectedBuilderCalls, 1);
    });
  } finally {
    fs.rmSync(path.join(ROOT, '.tmp-v10-store-5.json'), { force: true });
  }
});

test('V10-8: POST /api/v1/ide3d/copilot returns valid procedural C# templates in deterministic fallback', async () => {
  const app = createExpressApp({ storeFile: path.join(ROOT, '.tmp-v10-store-6.json') });
  try {
    await withServer(app, async (base) => {
      for (const [prompt, expectedSnippet] of [
        ['Générer un bras robotisé 3R', 'RobotArmGenerator'],
        ['Générer un ressort amortisseur', 'AddSpring'],
        ['Générer un réducteur à engrenages', 'AddGear'],
        ['Corriger les erreurs', 'Build(MeshBuilder'],
      ]) {
        const resp = await fetch(`${base}/api/v1/ide3d/copilot`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt,
            activeFile: 'Generator.cs',
            language: 'csharp',
            currentCode: 'public class X { public void Build(MeshBuilder mb) { mb.AddBox(10,10,10,0,5,0) } }',
            diagnostics: ['L1: missing ;'],
          }),
        });
        assert.equal(resp.status, 200);
        const body = await resp.json();
        assert.equal(body.ok, true);
        assert.equal(typeof body.data.updatedCode, 'string');
        assert.ok(
          body.data.updatedCode.includes(expectedSnippet),
          `Expected snippet ${expectedSnippet} for prompt "${prompt}"`
        );
      }
    });
  } finally {
    fs.rmSync(path.join(ROOT, '.tmp-v10-store-6.json'), { force: true });
  }
});

test('V10-9: Optional Rust/Wasm crate files exist & remain syntactically structured', () => {
  const cargo = fs.readFileSync(path.join(ROOT, 'wasm/si_cad_kernel/Cargo.toml'), 'utf8');
  const libRs = fs.readFileSync(path.join(ROOT, 'wasm/si_cad_kernel/src/lib.rs'), 'utf8');
  assert.ok(cargo.includes('wasm-bindgen'));
  assert.ok(cargo.includes('cdylib'));
  assert.ok(libRs.includes('pub fn compute_grubler_3d'));
  assert.ok(libRs.includes('pub fn detect_aabb_interferences_json'));
});

test('V10-10: Strict security check — zero eval(), zero new Function(), zero VITE_GEMINI_API_KEY in all V10 modules', () => {
  const filesToCheck = [
    'src/premium/shared/effectPipeline.ts',
    'src/premium/shared/wasmKernelBridge.ts',
    'src/premium/si-cad/siCadSchema.ts',
    'src/premium/si-cad/cadMetricsClient.ts',
    'src/premium/si-cad/rapierPhysicsAdapter.ts',
    'src/premium/si-cad/cadGeometryBuilder.ts',
    'src/premium/si-cad/SiCadViewport3D.tsx',
    'src/premium/si-cad/SiCadConstraintGraph.tsx',
    'src/premium/si-cad/SiCadStudio.tsx',
    'src/premium/ide-pro-3d/ideProSchema.ts',
    'src/premium/ide-pro-3d/csharpMeshTranspiler.ts',
    'src/premium/ide-pro-3d/IdeCodeEditor.tsx',
    'src/premium/ide-pro-3d/IdeViewport3D.tsx',
    'src/premium/ide-pro-3d/IdePro3DStudio.tsx',
    'src/workers/cadMetrics.worker.ts',
    'src/live/phoenixLiveAdapter.ts',
    'src/server/routes/premiumCadIdeRouter.mjs',
  ];

  for (const rel of filesToCheck) {
    const abs = path.join(ROOT, rel);
    assert.ok(fs.existsSync(abs), `Missing V10 file: ${rel}`);
    const content = fs.readFileSync(abs, 'utf8');
    // Strip JS/TS block and line comments before checking executable calls
    const codeOnly = content
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    assert.equal(/\beval\s*\(/.test(codeOnly), false, `Forbidden eval() in ${rel}`);
    assert.equal(/\bnew\s+Function\s*\(/.test(codeOnly), false, `Forbidden new Function() in ${rel}`);
    assert.equal(content.includes('VITE_GEMINI_API_KEY'), false, `Forbidden VITE_GEMINI_API_KEY in ${rel}`);
    assert.equal(content.includes('NEXT_PUBLIC_GEMINI'), false, `Forbidden NEXT_PUBLIC_GEMINI in ${rel}`);
  }
});

test('V10-12: POST /api/v1/si-cad/copilot live mocked LLM response is Zod-validated cleanly', async () => {
  const mockFetch = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => 'application/json' },
    body: null,
    text: async () =>
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                summary: 'Ajout d’une bride percée ISO Ø88 proposée.',
                confirmedFacts: ['2 pièces actives'],
                assumptions: ['Acier S235'],
                warnings: ['Contrôle heuristique (non certifié FEA).'],
                proposedOperations: [
                  {
                    id: 'op-1',
                    tool: 'add_part',
                    title: 'Ajouter Bride Ø88',
                    rationale: 'Rigidification du palier',
                    payload: { kind: 'flange_ring', name: 'Bride_ISO', materialId: 'alu_6061' },
                  },
                ],
              }),
            },
          },
        ],
      }),
  });
  const app = createExpressApp({
    storeFile: path.join(ROOT, '.tmp-v10-store-8.json'),
    customCopilotFetchImpl: mockFetch,
  });
  try {
    await withServer(app, async (base) => {
      const resp = await fetch(`${base}/api/v1/si-cad/copilot`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-groq-key': 'gsk_fake_test_key_never_logged',
        },
        body: JSON.stringify({
          prompt: 'Ajouter une bride percée Ø88',
          assemblyName: 'Test Live',
          parts: SAMPLE_PARTS,
          mates: SAMPLE_MATES,
          providerPreference: 'groq',
        }),
      });
      assert.equal(resp.status, 200);
      const rawText = await resp.text();
      assert.equal(rawText.includes('gsk_fake_test_key_never_logged'), false, 'Secret must never echo back');
      const body = JSON.parse(rawText);
      assert.equal(body.ok, true);
      assert.equal(body.mode, 'live-ai');
      assert.equal(body.data.proposedOperations[0].tool, 'add_part');
    });
  } finally {
    fs.rmSync(path.join(ROOT, '.tmp-v10-store-8.json'), { force: true });
  }
});

test('V10-14: Gemini SDK content includes validated inline image bytes', () => {
  assert.equal(buildGeminiContents('Texte sans image'), 'Texte sans image');
  assert.deepEqual(
    buildGeminiContents('Lis ce croquis', 'data:image/png;base64,aGVsbG8='),
    [{ role: 'user', parts: [
      { text: 'Lis ce croquis' },
      { inlineData: { mimeType: 'image/png', data: 'aGVsbG8=' } },
    ] }],
  );
  assert.throws(() => buildGeminiContents('Texte', 'https://example.test/image.png'), /Image Gemini invalide/);
});

test('V10-13: SI-CAD vision image is forwarded only to a configured vision-capable provider', async () => {
  let routedRequest;
  let mockCallCount = 0;
  const mockCopilot = async (request) => {
    mockCallCount += 1;
    routedRequest = request;
    return JSON.stringify({
      summary: 'Image reçue et analysée.',
      confirmedFacts: ['Un croquis est joint.'],
      assumptions: [],
      warnings: [],
      proposedOperations: [],
    });
  };
  const app = createExpressApp({
    storeFile: path.join(ROOT, '.tmp-v10-store-9.json'),
    customCopilotFetchImpl: mockCopilot,
  });
  try {
    await withServer(app, async (base) => {
      const resp = await fetch(`${base}/api/v1/si-cad/copilot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-gemini-key': 'test-only-key' },
        body: JSON.stringify({
          prompt: 'Décrire ce croquis',
          assemblyName: 'Vision test',
          parts: [],
          mates: [],
          imageBase64: 'aGVsbG8=',
          imageMimeType: 'image/png',
        }),
      });
      assert.equal(resp.status, 200);
      const body = await resp.json();
      assert.equal(body.mode, 'live-ai');
      assert.equal(routedRequest.provider, 'gemini');
      assert.equal(routedRequest.imageDataUrl, 'data:image/png;base64,aGVsbG8=');

      const mismatchedImage = await fetch(`${base}/api/v1/si-cad/copilot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Image sans MIME', imageBase64: 'aGVsbG8=' }),
      });
      assert.equal(mismatchedImage.status, 400);

      const callsBeforeTextOnlyProvider = mockCallCount;
      const textOnly = await fetch(`${base}/api/v1/si-cad/copilot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-groq-key': 'test-only-groq-key' },
        body: JSON.stringify({
          prompt: 'Décrire ce croquis',
          assemblyName: 'Vision sans fournisseur adapté',
          parts: [],
          mates: [],
          imageBase64: 'aGVsbG8=',
          imageMimeType: 'image/png',
          providerPreference: 'groq',
        }),
      });
      assert.equal(textOnly.status, 200);
      const fallback = await textOnly.json();
      assert.equal(fallback.mode, 'deterministic-fallback');
      assert.match(fallback.warning, /prise en charge de l’image/i);
      assert.equal(mockCallCount, callsBeforeTextOnlyProvider, 'Image must not be passed to a text-only provider');
    });
  } finally {
    fs.rmSync(path.join(ROOT, '.tmp-v10-store-9.json'), { force: true });
  }
});

test('V10-11: Existing V9/V8/V6 routes remain unaffected alongside V10 mounts', async () => {
  const app = createExpressApp({ storeFile: path.join(ROOT, '.tmp-v10-store-7.json') });
  try {
    await withServer(app, async (base) => {
      const h = await fetch(`${base}/api/v1/health`);
      assert.equal(h.status, 200);
      const hj = await h.json();
      assert.equal(hj.ok, true);
      assert.equal(hj.isoJointCount, 20);

      const llm = await fetch(`${base}/api/v1/llm/providers`);
      assert.equal(llm.status, 200);
      const lj = await llm.json();
      assert.equal(lj.totalProviders, 16);
    });
  } finally {
    fs.rmSync(path.join(ROOT, '.tmp-v10-store-7.json'), { force: true });
  }
});

test('IDE Pro 3D documents its bounded C# subset and compiles every shipped sample', async () => {
  const { ALL_IDE_CSHARP_TEMPLATES } = await import('../src/premium/ide-pro-3d/ideProSchema.ts');
  const { transpileAndExecuteCsharp } = await import('../src/premium/ide-pro-3d/csharpMeshTranspiler.ts');
  assert.ok(ALL_IDE_CSHARP_TEMPLATES.length >= 12, 'at least twelve executable samples are required');
  for (const template of ALL_IDE_CSHARP_TEMPLATES) {
    const output = transpileAndExecuteCsharp(template.code, {});
    assert.equal(output.ok, true, `${template.id}: ${output.diagnostics.map((d) => d.message).join('; ')}`);
    assert.ok(output.commands.length > 0, `${template.id} must emit mesh commands`);
  }

  const broken = transpileAndExecuteCsharp(
    'public class X {\n    public void Build(MeshBuilder mb) {\n        mb.AddNotReal(1);\n    }\n}',
    {},
  );
  assert.equal(broken.diagnostics[0].line, 3);
  assert.equal(broken.diagnostics[0].column, 9);
  assert.match(broken.diagnostics[0].message, /MeshBuilder inconnue/);
  const docs = fs.readFileSync(path.join(ROOT, 'docs/ide-pro-3d-language-subset.md'), 'utf8');
  assert.match(docs, /2 000 itérations/);
  assert.match(docs, /450 primitives/);
});
