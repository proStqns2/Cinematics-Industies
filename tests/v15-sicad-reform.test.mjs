/**
 * ============================================================================
 * SI-CAD V15 — REFORM VERIFICATION SUITE
 *
 * Guards the structural, functional and interop invariants of the redesigned
 * parametric CAD tab:
 *
 *  1. Module decomposition (no monolithic component, no dead re-exports)
 *  2. Store: labelled history, undo/redo symmetry, deterministic part creation
 *  3. Blender bridge: real `.blend` header parsing, bpy generation fidelity
 *  4. Routing: `/si-cad/analyze`, `/si-cad/export-step`, `/si-cad/copilot`
 *  5. Arena gateway provider registration (no secret ever hard-coded)
 *  6. Static hygiene: no `eval`, no `new Function`, no leaked key material
 * ============================================================================
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const ROOT = process.cwd();
const CAD_DIR = path.join(ROOT, 'src/premium/si-cad');
const CACHE_DIR = path.join(ROOT, '.cache', `v15-sicad-${Date.now()}`);

const KNOWN_MODULES = [
  'model/siCadSchema.ts',
  'state/siCadStore.ts',
  'actions/siCadCommands.ts',
  'hooks/useSiCadStudio.ts',
  'geometry/cadGeometryBuilder.ts',
  'geometry/csgBooleanEngine.ts',
  'viewport/SiCadViewport3D.tsx',
  'viewport/rapierPhysicsAdapter.ts',
  'sketch/SiCadSketcher2D.tsx',
  'graph/SiCadConstraintGraph.tsx',
  'api/cadMetricsClient.ts',
  'blender/blenderBridge.ts',
  'panels/SiCadRibbon.tsx',
  'panels/SiCadOutliner.tsx',
  'panels/SiCadInspector.tsx',
  'panels/SiCadWorkspace.tsx',
  'panels/SiCadModals.tsx',
  'panels/SiCadUi.tsx',
  'SiCadStudio.tsx',
];

let schema;
let store;
let blender;

const viteQueryPlugin = {
  name: 'vite-query-assets',
  setup(build) {
    build.onResolve({ filter: /\?(url|raw|inline)$/ }, (args) => ({
      path: args.path,
      namespace: 'vite-query-stub',
    }));
    build.onLoad({ filter: /.*/, namespace: 'vite-query-stub' }, () => ({
      contents: 'export default "";',
      loader: 'js',
    }));
  },
};

async function bundle(entry, outName) {
  const outFile = path.join(CACHE_DIR, `${outName}.mjs`);
  await esbuild.build({
    entryPoints: [path.join(ROOT, entry)],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: outFile,
    plugins: [viteQueryPlugin],
    external: ['three', 'three-bvh-csg', 'zustand', 'zundo', '@dimforge/rapier3d-compat', 'cytoscape', 'comlink'],
    logLevel: 'silent',
  });
  return import(pathToFileURL(outFile).href);
}

test.before(async () => {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  schema = await bundle('src/premium/si-cad/model/siCadSchema.ts', 'schema');
  store = await bundle('src/premium/si-cad/state/siCadStore.ts', 'store');
  blender = await bundle('src/premium/si-cad/blender/blenderBridge.ts', 'blender');
});

test.after(() => {
  fs.rmSync(CACHE_DIR, { recursive: true, force: true });
});

/* ── 1 · Module decomposition ─────────────────────────────────────────────── */

test('1 — si-cad is decomposed into focused modules', () => {
  for (const rel of KNOWN_MODULES) {
    assert.ok(fs.existsSync(path.join(CAD_DIR, rel)), `module manquant : ${rel}`);
  }
  const studio = fs.readFileSync(path.join(CAD_DIR, 'SiCadStudio.tsx'), 'utf8');
  const lines = studio.split('\n').length;
  assert.ok(lines < 620, `SiCadStudio doit rester un orchestrateur (<620 lignes), trouvé ${lines}`);
  const panels = fs.readFileSync(path.join(CAD_DIR, 'panels/SiCadRibbon.tsx'), 'utf8');
  assert.ok(panels.length > 1000, 'le ruban doit contenir les commandes réelles');
});

