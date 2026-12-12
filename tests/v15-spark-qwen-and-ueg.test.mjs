import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const ROOT = process.cwd();
const CACHE_DIR = path.join(ROOT, '.cache', `v15-qwen-${Date.now()}`);
let busModule;
let llmGateway;

before(async () => {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const outfile = path.join(CACHE_DIR, 'engineeringEventBus.mjs');
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'src/core/ueg/engineeringEventBus.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile,
    external: ['zod'],
    logLevel: 'silent',
  });
  [busModule, llmGateway] = await Promise.all([
    import(pathToFileURL(outfile).href),
    import(pathToFileURL(path.join(ROOT, 'src/server/llmProviderGateway.mjs')).href),
  ]);
});

after(() => fs.rmSync(CACHE_DIR, { recursive: true, force: true }));

test('UEG bus validates domain events and computes cycle-safe downstream invalidation', () => {
  const bus = busModule.createEngineeringEventBus();
  const received = [];
  bus.subscribe((event) => received.push(event));
  bus.registerDependency('solid:S1', 'joint:J1');
  bus.registerDependency('joint:J1', 'req:R1');
  bus.registerDependency('req:R1', 'solid:S1');
  const result = bus.publish({
    projectId: 'project-v15', revision: 4, domains: ['kinematics', 'sysml'],
    changedIds: ['solid:S1'], reason: 'test event',
  });
  assert.equal(result.ok, true);
  assert.equal(received.length, 1);
  assert.equal(received[0].timestamp.length > 0, true);
  assert.deepEqual([...bus.invalidateFrom(['solid:S1'])].sort(), ['joint:J1', 'req:R1', 'solid:S1']);
  assert.equal(bus.publish({ projectId: '', revision: -1, domains: [] }).ok, false);
});

test('Qwen structured engine, image transport and local no-key policy are present', () => {
  const source = fs.readFileSync(path.join(ROOT, 'src/engines/ai/qwenSparkEngine.ts'), 'utf8');
  assert.match(source, /SparkEnvelopeSchema/);
  assert.match(source, /SparkMechanismDataSchema/);
  assert.match(source, /SparkSystemDesignDataSchema/);
  assert.match(source, /buildTransientProviderHeaders/);
  assert.match(source, /preferredProvider: cfg.provider/);
  assert.match(source, /onStage/);
  assert.match(source, /requestRepair|repair/i);
  assert.match(source, /imageDataUrl/);
  assert.doesNotMatch(source, /sk-arena-|AIza[\w-]{20,}/);
  const ui = fs.readFileSync(path.join(ROOT, 'src/spark/SiSparkPromptWorkbench.tsx'), 'utf8');
  assert.match(ui, /Appliquer à l’Atelier/);
  assert.match(ui, /JSON \/ Code/);
  assert.match(ui, /Schéma cinématique ISO/);
  assert.match(ui, /Graphe des liaisons/);
  assert.match(ui, /Moteur IA actif/);
  assert.match(ui, /Résultat JSON validé par/);
  assert.match(ui, /generationTimeout/);
  assert.match(ui, /const imageModel = model === 'gemini'/);
  assert.match(ui, /Génération locale déterministe/);
  const cli = fs.readFileSync(path.join(ROOT, 'src/components/TelemetryConsole.tsx'), 'utf8');
  assert.match(cli, /naturalRequest/);
  assert.match(cli, /onRunSparkPrompt\(normalized\)/);
  const workshop = fs.readFileSync(path.join(ROOT, 'src/components/workshops/CinematicsSparkWorkshop.tsx'), 'utf8');
  assert.match(workshop, /Outils SI-Spark supplémentaires/);
});

test('OpenRouter image payload goes through the server gateway and remains OpenAI-compatible', async () => {
  let requestBody;
  const result = await llmGateway.routeLlmCompletion({
    systemInstruction: 'JSON only', userPrompt: 'Read drawing', expectJson: true,
    preferredProvider: 'openrouter', preferredModel: 'qwen/qwen2.5-vl-72b-instruct:free',
    imageDataUrl: 'data:image/png;base64,aGVsbG8=',
    env: { OPENROUTER_API_KEY: 'test-server-key' },
    customFetchImpl: async (_url, init) => {
      requestBody = JSON.parse(init.body);
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), { status: 200 });
    },
  });
  assert.equal(result.ok, true);
  assert.equal(requestBody.messages[1].content[1].image_url.url, 'data:image/png;base64,aGVsbG8=');
});

test('OpenAI can be selected through the server-side router with a transient BYOK key', async () => {
  let requestUrl = '';
  let authorization = '';
  const result = await llmGateway.routeLlmCompletion({
    systemInstruction: 'JSON only', userPrompt: 'Return a small object.', expectJson: true,
    preferredProvider: 'openai', transientKeys: { openai: 'test-openai-key' },
    customFetchImpl: async (url, init) => {
      requestUrl = String(url);
      authorization = init.headers.Authorization;
      return new Response(JSON.stringify({ choices: [{ message: { content: '{\"ok\":true}' } }] }), { status: 200 });
    },
  });
  assert.equal(result.ok, true);
  assert.equal(requestUrl, 'https://api.openai.com/v1/chat/completions');
  assert.equal(authorization, 'Bearer test-openai-key');
});

test('Ollama requires an explicit loopback server URL and never uses browser localhost', async () => {
  let endpoint = '';
  const result = await llmGateway.routeLlmCompletion({
    systemInstruction: '', userPrompt: 'test', expectJson: false,
    preferredProvider: 'ollama', preferredModel: 'qwen2.5-coder:7b',
    env: { OLLAMA_BASE_URL: 'http://localhost:11434/v1' },
    customFetchImpl: async (url, init) => {
      endpoint = String(url);
      return new Response(JSON.stringify({ choices: [{ message: { content: 'ready' } }] }), { status: 200 });
    },
  });
  assert.equal(result.ok, true);
  assert.equal(endpoint, 'http://localhost:11434/v1/chat/completions');
  const rejected = await llmGateway.routeLlmCompletion({
    userPrompt: 'test', preferredProvider: 'ollama', env: { OLLAMA_BASE_URL: 'http://169.254.169.254/v1' },
  });
  assert.equal(rejected.ok, false);
});
