import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';
import { routeLlmCompletion } from '../src/server/llmProviderGateway.mjs';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function jpegDimensions(buffer) {
  let cursor = 2;
  while (cursor < buffer.length) {
    while (buffer[cursor] === 0xff) cursor++;
    const marker = buffer[cursor++];
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const segmentLength = buffer.readUInt16BE(cursor);
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      return { height: buffer.readUInt16BE(cursor + 3), width: buffer.readUInt16BE(cursor + 5) };
    }
    cursor += segmentLength;
  }
  throw new Error('JPEG frame dimensions not found');
}

test('offline bielle-manivelle request deterministically produces a valid local mechanism and SVG', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('Network must not be used in explicit local mode.'); };
  try {
    const { runSparkMission1Mechanical } = await vite.ssrLoadModule('/src/engine/sparkMultimodalEngine.ts');
    const result = await runSparkMission1Mechanical({
      prompt: 'schéma cinématique d’une bielle-manivelle',
      options: { level: 'cpge', preferIsostatic: true },
      geminiConfig: { apiKey: '', model: 'gemini-2.5-flash' },
    });
    assert.equal(result.mode, 'local-engine');
    assert.equal(result.project.kinematics.preset, 'slider-crank');
    assert.equal(result.project.solids.length, 4);
    assert.equal(result.project.joints.length, 4);
    assert.match(result.blueprintSvg, /<svg/);
    assert.match(result.project.pedagogicalNotes, /gabarit prédéfini/i);
  } finally {
    globalThis.fetch = originalFetch;
    await vite.close();
  }
});

test('washing-machine belt template is audited as a conceptual 4-link closed chain', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { generateSparkMechanism } = await vite.ssrLoadModule('/src/engine/sparkGenerator.ts');
    const { computeMechanicalAnalysis } = await vite.ssrLoadModule('/src/utils/mechanicalCalc.ts');
    const result = await generateSparkMechanism(
      'Machine à laver avec transmission courroie-poulie',
      { apiKey: '', model: 'offline' },
      { level: 'bureau_etudes', preferIsostatic: false },
    );
    const { project } = result;
    const analysis = computeMechanicalAnalysis(project);
    assert.equal(result.mode, 'local');
    assert.equal(project.solids.length, 4);
    assert.equal(project.joints.length, 4);
    assert.equal(project.joints.find((joint) => joint.type === 'courroie_poulie')?.gearRatio, 0.25);
    assert.equal(analysis.gamma, 1);
    assert.equal(analysis.Ic, 4);
    assert.equal(analysis.h, 3);
    assert.match(project.joints[0].geometricCondition, /suspension souple/i);
    assert.match(project.pedagogicalNotes, /suspension souple n’est pas modélisée/i);
  } finally {
    await vite.close();
  }
});

test('SI-Spark deterministic review flags preserve uncertainty and remain idempotent', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { runSparkMission1Mechanical } = await vite.ssrLoadModule('/src/engine/sparkMultimodalEngine.ts');
    const { auditSiSparkProject } = await vite.ssrLoadModule('/src/spark/siSparkDeterministicAudit.ts');
    const generated = await runSparkMission1Mechanical({
      prompt: 'bielle-manivelle à vérifier',
      options: { level: 'cpge', preferIsostatic: true },
      geminiConfig: { apiKey: '', model: 'gemini-2.5-flash' },
    });
    const project = {
      ...generated.project,
      solids: generated.project.solids.map((solid, index) => ({ ...solid, isGround: index < 2 })),
      joints: generated.project.joints.map((joint) => ({ ...joint, isAssumed: true })),
    };
    const withIsolatedSolid = {
      ...project,
      solids: [...project.solids, { ...project.solids[1], id: 'S99', isGround: false, name: 'Solide isolé' }],
    };
    const reviewed = auditSiSparkProject(withIsolatedSolid);
    const ids = reviewed.ambiguities.map((flag) => flag.id);
    assert.ok(ids.includes('SISPARK-AUDIT-GROUND'));
    assert.ok(ids.includes('SISPARK-AUDIT-CONNECTIVITY'));
    assert.ok(ids.includes('SISPARK-AUDIT-ASSUMPTIONS'));
    const resolved = { ...reviewed, ambiguities: reviewed.ambiguities.map((flag) => ({ ...flag, resolved: true, resolutionNote: 'revue humaine test' })) };
    const repeated = auditSiSparkProject(resolved);
    assert.deepEqual(repeated.ambiguities.map((flag) => flag.id), ids);
    assert.ok(repeated.ambiguities.every((flag) => flag.resolved === true));
    assert.ok(repeated.ambiguities.every((flag) => flag.resolutionNote === 'revue humaine test'));
  } finally {
    await vite.close();
  }
});