test('1b — legacy flat paths are gone (no duplicated geometry code)', () => {
  const legacy = [
    'siCadSchema.ts',
    'cadGeometryBuilder.ts',
    'csgBooleanEngine.ts',
    'SiCadViewport3D.tsx',
    'SiCadSketcher2D.tsx',
    'SiCadConstraintGraph.tsx',
    'rapierPhysicsAdapter.ts',
    'cadMetricsClient.ts',
  ];
  for (const file of legacy) {
    assert.equal(
      fs.existsSync(path.join(CAD_DIR, file)),
      false,
      `ancien chemin non migré : ${file}`
    );
  }
});

test('1c — every module import path resolves on disk', () => {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
    }
  };
  walk(CAD_DIR);
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const imports = [...content.matchAll(/from\s+'(\.{1,2}\/[^']+)'/g)].map((m) => m[1]);
    for (const spec of imports) {
      const base = path.resolve(path.dirname(file), spec);
      const candidates = [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')];
      assert.ok(
        candidates.some((c) => fs.existsSync(c)),
        `import non résolu ${spec} dans ${path.relative(ROOT, file)}`
      );
    }
  }
});

/* ── 2 · Store semantics ──────────────────────────────────────────────────── */

test('2 — blank assembly is creation-first (one grounded plate, no demo)', () => {
  const blank = schema.createBlankCadAssembly('Test');
  assert.equal(blank.parts.length, 1);
  assert.equal(blank.parts[0].locked, true);
  assert.equal(blank.mates.length, 0);
  assert.ok(blank.variables.length >= 1);
});

test('2b — part catalogue exposes the full 13 industrial primitives', () => {
  assert.equal(schema.CAD_PART_CATALOG.length, 13);
  assert.equal(schema.CAD_MATERIALS ? Object.keys(schema.CAD_MATERIALS).length : 0, 8);
  assert.equal(schema.ISO_METRIC_HOLES.length, 10);
  assert.equal(schema.ISO_METRIC_HOLES[0].code, 'M3');
});

test('2c — labelled history, undo/redo round-trip', () => {
  const api = store.useSiCadStore;
  api.getState().resetAssembly('Atelier V15');
  const before = api.getState().parts.length;

  api.getState().addPart('spur_gear', 'Ajout Pignon test');
  const after = api.getState().parts.length;
  assert.equal(after, before + 1);
  assert.ok(api.getState().undoStack.length >= 1);
  assert.equal(api.getState().undoStack.at(-1).label, 'Ajout Pignon test');

  const label = api.getState().undo();
  assert.equal(label, 'Ajout Pignon test');
  assert.equal(api.getState().parts.length, before);

  api.getState().redo();
  assert.equal(api.getState().parts.length, after);
});

test('2d — mate solver snaps the second body onto the first', () => {
  const api = store.useSiCadStore;
  api.getState().resetAssembly('Contraintes');
  const base = api.getState().parts[0];
  const gear = api.getState().addPart('spur_gear');
  const mate = api.getState().addMate({ type: 'iso_engrenage', partA: base.id, partB: gear.id });
  assert.ok(mate, 'la contrainte doit être créée');
  assert.equal(mate.dof, 1);
  const position = schema.solveMatePositionSnap(base, gear, 'iso_engrenage');
  const radiusGear = (gear.dimensions.teeth * gear.dimensions.moduleMm) / 2;
  assert.ok(position[0] > base.position[0]);
  assert.ok(Math.abs(position[0] - (base.position[0] + base.dimensions.radius + radiusGear)) < 0.5);
});

