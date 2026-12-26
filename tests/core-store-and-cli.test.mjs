import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import { SysmlCopilotRequestSchema } from '../src/server/sysmlCopilotEngine.mjs';

const REPO_ROOT = process.cwd();
const TMP_BUNDLE = path.join(os.tmpdir(), `si-studio-v12-step1-${Date.now()}.mjs`);

let core;

test.before(async () => {
  await esbuild.build({
    entryPoints: [path.join(REPO_ROOT, 'src/core/index.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: TMP_BUNDLE,
    sourcemap: false,
    logLevel: 'silent',
    // Browser-only packages that should remain pure ESM or bundled cleanly
    external: ['canvas'],
    plugins: [
      {
        name: 'vite-query-assets',
        setup(build) {
          build.onResolve({ filter: /\?(url|raw|worker)$/ }, (args) => ({
            path: args.path,
            namespace: 'vite-asset',
          }));
          build.onLoad({ filter: /.*/, namespace: 'vite-asset' }, (args) => ({
            contents: `export default ${JSON.stringify(args.path)};`,
            loader: 'js',
          }));
        },
      },
    ],
    define: {
      'import.meta.env.VITE_SUPABASE_URL': '""',
      'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '""',
      'import.meta.env.DEV': 'false',
      'import.meta.env.PROD': 'true',
    },
  });
  core = await import(pathToFileURL(TMP_BUNDLE).href);
});

test.after(() => {
  try {
    if (fs.existsSync(TMP_BUNDLE)) fs.unlinkSync(TMP_BUNDLE);
  } catch {
    // ignore cleanup error
  }
});

test('1. Static audit: zero eval/new Function/VITE_GEMINI_API_KEY/TODO placeholders in ÉTAPE 1 files', () => {
  const files = [
    'src/core/store/siProjectSchema.ts',
    'src/core/store/useSIStudioStore.ts',
    'src/core/backend/persistenceManager.ts',
    'src/core/backend/MuseCLI.ts',
    'src/core/index.ts',
  ];
  for (const rel of files) {
    const content = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
    assert.ok(content.length > 100, `${rel} must be non-empty`);
    assert.equal(/\beval\s*\(/.test(content), false, `${rel} must not use eval()`);
    assert.equal(/\bnew\s+Function\b/.test(content), false, `${rel} must not use new Function`);
    assert.equal(content.includes('VITE_GEMINI_API_KEY'), false, `${rel} must not reference VITE_GEMINI_API_KEY`);
    assert.equal(/\/\/\s*(TODO|FIXME)\b/i.test(content), false, `${rel} must not contain TODO/FIXME stubs`);
    assert.equal(content.includes('reste du code inchangé'), false, `${rel} must not be truncated`);
  }
});

test('2. 6D kinematic & static torsors compute exact ISO 3952 free masks and helicoidale coupling', () => {
  const { buildTorsorsForJoint } = core;
  const screw = buildTorsorsForJoint({
    id: 'L1',
    name: 'Vis-Écrou',
    type: 'helicoidale',
    solid1: 'S0',
    solid2: 'S1',
    centerLabel: 'A',
    position: { x: 0, y: 0, z: 0 },
    axis: 'x',
    dof: { tx: 1, ty: 0, tz: 0, rx: 1, ry: 0, rz: 0 },
    ddl: 1,
    pitchMm: 5,
    confidence: 95,
    geometricCondition: 'Coaxialité axe x',
  });
  assert.equal(screw.cinematicTorsor.resultant[0], 'ωx_01');
  assert.equal(screw.cinematicTorsor.moment[0], '(5/2π)·ωx_01');
  assert.equal(screw.staticTorsor.moment[0], '-(5/2π)·X_01');
  assert.deepEqual(screw.cinematicTorsor.freeMask, [1, 0, 0, 1, 0, 0]);
});

test('3. Zustand + Zundo store builds real 4-bar closed loop (γ=1) and supports temporal undo/redo', () => {
  const { useSIStudioStore } = core;
  const st = useSIStudioStore.getState();
  st.resetToBlankProject('Bielle-Manivelle Test');
  // Normalize starting point to single fixed ground S0 with 0 joints
  st.mutateProject((p) => ({
    ...p,
    solids: [
      {
        id: 'S0',
        name: 'Bâti',
        shortName: 'S0',
        color: '#64748b',
        isGround: true,
        material: 'Fonte GS',
        massKg: 0,
        parts: ['Carter'],
        role: 'Bâti fixe',
      },
    ],
    joints: [],
  }));

  const s0Id = 'S0';
  const s1 = useSIStudioStore.getState().addSolid({ name: 'Manivelle' });
  const s2 = useSIStudioStore.getState().addSolid({ name: 'Bielle' });
  const s3 = useSIStudioStore.getState().addSolid({ name: 'Piston' });

  assert.equal(useSIStudioStore.getState().activeProject.solids.length, 4);

  useSIStudioStore.getState().addJoint({ type: 'pivot', solid1: s0Id, solid2: s1.id, axis: 'z', centerLabel: 'O' });
  useSIStudioStore.getState().addJoint({ type: 'pivot', solid1: s1.id, solid2: s2.id, axis: 'z', centerLabel: 'A' });
  useSIStudioStore.getState().addJoint({ type: 'pivot', solid1: s2.id, solid2: s3.id, axis: 'z', centerLabel: 'B' });
  useSIStudioStore.getState().addJoint({ type: 'glissiere', solid1: s3.id, solid2: s0Id, axis: 'x', centerLabel: 'C' });

  const after = useSIStudioStore.getState();
  assert.equal(after.analysis.N, 4);
  assert.equal(after.analysis.L, 4);
  assert.equal(after.analysis.gamma, 1); // γ = L - N + c = 4 - 4 + 1 = 1
  assert.equal(after.analysis.Ic, 4);    // 3 pivots (1) + 1 glissiere (1) = 4

  // Temporal undo/redo
  assert.ok(after.getHistoryCounts().past >= 4);
  assert.equal(useSIStudioStore.getState().undo(), true);
  assert.equal(useSIStudioStore.getState().activeProject.joints.length, 3);
  assert.equal(useSIStudioStore.getState().analysis.gamma, 0);

  assert.equal(useSIStudioStore.getState().redo(), true);
  assert.equal(useSIStudioStore.getState().activeProject.joints.length, 4);
  assert.equal(useSIStudioStore.getState().analysis.gamma, 1);

  // Joint TTL lock
  useSIStudioStore.getState().setJointLock('L1', 'Alice', 25000);
  assert.equal(useSIStudioStore.getState().roomSession.activeLocksCount, 1);
  useSIStudioStore.getState().setJointLock('L1', undefined);
  assert.equal(useSIStudioStore.getState().roomSession.activeLocksCount, 0);
});

test('4. Lossless canonical adapter round-trip & Zod v4 JSON export/import validation', () => {
  const { useSIStudioStore, mechaProjectToSIState, siStateToMechaProject } = core;
  const st = useSIStudioStore.getState();
  st.addCadOperation({ name: 'Arbre primaire', type: 'extrude', params: { radiusMm: 12, lengthMm: 80 } });
  st.setIde3dScript({ code: 'var box = Cad.Box(40, 20, 10);', lastCompiledMeshIds: ['m1'], lastCompileMs: 4.2 });

  const proj = useSIStudioStore.getState().activeProject;
  const si = mechaProjectToSIState(proj, useSIStudioStore.getState().siState);
  const back = siStateToMechaProject(si, proj);
  assert.equal(back.solids.length, proj.solids.length);
  assert.equal(back.joints.length, proj.joints.length);

  const json = useSIStudioStore.getState().exportCanonicalJson();
  const bad = useSIStudioStore.getState().importCanonicalJson('{"schemaVersion":"wrong"}');
  assert.equal(bad.ok, false);

  const good = useSIStudioStore.getState().importCanonicalJson(json);
  assert.equal(good.ok, true);
  assert.equal(useSIStudioStore.getState().siState.cadOperations.length, 1);
});

test('5. Real OMG XMI 2.5.1 + SysML v1.6 XML serializer produces valid escaped XML', () => {
  const { useSIStudioStore, serializeProjectToXmi25 } = core;
  useSIStudioStore.getState().syncIsoToSysml();
  const project = useSIStudioStore.getState().activeProject;
  const xml = serializeProjectToXmi25(project);

  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('xmi:version="2.5.1"'));
  assert.ok(xml.includes('xmlns:sysml="http://www.omg.org/spec/SysML/20181001/SysML"'));
  assert.ok(xml.includes('02_Structure_BDD'));
  assert.ok(xml.includes('04_Kinematics_ISO3952'));
  assert.ok(xml.includes('<sysml:Block '));
  assert.ok(xml.trim().endsWith('</xmi:XMI>'));
});

test('6. Offline-first persistenceManager (IndexedDB fallback, checkpoints, sync queue, vault diagnostics)', async () => {
  const { persistenceManager, resetMemoryPersistenceForTests, useSIStudioStore } = core;
  resetMemoryPersistenceForTests();

  const { activeProject, siState } = useSIStudioStore.getState();
  const saved = await persistenceManager.saveLocalProjectSnapshot(activeProject, siState);
  assert.equal(saved.projectId, activeProject.id);
  assert.equal(saved.backend, 'memory');

  const loaded = await persistenceManager.loadLocalProjectSnapshot(activeProject.id);
  assert.ok(loaded);
  assert.equal(loaded.name, activeProject.name);

  const ckpt = await persistenceManager.saveLocalVersionCheckpoint(activeProject, siState, 'Avant Jury TIPE');
  const ckpts = await persistenceManager.listLocalVersionCheckpoints(activeProject.id);
  assert.equal(ckpts.length, 1);
  assert.equal(ckpts[0].id, ckpt.id);

  // Offline sync queue deduplicates same (projectId, workspaceId)
  await persistenceManager.enqueuePendingCloudSync({
    projectId: activeProject.id,
    workspaceId: 'ws-1',
    userId: 'u-1',
    isSpark: false,
    mechaProject: activeProject,
  });
  await persistenceManager.enqueuePendingCloudSync({
    projectId: activeProject.id,
    workspaceId: 'ws-1',
    userId: 'u-1',
    isSpark: false,
    mechaProject: activeProject,
  });
  const q = await persistenceManager.getPendingCloudSyncQueue();
  assert.equal(q.length, 1);

  const diag = await persistenceManager.getApiKeyVaultDiagnostics();
  assert.equal(diag.hasKey, false);
  assert.equal(diag.algorithm, 'none');
});

test('7. MuseCLI tokenizer & real command execution suite', async () => {
  const { tokenizeMuseCommand, executeMuseCliCommand, useSIStudioStore } = core;

  assert.deepEqual(
    tokenizeMuseCommand('save --checkpoint "Version Jury 2026" --local'),
    ['save', '--checkpoint', 'Version Jury 2026', '--local']
  );

  const downloads = [];
  let navigatedWorkshop = null;
  let navigatedSubTab = null;
  let sparkPrompt = null;
  const ctx = {
    downloadImpl: (filename, content, mime) => downloads.push({ filename, bytes: content.length, mime, content }),
    onSelectWorkshop: (w) => { navigatedWorkshop = w; },
    onOpenAdvancedModeling: (tab) => { navigatedWorkshop = 'modeling'; navigatedSubTab = tab; },
    onRunSparkPrompt: (p) => { sparkPrompt = p; },
    fetchImpl: async (url) => {
      if (String(url).includes('/api/v1/health')) {
        return new Response(JSON.stringify({ ok: true, framework: 'express@5' }), { status: 200 });
      }
      return new Response('', { status: 404 });
    },
  };

  const rHelp = await executeMuseCliCommand('help', ctx);
  assert.equal(rHelp.exitCode, 0);
  assert.ok(rHelp.lines.some((l) => l.text.includes('solve --fmd')));

  const rStatus = await executeMuseCliCommand('status', ctx);
  assert.equal(rStatus.exitCode, 0);
  assert.ok(rStatus.lines.some((l) => l.text.includes('ISO 3952')));

  const rSolve = await executeMuseCliCommand('solve --fmd --q 45', ctx);
  assert.equal(rSolve.exitCode, 0);
  assert.ok(rSolve.lines[0].text.includes('q=45'));
  assert.equal(useSIStudioStore.getState().lastFmdSolve.qAngleDeg, 45);

  const rParam = await executeMuseCliCommand('param --q 120 --speed 2 --play', ctx);
  assert.equal(rParam.exitCode, 0);
  assert.equal(useSIStudioStore.getState().siState.actuators.qAngleDeg, 120);
  assert.equal(useSIStudioStore.getState().siState.actuators.isPlaying, true);

  const rSync = await executeMuseCliCommand('sync --iso-sysml', ctx);
  assert.equal(rSync.exitCode, 0);

  const rAudit = await executeMuseCliCommand('audit --tipe', ctx);
  assert.equal(rAudit.exitCode, 0);
  assert.ok(rAudit.lines[0].text.includes('AUDIT TIPE'));

  const rXmi = await executeMuseCliCommand('export --xmi', ctx);
  assert.equal(rXmi.exitCode, 0);
  assert.ok(rXmi.exportedArtifact.filename.endsWith('.xmi'));

  const rStep = await executeMuseCliCommand('export --step', ctx);
  assert.equal(rStep.exitCode, 0);
  assert.ok(rStep.exportedArtifact.content.includes('ISO-10303-21'));

  const rSvg = await executeMuseCliCommand('export --svg', ctx);
  assert.equal(rSvg.exitCode, 0);
  assert.ok(rSvg.exportedArtifact.content.includes('<svg'));

  const rJson = await executeMuseCliCommand('export --json', ctx);
  assert.equal(rJson.exitCode, 0);
  assert.ok(JSON.parse(rJson.exportedArtifact.content).schemaVersion === 'si-studio-v12');

  const rSave = await executeMuseCliCommand('save --checkpoint "Jalon 1"', ctx);
  assert.equal(rSave.exitCode, 0);

  const rSnaps = await executeMuseCliCommand('snapshots', ctx);
  assert.equal(rSnaps.exitCode, 0);

  const rOpen = await executeMuseCliCommand('open sicad', ctx);
  assert.equal(rOpen.exitCode, 0);
  assert.equal(navigatedWorkshop, 'si-cad');
  assert.equal(navigatedSubTab, null);

  const rAgent = await executeMuseCliCommand('agent --run "Réducteur épicycloïdal ratio 4:1"', ctx);
  assert.equal(rAgent.exitCode, 0);
  assert.equal(sparkPrompt, 'Réducteur épicycloïdal ratio 4:1');

  const rHealth = await executeMuseCliCommand('api health', ctx);
  assert.equal(rHealth.exitCode, 0);
  assert.ok(rHealth.lines[0].text.includes('200 OK'));

  let museCopilotRequest;
  const rCopilot = await executeMuseCliCommand('copilot Vérifier la cohérence SysML', {
    geminiConfig: { apiKey: 'test-only-muse-key' },
    fetchImpl: async (url, init) => {
      assert.equal(url, '/api/v1/sysml-copilot');
      assert.equal(init.headers['x-gemini-key'], 'test-only-muse-key');
      museCopilotRequest = JSON.parse(init.body);
      return new Response(JSON.stringify({
        ok: true,
        mode: 'deterministic-fallback',
        provider: 'local-mbse-kernel',
        data: { summary: 'Audit SysML local reçu.' },
        warning: 'Aucun fournisseur live configuré.',
      }), { status: 200 });
    },
  });
  assert.equal(rCopilot.exitCode, 0);
  assert.equal(rCopilot.lines[0].text, 'Audit SysML local reçu.');
  assert.ok(rCopilot.lines.some((line) => line.kind === 'warn'));
  const checkedMuseRequest = SysmlCopilotRequestSchema.safeParse(museCopilotRequest);
  assert.equal(checkedMuseRequest.success, true, 'Muse must send the exact SysML endpoint contract');
  assert.equal(checkedMuseRequest.data.message, 'Vérifier la cohérence SysML');
  assert.equal(checkedMuseRequest.data.projectContext.id, useSIStudioStore.getState().activeProject.id);

  const rClear = await executeMuseCliCommand('clear', ctx);
  assert.equal(rClear.clearTerminal, true);

  const rBad = await executeMuseCliCommand('does-not-exist', ctx);
  assert.equal(rBad.exitCode, 127);

  assert.equal(downloads.length, 4);
});

test('8. Arduino Studio project model validates electrical references and persists through IndexedDB fallback', async () => {
  const project = core.createArduinoStudioProject({ id: 'arduino-model-test', name: 'Test Uno', now: '2026-01-01T00:00:00.000Z' });
  assert.equal(project.schemaVersion, 1);
  assert.equal(core.getArduinoBoardProfile('uno-r3').digitalPins.length, 14);
  assert.equal(core.getArduinoBoardProfile('esp32-generic').status, 'needs-exact-variant');

  const linkedProject = {
    ...project,
    components: [{
      id: 'component-r1', reference: 'R1', name: 'Résistance', kind: 'resistor', value: '220 Ω',
      properties: { tolerance: '5%' }, position: { x: 0, y: 0 }, rotationDeg: 0,
      pins: [
        { id: 'pin-r1-1', name: '1', electricalType: 'passive', capabilities: [] },
        { id: 'pin-r1-2', name: '2', electricalType: 'passive', capabilities: [] },
      ],
    }],
    electricalNodes: [{ id: 'node-1', pinIds: ['pin-r1-1', 'pin-r1-2'], label: 'N$1' }],
    connections: [{ id: 'connection-1', fromPinId: 'pin-r1-1', toPinId: 'pin-r1-2', nodeId: 'node-1' }],
  };
  const valid = core.validateArduinoStudioProject(linkedProject);
  assert.equal(valid.ok, true);
  const saved = await core.saveArduinoStudioProject(linkedProject);
  assert.equal(saved.project.id, 'arduino-model-test');
  const restored = await core.loadArduinoStudioProject('arduino-model-test');
  assert.equal(restored.connections[0].nodeId, 'node-1');
  assert.equal((await core.listArduinoStudioProjects()).some((row) => row.id === 'arduino-model-test'), true);

  const broken = {
    ...linkedProject,
    connections: [{ id: 'connection-2', fromPinId: 'pin-r1-1', toPinId: 'missing-pin', nodeId: 'node-1' }],
  };
  assert.equal(core.validateArduinoStudioProject(broken).ok, false);
  await assert.rejects(() => core.saveArduinoStudioProject(broken), /n’existe pas/);
});

test('9. FMD validation propagates invalid and approximate states to the store and Muse CLI', async () => {
  const { useSIStudioStore, executeMuseCliCommand } = core;
  useSIStudioStore.getState().resetToBlankProject('FMD validation regression');
  const base = useSIStudioStore.getState().activeProject;

  const invalidProject = {
    ...base,
    id: 'fmd-invalid-slider',
    kinematics: {
      ...base.kinematics,
      preset: 'slider-crank',
      dimensions: { R: 120, L: 60 },
      segments: [],
    },
  };
  useSIStudioStore.getState().hydrateFromMechaProject(invalidProject, { resetHistory: true, silent: true });
  const invalid = useSIStudioStore.getState().runFmdSolve(90);
  assert.equal(invalid.validationStatus, 'invalid');
  assert.equal(invalid.residualMm, Number.POSITIVE_INFINITY);
  assert.equal(invalid.converged, false);
  assert.equal(invalid.solvedJointCount, 0, 'an invalid snapshot must not borrow joints from the PBD fallback');
  assert.equal(invalid.segmentCount, 0);
  const invalidCli = await executeMuseCliCommand('solve --fmd --q 90', {});
  assert.match(invalidCli.lines[0].text, /INVALIDE/);
  assert.match(invalidCli.lines[0].text, /err=Infinity/);

  const approximateProject = {
    ...base,
    id: 'fmd-approximate-slider',
    kinematics: {
      ...base.kinematics,
      preset: 'slider-crank',
      dimensions: { R: 42, L: 140 },
      segments: [
        { solidId: 'S1', from: { x: 0, y: 0, z: 0 }, to: { x: 42, y: 0, z: 0 }, kind: 'bar' },
        { solidId: 'S2', from: { x: 42, y: 0, z: 0 }, to: { x: 182, y: 0, z: 0 }, kind: 'bar' },
      ],
    },
  };
  useSIStudioStore.getState().hydrateFromMechaProject(approximateProject, { resetHistory: true, silent: true });
  const approximate = useSIStudioStore.getState().runFmdSolve(0);
  assert.equal(approximate.validationStatus, 'approximate');
  assert.equal(approximate.converged, false, 'a small closure residual does not promote a closed loop to exact FK');
  assert.ok(approximate.solvedJointCount > 0);
  assert.ok(approximate.segmentCount > 0);
  const approximateCli = await executeMuseCliCommand('solve --fmd --q 0', {});
  assert.match(approximateCli.lines[0].text, /APPROXIMATIF/);
});
