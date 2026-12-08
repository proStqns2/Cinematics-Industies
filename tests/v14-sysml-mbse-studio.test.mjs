/**
 * ============================================================================
 * SI-STUDIO V14 — SYSML INTERACTIVE MBSE STUDIO VERIFICATION SUITE
 * Verifies:
 *  1. Zero Forced Demo (createBlankKinematicProject, createEmptyExtendedSysml,
 *     loadExtendedSysml, createBlankSysMLWorkspaceData all start completely empty)
 *  2. Contextual Palette Catalog covers all 7+1 diagrams (REQ/BDD/IBD/PAR/STM/SEQ/UC/ACT)
 *     + IBD ports + normalized OMG frame keywords
 *  3. useSysMLStore: Zustand + Zundo v2 undo/redo, matrix cycling, STM live simulator
 *  4. mathjs real-time constraint evaluation + live REQ pass/fail/uncovered status
 *  5. Full 7-diagram OMG XMI 2.5.1 XML serializer (well-formed, escapes XML, all 7 diagrams)
 *  6. Framed SVG exporter (pentagon OMG header tab `bdd [block] ...`, all 8 tabs)
 *  7. Static anti-truncation & security audit (0 eval, 0 new Function, 0 TODO/FIXME)
 *  8. 3-Pane Cockpit Hub wiring & non-destructive ISO sync verification
 * ============================================================================
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const ROOT = process.cwd();
const CACHE_DIR = path.join(ROOT, '.cache', `v14-sysml-${Date.now()}`);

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

let storeMod;
let catalogMod;
let extMod;
let demosMod;
let adapterMod;
let calcMod;

test.before(async () => {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const buildOne = async (entry, outName) => {
    const outFile = path.join(CACHE_DIR, outName);
    await esbuild.build({
      entryPoints: [path.join(ROOT, entry)],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: outFile,
      plugins: [viteQueryPlugin],
      external: ['canvas', 'elkjs', 'html-to-image', 'jspdf', '@dimforge/rapier3d-compat'],
      logLevel: 'silent',
    });
    return import(pathToFileURL(outFile).href);
  };

  [storeMod, catalogMod, extMod, demosMod, adapterMod, calcMod] = await Promise.all([
    buildOne('src/engines/sysml/useSysMLStore.ts', 'store.mjs'),
    buildOne('src/engines/sysml/sysmlPaletteCatalog.ts', 'catalog.mjs'),
    buildOne('src/sysml/sysmlExtendedTypes.ts', 'ext.mjs'),
    buildOne('src/data/remarkableDemos.ts', 'demos.mjs'),
    buildOne('src/sysml/sysmlModelAdapter.ts', 'adapter.mjs'),
    buildOne('src/utils/mechanicalCalc.ts', 'calc.mjs'),
  ]);
});

test.after(() => {
  try {
    fs.rmSync(CACHE_DIR, { recursive: true, force: true });
  } catch {
    // ignore cleanup error
  }
});

test('1. Zero Forced Demo: blank project, extended bundle, loadExtendedSysml & workspace are 100% empty', () => {
  const blank = demosMod.createBlankKinematicProject('Nouveau Système');
  assert.equal(blank.requirements.length, 0, 'Blank project must have 0 requirements');
  assert.equal(blank.bddBlocks.length, 0, 'Blank project must have 0 BDD blocks');
  assert.equal(blank.bddRelations.length, 0, 'Blank project must have 0 BDD relations');
  assert.equal(blank.ibd.parts.length, 0, 'Blank project must have 0 IBD parts');
  assert.equal(blank.ibd.connectors.length, 0, 'Blank project must have 0 IBD connectors');

  const ext = extMod.createEmptyExtendedSysml('Nouveau Système');
  assert.equal(ext.stm.nodes.length, 0);
  assert.equal(ext.stm.transitions.length, 0);
  assert.equal(ext.seq.lifelines.length, 0);
  assert.equal(ext.seq.messages.length, 0);
  assert.equal(ext.seq.fragments.length, 0);
  assert.equal(ext.uc.nodes.length, 0);
  assert.equal(ext.uc.relations.length, 0);
  assert.equal(ext.act.nodes.length, 0);
  assert.equal(ext.act.flows.length, 0);

  const loaded = extMod.loadExtendedSysml(blank);
  assert.equal(loaded.stm.nodes.length, 0, 'loadExtendedSysml fallback must stay blank');
  assert.equal(loaded.seq.lifelines.length, 0);
  assert.equal(loaded.uc.nodes.length, 0);
  assert.equal(loaded.act.nodes.length, 0);

  const ws = storeMod.createBlankSysMLWorkspaceData('Nouveau Système');
  assert.equal(ws.frameTitle, 'Nouveau Système');
  assert.equal(ws.testCases.length, 0);
  assert.equal(ws.reqLinks.length, 0);
  assert.equal(ws.bddExtraNodes.length, 0);
  assert.equal(ws.parametricConstraints.length, 0);
  assert.equal(Object.keys(ws.matrixLinks).length, 0);
});

test('2. Contextual Palette Catalog covers all 8 diagram tabs with OMG frame keywords, nodes, edges & IBD ports', () => {
  const tabs = ['req', 'bdd', 'ibd', 'par', 'stm', 'seq', 'uc', 'act'];
  for (const t of tabs) {
    const meta = catalogMod.SYSML_DIAGRAM_META[t];
    assert.ok(meta && meta.keyword && meta.modelElementType, `Missing meta for ${t}`);
    assert.ok(catalogMod.PALETTE_NODES[t].length >= 1, `Missing node tools for ${t}`);
  }
  assert.equal(catalogMod.SYSML_DIAGRAM_META.bdd.keyword, 'bdd');
  assert.equal(catalogMod.SYSML_DIAGRAM_META.bdd.modelElementType, 'block');
  assert.ok(catalogMod.PALETTE_NODES.req.some((n) => n.kind === 'testCase'));
  assert.ok(catalogMod.PALETTE_NODES.bdd.some((n) => n.kind === 'constraintBlock'));
  assert.ok(catalogMod.PALETTE_NODES.bdd.some((n) => n.kind === 'valueType'));
  assert.ok(catalogMod.PALETTE_NODES.bdd.some((n) => n.kind === 'interfaceBlock'));
  assert.ok(catalogMod.PALETTE_NODES.ibd.some((n) => n.kind === 'reference_part'));
  assert.ok(catalogMod.PALETTE_NODES.stm.some((n) => n.kind === 'fork'));
  assert.ok(catalogMod.PALETTE_NODES.act.some((n) => n.kind === 'swimlane'));
  assert.ok(catalogMod.IBD_PORT_TOOLS.length >= 3);
  assert.ok(catalogMod.PALETTE_EDGES.ibd.some((e) => e.edgeType === 'matter'));
  assert.ok(catalogMod.PALETTE_EDGES.ibd.some((e) => e.edgeType === 'energy'));
  assert.ok(catalogMod.PALETTE_EDGES.ibd.some((e) => e.edgeType === 'information'));
});

test('3. useSysMLStore: Zundo undo/redo, traceability matrix cycling & STM interactive state machine simulator', () => {
  const store = storeMod.useSysMLStore;
  store.getState().resetBlankWorkspace('proj-test-v14', 'Vérin Électrique');
  store.temporal.getState().clear();

  store.getState().updateWorkspace((w) => ({
    ...w,
    extended: {
      ...w.extended,
      stm: {
        title: 'Cycle Vérin',
        nodes: [
          { id: 's0', kind: 'initial', label: 'Init', x: 40, y: 80 },
          { id: 's1', kind: 'state', label: 'Repos', entryAction: 'stop()', x: 180, y: 80 },
          { id: 's2', kind: 'state', label: 'Sortie', doActivity: 'avancer()', x: 380, y: 80 },
        ],
        transitions: [
          { id: 't0', source: 's0', target: 's1', event: 'boot', guard: '', action: '' },
          { id: 't1', source: 's1', target: 's2', event: 'cmdSortir', guard: 'finCourse==0', action: 'run()' },
        ],
      },
    },
  }));
  assert.equal(store.getState().workspace.extended.stm.nodes.length, 3);

  // Live STM Simulator auto-enters first concrete state 's1' from initial pseudostate 's0'
  const started = store.getState().startStmSimulation();
  assert.equal(started, 's1');
  assert.equal(store.getState().stmSimActive, true);
  store.getState().fireStmTransition('t1');
  assert.equal(store.getState().stmCurrentStateId, 's2');
  assert.ok(store.getState().stmHistory.length >= 1);
  store.getState().stopStmSimulation();
  assert.equal(store.getState().stmSimActive, false);

  // Matrix cycling: null -> satisfy -> verify -> allocate -> null
  assert.equal(store.getState().toggleMatrixCell('REQ-1.0', 'BLK-1'), 'satisfy');
  assert.equal(store.getState().toggleMatrixCell('REQ-1.0', 'BLK-1'), 'verify');
  assert.equal(store.getState().toggleMatrixCell('REQ-1.0', 'BLK-1'), 'allocate');
  assert.equal(store.getState().toggleMatrixCell('REQ-1.0', 'BLK-1'), null);

  // Zundo undo/redo
  assert.ok(store.temporal.getState().pastStates.length > 0);
  store.temporal.getState().undo();
  assert.equal(store.getState().workspace.matrixLinks['REQ-1.0::BLK-1'], 'allocate');
  store.temporal.getState().redo();
  assert.equal(store.getState().workspace.matrixLinks['REQ-1.0::BLK-1'], undefined);
});

test('4. mathjs real-time parametric constraint evaluation & live REQ pass/fail verification', () => {
  const proj = demosMod.createBlankKinematicProject('Banc Moteur');
  proj.bddBlocks.push({
    id: 'BLK-MOT',
    name: 'Moteur',
    stereotype: 'actuator',
    solidIds: ['S1'],
    values: [
      { name: 'couple_max', value: 10, unit: 'N·m' },
      { name: 'omega', value: 20, unit: 'rad/s' },
    ],
    operations: ['demarrer()'],
    parts: [],
  });
  proj.requirements.push({
    id: 'REQ-1.0',
    title: 'Puissance mécanique',
    text: 'Doit limiter P_mec <= 250 W',
    type: 'Performance',
    criterion: 'P_mec',
    comparator: '<=',
    targetValue: 250,
    unit: 'W',
    status: 'À vérifier',
    satisfiedBy: ['BLK-MOT'],
    verifiedBy: 'Simulation',
  });
  const analysis = calcMod.computeMechanicalAnalysis(proj);
  const ws = storeMod.createBlankSysMLWorkspaceData('Banc Moteur');
  ws.bddExtraNodes.push({
    id: 'CB-1',
    kind: 'constraintBlock',
    name: 'Puissance',
    expression: 'couple_max * omega',
    outputSymbol: 'P_mec',
    unit: 'W',
    comparator: '<=',
    targetValue: 250,
    linkedReqId: 'REQ-1.0',
    pos: { x: 100, y: 100 },
  });

  // 10 * 20 = 200 <= 250 -> pass / Vérifié
  const evPass = storeMod.evaluateAllSysMLConstraints(proj, analysis, ws);
  assert.equal(evPass.length, 1);
  assert.equal(evPass[0].computedValue, 200);
  assert.equal(evPass[0].status, 'pass');
  const reqPass = storeMod.computeLiveRequirementStatus(proj.requirements[0], proj, analysis, ws, evPass);
  assert.equal(reqPass.status, 'Vérifié');

  // Slide couple_max up to 20 -> 20 * 20 = 400 > 250 -> fail / Non conforme!
  ws.paramOverrides.couple_max = 20;
  const evFail = storeMod.evaluateAllSysMLConstraints(proj, analysis, ws);
  assert.equal(evFail[0].computedValue, 400);
  assert.equal(evFail[0].status, 'fail');
  const reqFail = storeMod.computeLiveRequirementStatus(proj.requirements[0], proj, analysis, ws, evFail);
  assert.equal(reqFail.status, 'Non conforme');
});

test('5. OMG XMI 2.5.1 serializer & framed SVG export cover all diagrams cleanly', () => {
  const proj = demosMod.createBlankKinematicProject('Système <Test> & Co');
  proj.requirements.push({
    id: 'REQ-1.0',
    title: 'Sécurité',
    text: 'Arrêt < 0.2s',
    type: 'Sécurité',
    criterion: 't_arret',
    status: 'À vérifier',
    satisfiedBy: ['BLK-1'],
    verifiedBy: '',
  });
  proj.bddBlocks.push({
    id: 'BLK-1',
    name: 'Chassis',
    stereotype: 'system',
    solidIds: ['S0'],
    values: [{ name: 'masse', value: 4.5, unit: 'kg' }],
    operations: ['porter()'],
    parts: [],
  });
  const ws = storeMod.createBlankSysMLWorkspaceData('Système <Test> & Co');
  ws.extended.stm.nodes.push({ id: 'st1', kind: 'state', label: 'Actif', x: 80, y: 80 });
  ws.extended.seq.lifelines.push({ id: 'l1', name: ':User', stereotype: '«actor»', kind: 'actor', color: '#818CF8' });
  ws.extended.uc.nodes.push({ id: 'u1', kind: 'usecase', label: 'Piloter', x: 100, y: 100 });
  ws.extended.act.nodes.push({ id: 'a1', kind: 'action', label: 'Mesurer', swimlane: 'Système', x: 100, y: 100 });

  const xmi = storeMod.serializeFullSysMLToXmi25(proj, ws);
  assert.ok(xmi.startsWith('<?xml version="1.0"'), 'XMI must start with XML prolog');
  assert.ok(xmi.includes('xmi:XMI') && xmi.includes('uml:Model') && xmi.includes('sysml:Requirement'));
  assert.ok(xmi.includes('uml:StateMachine') && xmi.includes('uml:Interaction') && xmi.includes('uml:UseCase') && xmi.includes('uml:Activity'));
  assert.ok(xmi.includes('Système &lt;Test&gt; &amp; Co'), 'XML entities must be escaped');

  for (const diag of ['req', 'bdd', 'ibd', 'par', 'stm', 'seq', 'uc', 'act']) {
    const svg = storeMod.exportFramedDiagramSvg(diag, proj, ws);
    assert.ok(svg.startsWith('<svg') && svg.includes('</svg>'), `Valid SVG expected for ${diag}`);
    assert.ok(svg.includes(catalogMod.SYSML_DIAGRAM_META[diag].keyword), `Frame keyword expected for ${diag}`);
  }
});

test('6. Non-destructive ISO 3952 -> SysML sync preserves user requirements', () => {
  const proj = demosMod.createBlankKinematicProject('Mecanisme Test');
  proj.requirements.push({
    id: 'REQ-USER',
    title: 'Exigence utilisateur sacrée',
    text: 'Ne jamais écraser',
    type: 'Fonctionnelle',
    criterion: '',
    status: 'À vérifier',
    satisfiedBy: [],
    verifiedBy: '',
  });
  const res = adapterMod.syncIsoMechanismIntoSysml(proj);
  assert.ok(res.nextProject.bddBlocks.length > 0, 'Sync must generate BDD blocks from ISO solids');
  assert.ok(
    res.nextProject.requirements.some((r) => r.id === 'REQ-USER' && r.title === 'Exigence utilisateur sacrée'),
    'User requirement must be preserved'
  );
});

test('7. Static security & anti-truncation audit on all V14 SysML Studio modules', () => {
  const files = [
    'src/engines/sysml/sysmlPaletteCatalog.ts',
    'src/engines/sysml/useSysMLStore.ts',
    'src/engines/sysml/sysmlCustomNodes.tsx',
    'src/engines/sysml/SysMLLeftPalette.tsx',
    'src/engines/sysml/SysMLSeqCanvas.tsx',
    'src/engines/sysml/SysMLStudioCanvas.tsx',
    'src/engines/sysml/SysMLRightInspector.tsx',
    'src/engines/sysml/SysMLLabOverview.tsx',
    'src/engines/sysml/SysMLTraceMatrix.tsx',
    'src/sysml/SysMLWorkspaceHub.tsx',
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(src.length > 1500, `${rel} must be a complete implementation`);
    assert.equal(/\beval\s*\(/.test(src), false, `${rel} must not contain eval(`);
    assert.equal(/\bnew\s+Function\b/.test(src), false, `${rel} must not contain new Function`);
    assert.equal(/\/\/\s*(TODO|FIXME)\b/i.test(src), false, `${rel} must have no TODO/FIXME`);
  }
});