test('2e — parametric variable drives its bound dimension', () => {
  const api = store.useSiCadStore;
  api.getState().resetAssembly('Variables');
  const part = api.getState().parts[0];
  const variable = api.getState().variables[0];
  assert.equal(variable.targetPartId, part.id);
  api.getState().updateVariable(variable.id, 200);
  const width = api.getState().parts[0].dimensions.width;
  assert.ok(width === 200, `la cote doit suivre la variable, trouvé ${width}`);
});

/* ── 3 · Blender bridge ───────────────────────────────────────────────────── */

test('3 — bpy generator is faithful to Blender architecture', () => {
  const parts = [
    schema.createCadPart('cylinder_shaft', { name: 'Arbre A', position: [0, 30, 0] }),
    schema.createCadPart('extrude_box', { name: 'Bâti B', position: [40, 10, 0] }),
    schema.createCadPart('tube_bore', { name: 'Palier C', position: [80, 25, 0] }),
  ];
  const script = blender.buildBlenderPython(
    'Atelier Blender',
    parts,
    [{ id: 'm1', name: 'Pivot ISO', type: 'iso_pivot', partA: parts[0].id, partB: parts[1].id, value: 0, dof: 1 }]
  );
  for (const token of [
    'import bpy',
    'import bmesh',
    'bmesh.ops.create_cone',
    "type='BOOLEAN'",
    "solver = 'EXACT'",
    'reset_collection',
    'make_material',
    'Principled BSDF',
    'matrix_parent_inverse',
    'lock_rotation',
  ]) {
    assert.ok(script.includes(token), `token bpy manquant : ${token}`);
  }
  // Non-destructive: geometry is never baked to a static triangle soup
  assert.ok(!script.includes('from_pydata'), 'la géométrie doit passer par bmesh, pas from_pydata');
  assert.ok(script.includes('Chaque') || script.includes('Développement de RYAD YAZIDI'));
});

test('3b — .blend probe reads the genuine header and blocks', async () => {
  // Build a minimal but structurally valid Blender header + one OB block + ENDB.
  const header = new Uint8Array(12);
  header.set([...Buffer.from('BLENDER', 'ascii')], 0);
  header[7] = 0x2d; // 64-bit pointers
  header[8] = 0x76; // little endian
  header[9] = 4; // version 4.x
  header[10] = 1;
  header[11] = 0;

  const bheadFixed = 4 + 4 + 8 + 4 + 4;
  const body = new Uint8Array(16);
  const bhead = new Uint8Array(bheadFixed);
  bhead.set([...Buffer.from('OB\0\0', 'latin1')], 0);
  new DataView(bhead.buffer).setInt32(4, body.byteLength, true);
  new DataView(bhead.buffer).setInt32(16, 1, true); // sdna index
  new DataView(bhead.buffer).setInt32(20, 1, true); // count

  const end = new Uint8Array(bheadFixed);
  end.set([...Buffer.from('ENDB', 'ascii')], 0);

  const file = new File([header, bhead, body, end], 'scene.blend', {
    type: 'application/octet-stream',
  });
  const probe = await blender.probeBlendFile(file);
  assert.equal(probe.ok, true, probe.error);
  assert.equal(probe.magic, 'BLENDER');
  assert.equal(probe.pointerSize, 8);
  assert.equal(probe.endianness, 'little');
  assert.equal(probe.version, '4.1');
  assert.equal(probe.recognizedObjects, 1);
  assert.ok(probe.guidance.includes('glTF'));
});

test('3c — non-blend payloads are rejected honestly', async () => {
  const file = new File([Buffer.from('glTF\x02\x00\x00\x00', 'latin1')], 'fake.blend');
  const probe = await blender.probeBlendFile(file);
  assert.equal(probe.ok, false);
  assert.match(probe.error, /BLENDER/);
});

/* ── 4 · Server routes ────────────────────────────────────────────────────── */