test('SI-Spark always shows the supplied full-bleed artwork when background is ON', async () => {
  const backdrop = fs.readFileSync(path.join(ROOT, 'src/components/spark/DoomSparkBackdrop.tsx'), 'utf8');
  assert.match(backdrop, /si_spark_doom_bg_style_v3/);
  assert.match(backdrop, /if \(typeof window === 'undefined'\) return 'cathedral'/);
  assert.match(backdrop, /activePreset === 'cathedral'[\s\S]*?\/media\/spark-bg\/si-spark-throne\.v1-1920\.webp/);
  assert.match(backdrop, /fixed inset-0 z-0 h-screen w-screen/);
  assert.match(backdrop, /object-contain object-center sm:object-cover/);
  assert.match(backdrop, /bg-cover bg-center blur-\[18px\] sm:hidden/, 'portrait screens keep the whole landscape image visible over a soft fill');
  assert.match(backdrop, /\{doomBgOn && \(/, 'ambient intensity must not suppress the artwork while ON');
  const artworkPath = path.join(ROOT, 'public/doom-spark-user-artwork.jpg');
  assert.ok(fs.existsSync(artworkPath));
  assert.equal(fs.statSync(artworkPath).size < 200_000, true);
  const dimensions = jpegDimensions(fs.readFileSync(artworkPath));
  assert.ok(dimensions.width > dimensions.height, 'supplied portrait artwork is rotated to its intended landscape composition');

  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { getDoomArtworkOpacity } = await vite.ssrLoadModule('/src/components/spark/DoomSparkBackdrop.tsx');
    assert.equal(getDoomArtworkOpacity(true, 0), 1, 'saved zero intensity must not hide the background while ON');
    assert.equal(getDoomArtworkOpacity(true, 88), 1);
    assert.equal(getDoomArtworkOpacity(false, 100), 0, 'OFF must hide the background');
  } finally {
    await vite.close();
  }
});

test('mechanicalCalc uses the documented three-pivots plus perpendicular-slider spatial count', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { computeMechanicalAnalysis } = await vite.ssrLoadModule('/src/utils/mechanicalCalc.ts');
    const solids = Array.from({ length: 4 }, (_, index) => ({ id: `S${index}` }));
    const pinDof = { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 };
    const slideDof = { tx: 1, ty: 0, tz: 0, rx: 0, ry: 0, rz: 0 };
    const types = ['pivot', 'pivot', 'pivot', 'glissiere'];
    const joints = types.map((type, index) => ({
      id: `J${index}`, name: `Joint ${index}`, type,
      solid1: `S${index}`, solid2: `S${(index + 1) % 4}`,
      centerLabel: `P${index}`, position: { x: 0, y: 0, z: 0 }, axis: 'z',
      dof: type === 'glissiere' ? slideDof : pinDof,
      ddl: 1, confidence: 100, geometricCondition: '',
    }));
    const result = computeMechanicalAnalysis({ solids, joints, mu: 1, mi: 0, loopExplanations: [] });
    assert.equal(result.gamma, 1);
    assert.equal(result.Ns, 20);
    assert.equal(result.Es, 18);
    assert.equal(result.m, 1);
    assert.equal(result.h, 3);
    assert.equal(result.h, result.m + result.Ns - result.Es);
    assert.equal(result.h, result.m + 6 * result.gamma - result.Ic);
  } finally {
    await vite.close();
  }
});

