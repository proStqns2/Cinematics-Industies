/**
 * SI-STUDIO V13 Full Reform — Verification Test Suite
 * Tests: dead code cleanup, /src/resources/ catalogs, bidirectional SysML v2 (.sysml),
 * mathjs PAR evaluator, real elkjs orthogonal layout, real jspdf multi-page dossier,
 * real @dimforge/rapier3d-compat Wasm adapter, C# CAD preset transpilation, AAA visual markers.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const ROOT = process.cwd();
const TMP_DIR = path.join(ROOT, '.cache', 'v13-tests');
fs.mkdirSync(TMP_DIR, { recursive: true });

async function bundleAndLoad(entryRel, outName, external = []) {
  const outFile = path.join(TMP_DIR, outName);
  await esbuild.build({
    entryPoints: [path.join(ROOT, entryRel)],
    outfile: outFile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    external: ['canvas', 'elkjs', 'elkjs/lib/elk.bundled.js', 'jspdf', 'html-to-image', '@dimforge/rapier3d-compat', ...external],
    plugins: [
      {
        name: 'vite-query-assets',
        setup(build) {
          build.onResolve({ filter: /\?(url|raw|inline)$/ }, (args) => ({
            path: args.path,
            namespace: 'vite-stub',
          }));
          build.onLoad({ filter: /.*/, namespace: 'vite-stub' }, () => ({
            contents: 'export default "";',
            loader: 'js',
          }));
        },
      },
    ],
  });
  return import(`${pathToFileURL(outFile).href}?t=${Date.now()}`);
}

test('1. Dead orphan cleanup: 7 obsolete legacy files removed cleanly', () => {
  const removed = [
    'src/components/SidebarRail.tsx',
    'src/components/HeaderHUD.tsx',
    'src/server/storage.ts',
    'src/server/v1Routes.ts',
    'src/server/clientSdk.ts',
    'src/server/apiRouter.ts',
    'src/server/geminiProxyService.ts',
  ];
  for (const rel of removed) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), false, `${rel} should be deleted`);
  }
});

test('2. /src/resources/ engineering catalogs completeness & validity', async () => {
  const res = await bundleAndLoad('src/resources/index.ts', 'resources.mjs');
  const calc = await bundleAndLoad('src/utils/mechanicalCalc.ts', 'calc.mjs');

  assert.equal(res.ISO_3952_JOINTS_LIBRARY.length, 20, '20 ISO 3952 joints expected');
  assert.equal(res.EXTENDED_36_SCHEMA_ELEMENTS.length, 36, '36 schema-cinematique elements expected');
  assert.equal(res.REFERENCE_MECHANISMS_6.length, 6, '6 reference mechanisms expected');
  assert.equal(res.SYSML_INDUSTRIAL_TEMPLATES.length, 3, '3 SysML v2 industrial templates expected');
  assert.equal(res.DEFAULT_PARAMETRIC_CONSTRAINTS.length, 3, '3 default PAR constraints expected');
  assert.equal(res.IT_COMPONENTS_24.length, 24, '24 real IT components expected');
  assert.equal(res.REFERENCE_SYSTEM_DESIGN_BLUEPRINTS.length, 5, '5 System Design blueprints expected');
  assert.equal(res.CSHARP_CAD_PRESETS.length, 6, '6 C# CAD presets expected');

  // Verify every reference mechanism builds cleanly & computes valid Grübler analysis
  for (const m of res.REFERENCE_MECHANISMS_6) {
    const proj = m.build();
    assert.ok(proj.solids.length >= 2, `${m.id} must have >=2 solids`);
    assert.ok(proj.joints.length >= 1, `${m.id} must have >=1 joint`);
    const analysis = calc.computeMechanicalAnalysis(proj);
    assert.equal(analysis.N, proj.solids.length);
    assert.equal(analysis.L, proj.joints.length);
    assert.ok(Number.isFinite(analysis.h), `${m.id} hyperstatism finite`);
  }

  // Verify all 24 IT components carry numeric latency & throughput specs
  for (const comp of res.IT_COMPONENTS_24) {
    assert.ok(typeof comp.name === 'string' && comp.name.length > 0);
    assert.ok(typeof comp.latencyP99Ms === 'number' && comp.latencyP99Ms >= 0);
    assert.ok(typeof comp.maxQpsPerNode === 'number' && comp.maxQpsPerNode > 0);
  }
});

test('3. C# CAD presets: all 6 parametric scripts transpile to real 3D meshes', async () => {
  const res = await bundleAndLoad('src/resources/csharp-cad-presets.ts', 'csharp-presets.mjs');
  const transpiler = await bundleAndLoad('src/premium/ide-pro-3d/csharpMeshTranspiler.ts', 'transpiler.mjs');

  for (const preset of res.CSHARP_CAD_PRESETS) {
    const out = transpiler.transpileAndExecuteCsharp(preset.code);
    assert.equal(out.ok, true, `C# preset ${preset.id} should transpile cleanly: ${JSON.stringify(out.diagnostics)}`);
    assert.ok(out.commands.length >= 3, `C# preset ${preset.id} should emit >=3 primitives, got ${out.commands.length}`);
  }
});