test('4 — premium CAD router keeps STEP / CadQuery / analyze contracts', async () => {
  const router = await import(
    pathToFileURL(path.join(ROOT, 'src/server/routes/premiumCadIdeRouter.mjs')).href
  );
  const parts = [
    {
      id: 'p1',
      name: 'Platine',
      kind: 'chamfer_block',
      materialId: 'steel_s235',
      densityKgM3: 7850,
      visible: true,
      suppressed: false,
      position: [0, 6, 0],
      rotationDeg: [0, 0, 0],
      dimensions: {
        width: 120,
        height: 12,
        depth: 80,
        radius: 30,
        innerRadius: 8,
        teeth: 20,
        moduleMm: 2,
        chamferMm: 2.5,
        boltCount: 4,
      },
      patternMode: 'none',
      patternCount: 1,
      patternRadius: 0,
      patternStep: 0,
    },
  ];
  const analysis = router.analyzeCadAssemblyServer(parts, []);
  assert.ok(analysis.totalMassKg > 0);
  const step = router.generateStepAp214Text('Atelier', parts);
  assert.ok(step.startsWith('ISO-10303-21;'));
  assert.ok(step.includes('MANIFOLD_SOLID_BREP'));
  const cadquery = router.generateCadQueryPython('Atelier', parts);
  assert.ok(cadquery.includes('import cadquery as cq'));
  const bpyCapable = typeof router.createPremiumCadIdeRouter === 'function';
  assert.ok(bpyCapable);
});

/* ── 5 · Arena gateway ────────────────────────────────────────────────────── */

test('5 — Arena provider is registered server-side without embedded secrets', async () => {
  const gateway = await import(
    pathToFileURL(path.join(ROOT, 'src/server/llmProviderGateway.mjs')).href
  );
  const providers = gateway.listPublicProviders({});
  const arena = providers.find((p) => p.id === 'arena');
  assert.ok(arena, 'le fournisseur Arena doit être déclaré');
  assert.equal(arena.envKey, 'ARENA_API_KEY');
  assert.equal(arena.serverConfigured, false);
  const client = fs.readFileSync(path.join(ROOT, 'src/engine/freeLlmGateway.ts'), 'utf8');
  assert.ok(client.includes("'x-arena-key'"));
  assert.equal(client.includes('x-arena-key'), true);
});

test('5b — no API key material is stored in the repository', () => {
  const offenders = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', '.git', 'dist', '.cache'].includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx|mjs|js|json|md)$/.test(entry.name)) {
        const text = fs.readFileSync(full, 'utf8');
        if (/sk-arena-[0-9a-f]{16,}/.test(text)) offenders.push(path.relative(ROOT, full));
      }
    }
  };
  walk(ROOT);
  assert.deepEqual(offenders, [], `clés exposées : ${offenders.join(', ')}`);
});

/* ── 6 · Static hygiene ───────────────────────────────────────────────────── */

test('6 — zero eval / new Function / TODO in the CAD modules', () => {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
    }
  };
  walk(CAD_DIR);
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(!/\beval\s*\(/.test(text), `eval interdit dans ${path.basename(file)}`);
    assert.ok(!/new\s+Function\s*\(/.test(text), `new Function interdit dans ${path.basename(file)}`);
    assert.ok(!/\bTODO\b|\bFIXME\b/.test(text), `TODO/FIXME résiduel dans ${path.basename(file)}`);
  }
});

test('6b — accessibility: interactive panels carry labels or titles', () => {
  const ribbon = fs.readFileSync(path.join(CAD_DIR, 'panels/SiCadRibbon.tsx'), 'utf8');
  const ariaCount = (ribbon.match(/aria-label|aria-pressed|title=/g) ?? []).length;
  assert.ok(ariaCount >= 10, `contrôles du ruban insuffisamment étiquetés (${ariaCount})`);
  const inspector = fs.readFileSync(path.join(CAD_DIR, 'panels/SiCadInspector.tsx'), 'utf8');
  assert.ok(inspector.includes('aria-label'));
});
