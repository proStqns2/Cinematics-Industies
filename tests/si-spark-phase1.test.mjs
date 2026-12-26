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

test('offline vise request returns an explicitly schematic screw, fixed base and sliding jaw without invented dimensions', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { generateSparkMechanism } = await vite.ssrLoadModule('/src/engine/sparkGenerator.ts');
    const { computeMechanicalAnalysis } = await vite.ssrLoadModule('/src/utils/mechanicalCalc.ts');
    const { project } = await generateSparkMechanism(
      'étau',
      { apiKey: '', model: 'offline' },
      { level: 'cpge', preferIsostatic: true },
    );
    const analysis = computeMechanicalAnalysis(project);
    assert.match(project.name, /Étau/i);
    assert.deepEqual(project.solids.map((solid) => solid.id), ['S0', 'S1', 'S2']);
    assert.deepEqual(project.joints.map((joint) => joint.type).sort(), ['glissiere', 'helicoidale', 'pivot']);
    assert.equal(project.kinematics.dimensions && Object.keys(project.kinematics.dimensions).length, 0);
    assert.equal(project.requirements.every((requirement) => requirement.status === 'À vérifier'), true);
    assert.equal(project.joints.every((joint) => joint.isAssumed), true);
    assert.match(project.joints.find((joint) => joint.type === 'helicoidale')?.geometricCondition ?? '', /pas de vis non fourni/i);
    assert.match(project.pedagogicalNotes, /aucune validation physique/i);
    assert.equal(analysis.h, 4);
    assert.equal(analysis.status, 'hyperstatique_critique');

    const whitworth = await generateSparkMechanism(
      'étau-limeur à retour rapide de Whitworth',
      { apiKey: '', model: 'offline' },
      { level: 'cpge', preferIsostatic: true },
    );
    assert.equal(whitworth.project.kinematics.preset, 'whitworth-quick-return');
  } finally {
    await vite.close();
  }
});

test('offline six-axis robot request returns six assumed pivots and no claimed manufacturer dimensions', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { generateSparkMechanism } = await vite.ssrLoadModule('/src/engine/sparkGenerator.ts');
    const { computeMechanicalAnalysis } = await vite.ssrLoadModule('/src/utils/mechanicalCalc.ts');
    const { project } = await generateSparkMechanism(
      'robot 6 axes',
      { apiKey: '', model: 'offline' },
      { level: 'cpge', preferIsostatic: true },
    );
    const analysis = computeMechanicalAnalysis(project);
    assert.match(project.name, /6 axes/i);
    assert.equal(project.solids.length, 7);
    assert.equal(project.joints.length, 6);
    assert.ok(project.joints.every((joint) => joint.type === 'pivot' && joint.isAssumed));
    assert.equal(project.mu, 6);
    assert.deepEqual(project.kinematics.dimensions, {});
    assert.equal(analysis.h, 0);
    assert.equal(analysis.status, 'isostatique');
    assert.match(project.pedagogicalNotes, /pas des dimensions mesurées/i);
  } finally {
    await vite.close();
  }
});