test('4. Bidirectional OMG SysML v2 (.sysml) round-trip + mathjs PAR solver', async () => {
  const v2 = await bundleAndLoad('src/engine/sysml/sysmlV2Engine.ts', 'sysml-v2.mjs');
  const res = await bundleAndLoad('src/resources/index.ts', 'resources2.mjs');
  const calc = await bundleAndLoad('src/utils/mechanicalCalc.ts', 'calc2.mjs');

  const project = res.REFERENCE_MECHANISMS_6[0].build();
  const analysis = calc.computeMechanicalAnalysis(project);
  const code = v2.exportProjectToSysMLv2(project, res.DEFAULT_PARAMETRIC_CONSTRAINTS);

  assert.ok(code.includes('package '), 'SysML v2 package declaration expected');
  assert.ok(code.includes('part def '), 'SysML v2 part def expected');
  assert.ok(code.includes('requirement def '), 'SysML v2 requirement def expected');
  assert.ok(code.includes('constraint def '), 'SysML v2 constraint def expected');

  const parsed = v2.parseSysMLv2Text(code);
  const errors = parsed.diagnostics.filter((d) => d.severity === 'error');
  assert.equal(errors.length, 0, `Round-trip parse errors: ${JSON.stringify(errors)}`);
  assert.ok(parsed.stats.parts >= 2, 'Parsed part defs >= 2');
  assert.ok(parsed.stats.reqs >= 1, 'Parsed requirement defs >= 1');
  assert.ok(parsed.stats.constraints >= 1, 'Parsed constraint defs >= 1');

  // Verify real mathjs PAR evaluation & live override reactivity
  const baseEval = v2.evaluateParametricConstraints(res.DEFAULT_PARAMETRIC_CONSTRAINTS, project, analysis);
  assert.equal(baseEval.length, 3);
  assert.ok(baseEval.every((e) => e.computedValue !== null && Number.isFinite(e.computedValue)));

  const overrideEval = v2.evaluateParametricConstraints(
    res.DEFAULT_PARAMETRIC_CONSTRAINTS,
    project,
    analysis,
    { T_in: 120, i_red: 5 }
  );
  assert.notDeepEqual(
    baseEval.map((e) => e.computedValue),
    overrideEval.map((e) => e.computedValue),
    'Parametric override must change computed mathjs results'
  );
});

test('5. Real elkjs orthogonal layered auto-layout executes cleanly', async () => {
  const layout = await bundleAndLoad('src/engine/sysml/sysmlLayoutEngine.ts', 'layout.mjs');
  const nodes = [
    { id: 'A', width: 220, height: 96 },
    { id: 'B', width: 220, height: 96 },
    { id: 'C', width: 220, height: 96 },
    { id: 'D', width: 220, height: 96 },
  ];
  const edges = [
    { id: 'e1', source: 'A', target: 'B' },
    { id: 'e2', source: 'A', target: 'C' },
    { id: 'e3', source: 'B', target: 'D' },
    { id: 'e4', source: 'C', target: 'D' },
  ];
  const result = await layout.autoLayoutWithElk(nodes, edges, 'DOWN');
  assert.equal(result.engine, 'elkjs-layered-orthogonal');
  assert.equal(Object.keys(result.positions).length, 4);
  assert.ok(result.positions.D.y > result.positions.A.y, 'Sink node D must be placed below root A');
  assert.notEqual(result.positions.B.x, result.positions.C.x, 'Siblings B & C must not overlap horizontally');
});

test('6. Real jsPDF multi-page technical dossier outputs valid PDF bytes', async () => {
  const pdf = await bundleAndLoad('src/engine/pdfDossierEngine.ts', 'pdf.mjs');
  const res = await bundleAndLoad('src/resources/index.ts', 'resources3.mjs');
  const calc = await bundleAndLoad('src/utils/mechanicalCalc.ts', 'calc3.mjs');

  const project = res.REFERENCE_MECHANISMS_6[0].build();
  const analysis = calc.computeMechanicalAnalysis(project);
  const out = await pdf.generateTechnicalPdfDossier({
    project,
    analysis,
    health: { overall: 92, kinematics: 95, sysml: 90, traceability: 90, notes: [] },
  });
  assert.ok(out.filename.endsWith('.pdf'));
  assert.ok(out.pageCount >= 3, `Expected >=3 PDF pages, got ${out.pageCount}`);
  assert.ok(out.byteLength > 2500, `Expected real PDF payload >2.5 KB, got ${out.byteLength}`);
});