test('unconfigured remote routing returns a deliberate 503 reason and leaves the local fallback available', async () => {
  const result = await routeLlmCompletion({
    userPrompt: 'schéma cinématique d’une bielle-manivelle',
    preferredProvider: 'auto',
    env: {},
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'no_provider_configured');
  assert.match(result.error, /mode analytique local/i);
});

test('Forge exposes explicit local-only mode, cancellation, honest provider status and does not claim READY', () => {
  const prompt = fs.readFileSync(path.join(ROOT, 'src/spark/SiSparkPromptWorkbench.tsx'), 'utf8');
  const shell = fs.readFileSync(path.join(ROOT, 'src/components/workshops/CinematicsSparkWorkshop.tsx'), 'utf8');
  assert.match(prompt, /value="local">Local déterministe · sans clé/);
  assert.match(prompt, /provider === 'local'\) \{/);
  assert.match(prompt, /requestControllerRef\.current\?\.abort\(\)/);
  assert.match(prompt, /Arrêter la génération distante/);
  assert.match(prompt, /fournisseur\(s\) configuré\(s\) · non testé/);
  assert.match(prompt, /aucun diaporama, site Web, image ou vidéo n’est rendu/);
  assert.match(shell, /FORGE · SAISIE/);
  assert.doesNotMatch(shell, /busy \? 'PROCESSING' : error \? 'ERROR' : 'READY'/);
});

test('an image without a returned vision analysis cannot masquerade as a locally analyzed mechanism', () => {
  const prompt = fs.readFileSync(path.join(ROOT, 'src/spark/SiSparkPromptWorkbench.tsx'), 'utf8');
  assert.match(prompt, /if \(!aiEnvelope && image && !query\)/);
  assert.match(prompt, /l’image n’a pas été analysée par un fournisseur vision/);
  assert.match(prompt, /const localImage = null;/);
  assert.match(prompt, /Le croquis joint n’a pas été analysé/);
});

test('SI-Spark workbench runs deterministic audit and a typed specialist chain for mechanical outputs', () => {
  const prompt = fs.readFileSync(path.join(ROOT, 'src/spark/SiSparkPromptWorkbench.tsx'), 'utf8');
  assert.match(prompt, /auditSiSparkProject\(normalizeSparkResponse/);
  assert.match(prompt, /auditSiSparkProject\(generated\.project\)/);
  assert.match(prompt, /runAgentPipeline\(/);
  assert.match(prompt, /\['cinematique', 'liaisons', 'auditeur'\]/);
  assert.match(prompt, /Chaîne de revue · agents spécialisés/);
  assert.match(prompt, /ne constituent ni une certification ISO ni une validation physique/);
  assert.match(prompt, /Revue déterministe · décision humaine requise/);
});

test('the SI-Spark specialist chain runs typed local reviews in order without contacting a provider', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('Specialist review must remain deterministic and offline.'); };
  try {
    const { runSparkMission1Mechanical } = await vite.ssrLoadModule('/src/engine/sparkMultimodalEngine.ts');
    const { runAgentPipeline } = await vite.ssrLoadModule('/src/spark/agentExecutionPipeline.ts');
    const generated = await runSparkMission1Mechanical({
      prompt: 'bielle-manivelle pour revue spécialisée',
      options: { level: 'cpge', preferIsostatic: true },
      geminiConfig: { apiKey: '', model: 'gemini-2.5-flash' },
    });
    const reports = [];
    for (const agentId of ['cinematique', 'liaisons', 'auditeur']) {
      const result = await runAgentPipeline({
        input: { userInput: 'Revue déterministe SI-Spark', forcedAgentId: agentId, preferLiveGemini: false, timeoutMs: 10_000, maxRetries: 0, useCache: false },
        project: generated.project,
        geminiConfig: { apiKey: '', model: 'gemini-2.5-flash' },
      });
      assert.equal(result.ok, true, result.error);
      assert.equal(result.output.mode, 'local-analytical');
      reports.push(result.output.agentId);
    }
    assert.deepEqual(reports, ['cinematique', 'liaisons', 'auditeur']);
  } finally {
    globalThis.fetch = originalFetch;
    await vite.close();
  }
});

test('Arena route is explicit, BYOK-compatible, and skips paid automatic JSON repair', () => {
  const engine = fs.readFileSync(path.join(ROOT, 'src/engines/ai/qwenSparkEngine.ts'), 'utf8');
  assert.match(engine, /request\.provider === 'arena'\s*\? \{ provider: 'arena', model: 'coding-router-preview' \}/);
  assert.match(engine, /const maxRepairAttempts = request\.provider === 'arena' \? 0 : 2/);
  assert.match(engine, /if \(repairAttempt >= maxRepairAttempts\)/);
});

test('Forge model picker no longer claims a specific model while Auto routes by server configuration', () => {
  const prompt = fs.readFileSync(path.join(ROOT, 'src/spark/SiSparkPromptWorkbench.tsx'), 'utf8');
  assert.match(prompt, /value=\{provider === 'auto' \? 'auto' : provider === 'local' \? 'local' : provider === 'arena' \? 'arena' : model\}/);
  assert.match(prompt, /disabled=\{provider === 'auto' \|\| provider === 'local' \|\| provider === 'arena'\}/);
  assert.match(prompt, /Arena · coding-router-preview \(peut être payant\)/);
  assert.match(prompt, /Modèle envoyé uniquement au fournisseur choisi/);
});

test('SI-Spark Trône uses responsive AVIF/WebP assets with explicit intrinsic dimensions and high fetch priority', () => {
  const backdrop = fs.readFileSync(path.join(ROOT, 'src/components/spark/DoomSparkBackdrop.tsx'), 'utf8');
  assert.match(backdrop, /<picture className="relative block h-full w-full">/);
  assert.match(backdrop, /type="image\/avif"/);
  assert.match(backdrop, /type="image\/webp"/);
  assert.match(backdrop, /fetchPriority="high"/);
  assert.match(backdrop, /width=\{1920\}\s+height=\{1080\}/);
  for (const width of [1280, 1920, 2560]) {
    for (const extension of ['avif', 'webp']) {
      const file = path.join(ROOT, `public/media/spark-bg/si-spark-throne.v1-${width}.${extension}`);
      assert.ok(fs.existsSync(file), `${width}px ${extension} variant exists`);
      assert.ok(fs.statSync(file).size > 0);
    }
  }
  assert.match(backdrop, /si-spark-throne\.v1-blur\.webp/);
  assert.ok(fs.statSync(path.join(ROOT, 'public/media/spark-bg/si-spark-throne.v1-blur.webp')).size < 1024);
});