test('washing-machine chain request selects chain-pinion and omits an unprovided transmission ratio', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { generateSparkMechanism } = await vite.ssrLoadModule('/src/engine/sparkGenerator.ts');
    const { project } = await generateSparkMechanism(
      'machine à laver chaîne tambour',
      { apiKey: '', model: 'offline' },
      { level: 'bureau_etudes', preferIsostatic: false },
    );
    const transmission = project.joints.find((joint) => joint.id === 'L23');
    assert.equal(transmission?.type, 'chaine_pignon');
    assert.equal(transmission?.gearRatio, undefined);
    assert.equal(project.kinematics.dimensions.rapportPouliesIndicatif, undefined);
    assert.equal(project.kinematics.dimensions.rpmEssorageReference, undefined);
    assert.equal(project.kinematics.dimensions.omegaEssorageRadS, undefined);
    assert.match(transmission?.geometricCondition ?? '', /rapport non fournis/i);
    assert.match(project.solids.find((solid) => solid.id === 'S2')?.name ?? '', /pignon menant/i);
    assert.match(project.solids.find((solid) => solid.id === 'S3')?.name ?? '', /pignon mené/i);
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

test('SI-Spark uses the supplied full-bleed image with responsive AVIF/WebP/JPEG variants and a blur placeholder', async () => {
  const backdrop = fs.readFileSync(path.join(ROOT, 'src/components/spark/AnimatedBackground.tsx'), 'utf8');
  const backgroundCss = fs.readFileSync(path.join(ROOT, 'src/extensions/design-system/engineering-workspaces.css'), 'utf8');
  const wrapper = fs.readFileSync(path.join(ROOT, 'src/components/spark/DoomSparkBackdrop.tsx'), 'utf8');
  assert.match(wrapper, /si_spark_doom_bg_style_v4/);
  assert.match(wrapper, /fallback: DoomBackdropPreset = 'grid'/);
  assert.match(backdrop, /si-spark-throne\.fullbleed-3840\.avif 3840w/);
  assert.match(backdrop, /si-spark-throne\.fullbleed-1440\.webp 1440w/);
  assert.match(backdrop, /doom-spark-cathedral-fullbleed\.jpg/);
  assert.match(backdrop, /loading="lazy"/);
  assert.match(backdrop, /fetchPriority="low"/);
  assert.match(backdrop, /largest-contentful-paint/);
  assert.match(backgroundCss, /si-spark-throne\.fullbleed-blur\.webp/);
  const artworkPath = path.join(ROOT, 'public/doom-spark-cathedral-fullbleed.jpg');
  assert.ok(fs.existsSync(artworkPath));
  assert.equal(fs.statSync(artworkPath).size < 700_000, true);
  const dimensions = jpegDimensions(fs.readFileSync(artworkPath));
  assert.deepEqual(dimensions, { width: 3840, height: 1624 });

  for (const width of [1280, 1920, 2560, 3840]) {
    const asset = path.join(ROOT, `public/media/spark-bg/si-spark-throne.fullbleed-${width}.avif`);
    assert.ok(fs.existsSync(asset), `${width}px AVIF variant exists`);
    assert.ok(fs.statSync(asset).size > 0);
  }
  for (const width of [720, 1024, 1440]) {
    const asset = path.join(ROOT, `public/media/spark-bg/si-spark-throne.fullbleed-${width}.webp`);
    assert.ok(fs.existsSync(asset), `${width}px WebP variant exists`);
    assert.ok(fs.statSync(asset).size > 0);
  }
  assert.ok(fs.statSync(path.join(ROOT, 'public/media/spark-bg/si-spark-throne.fullbleed-3840.avif')).size < 150_000);
  assert.ok(fs.statSync(path.join(ROOT, 'public/media/spark-bg/si-spark-throne.fullbleed-1440.webp')).size < 100_000);
  assert.ok(fs.statSync(path.join(ROOT, 'public/media/spark-bg/si-spark-throne.fullbleed-blur.webp')).size < 1024);

  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { isBackgroundMotionAllowed } = await vite.ssrLoadModule('/src/components/spark/DoomSparkBackdrop.tsx');
    assert.equal(isBackgroundMotionAllowed(true, false), true);
    assert.equal(isBackgroundMotionAllowed(false, false), false, 'OFF keeps the image but stops animation');
    assert.equal(isBackgroundMotionAllowed(true, true), false, 'reduced motion keeps a static image');
  } finally {
    await vite.close();
  }
});

test('SI-Spark background scrim passes AA for white text even over a pure-white source pixel', () => {
  const tokens = fs.readFileSync(path.join(ROOT, 'src/extensions/design-system/siTokens.css'), 'utf8');
  const match = tokens.match(/--si-v5-spark-bg-veil:\s*rgb\(0 0 0 \/ (\d+)%\)/);
  assert.ok(match, 'the atmospheric veil is a design token with an explicit opacity');
  const alpha = Number(match[1]) / 100;
  const backgroundSrgb = 1 - alpha;
  const channelLinear = backgroundSrgb <= 0.04045 ? backgroundSrgb / 12.92 : ((backgroundSrgb + 0.055) / 1.055) ** 2.4;
  const whiteLuminance = 1;
  const contrast = (whiteLuminance + 0.05) / (channelLinear + 0.05);
  assert.ok(contrast >= 4.5, `worst-case contrast ${contrast.toFixed(2)}:1 must meet WCAG AA`);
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
  const engine = fs.readFileSync(path.join(ROOT, 'src/engine/ai/qwenSparkEngine.ts'), 'utf8');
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

test('SI-Spark defers cathedral artwork after LCP and uses responsive intrinsic-size sources', () => {
  const backdrop = fs.readFileSync(path.join(ROOT, 'src/components/spark/AnimatedBackground.tsx'), 'utf8');
  const backgroundCss = fs.readFileSync(path.join(ROOT, 'src/extensions/design-system/engineering-workspaces.css'), 'utf8');
  const wrapper = fs.readFileSync(path.join(ROOT, 'src/components/spark/DoomSparkBackdrop.tsx'), 'utf8');
  assert.match(backdrop, /<picture>/);
  assert.match(backdrop, /type="image\/avif"/);
  assert.match(backdrop, /type="image\/webp"/);
  assert.match(backdrop, /loading="lazy"/);
  assert.match(backdrop, /fetchPriority="low"/);
  assert.match(backdrop, /width=\{3840\}\s+height=\{1624\}/);
  assert.match(backdrop, /largest-contentful-paint/);
  assert.match(backgroundCss, /si-spark-throne\.fullbleed-blur\.webp/);
  assert.match(backgroundCss, /inset: -3%/);
  assert.match(backgroundCss, /object-fit: cover/);
  assert.match(wrapper, /overflow-x-clip/);
  for (const width of [1280, 1920, 2560, 3840]) {
    const file = path.join(ROOT, `public/media/spark-bg/si-spark-throne.fullbleed-${width}.avif`);
    assert.ok(fs.existsSync(file), `${width}px AVIF variant exists`);
  }
  for (const width of [720, 1024, 1440]) {
    const file = path.join(ROOT, `public/media/spark-bg/si-spark-throne.fullbleed-${width}.webp`);
    assert.ok(fs.existsSync(file), `${width}px WebP variant exists`);
  }
  assert.ok(fs.statSync(path.join(ROOT, 'public/media/spark-bg/si-spark-throne.fullbleed-blur.webp')).size < 1024);
});