test('7. Real @dimforge/rapier3d-compat Wasm 3D physics integration', async () => {
  const phys = await bundleAndLoad('src/premium/si-cad/rapierPhysicsAdapter.ts', 'rapier.mjs');
  const engine = new phys.SiCadPhysicsEngine();
  const wasmReady = await engine.initWasm();
  assert.equal(wasmReady, true, 'Rapier3D Wasm should initialize cleanly');

  const parts = [
    {
      id: 'drop-block',
      name: 'BlocTest',
      kind: 'box_extrude',
      materialId: 'alu_6061',
      dimensions: { width: 40, height: 20, depth: 40, radius: 10, innerRadius: 5, teeth: 16, moduleMm: 2, draftDeg: 0, wallThickness: 3, filletMm: 0 },
      position: [0, 120, 0],
      rotationDeg: [0, 0, 0],
      color: '#00f5d4',
      visible: true,
      suppressed: false,
      locked: false,
      booleanOp: 'none',
    },
  ];
  engine.resetFromParts(parts);
  let y = 120;
  for (let i = 0; i < 45; i++) {
    const map = engine.step(1 / 60);
    y = map.get('drop-block')[1];
  }
  const tel = engine.getTelemetry();
  assert.equal(tel.engine, 'rapier-wasm');
  assert.ok(y < 120, `Gravity must drop dynamic body (y=${y})`);
  assert.ok(y >= 8, `Ground plane y=0 must support body half-height=10mm (y=${y})`);
  engine.dispose();
});

test('8. AAA Visual & Architectural markers present (Home, DOOM Spark, SysML v2/Lucid, Vite chunks)', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  const home = fs.readFileSync(path.join(ROOT, 'src/features/home/HomePage.tsx'), 'utf8');
  const homeHero = fs.readFileSync(path.join(ROOT, 'src/features/home/HomeHero.tsx'), 'utf8');
  const buttonsCss = fs.readFileSync(path.join(ROOT, 'src/extensions/design-system/siButtons.css'), 'utf8');
  const doomBg = fs.readFileSync(path.join(ROOT, 'src/components/spark/DoomSparkBackdrop.tsx'), 'utf8');
  const spark = fs.readFileSync(path.join(ROOT, 'src/spark/SiSparkUnifiedForge.tsx'), 'utf8');
  const hub = fs.readFileSync(path.join(ROOT, 'src/sysml/SysMLWorkspaceHub.tsx'), 'utf8');
  const exp = fs.readFileSync(path.join(ROOT, 'src/components/workshops/ExportDossierWorkshop.tsx'), 'utf8');
  const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');

  assert.ok(css.includes('doom-conic-ring') && css.includes('sysml-lucid-canvas'));
  assert.ok(buttonsCss.includes('.si-button-primary') && buttonsCss.includes('.si-header-tools'));
  assert.ok(home.includes('Cinématique ISO 3952') && home.includes('SysML Studio + Copilot'));
  assert.ok(homeHero.includes('Ingénierie de précision.') && homeHero.includes('fetchPriority="high"'));
  // Vague 7 : siTokens.css est la source unique de vérité ; index.css garde la
  // couche de compatibilité. On asserte la PRÉSENCE des tokens (noms stables),
  // pas des littéraux hex (les valeurs évoluent avec le design).
  const siTokens = fs.readFileSync(path.join(ROOT, 'src/extensions/design-system/siTokens.css'), 'utf8');
  assert.ok(css.includes('--bg-void:') && css.includes('--surface-card:') && css.includes('--accent-cyan:'));
  assert.ok(siTokens.includes('--bg-void:') && siTokens.includes('--surface-card:') && siTokens.includes('--accent-cyan:'));
  assert.ok(!home.includes('NeuralMeshCanvas') && !homeHero.includes('framer-motion') && !homeHero.includes('cursorHud'));
  // Marqueurs stables du backdrop DOOM (les classes visuelles ont évolué).
  assert.ok(doomBg.includes('DOOM_BG_ENABLED_KEY') && doomBg.includes('doom-shell'));
  assert.ok(spark.includes('DoomEmblem') && spark.includes('doom-vision-laser') && spark.includes('MECH_QUICK_CHIPS'));
  assert.ok(hub.includes('SysMLParametricCanvas') && hub.includes('autoLayoutWithElk') && hub.includes('exportProjectToSysMLv2') && hub.includes('LUCID_SYSML_SHAPES'));
  assert.ok(exp.includes('generateTechnicalPdfDossier'));
  // Code splitting par domaine (les noms vendor-* ont été remplacés par
  // domainManualChunks lors de la restructuration des chunks).
  assert.ok(viteCfg.includes('domainManualChunks') && viteCfg.includes('manualChunks: domainManualChunks'));
});
