import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  addElementToProject,
  buildTraceabilityMatrix,
  traceabilityMatrixToCsv,
  createBlankProject,
  createMagicGridScaffold,
  DIAGRAMS,
  evaluateSafeExpression,
  makeAnalysisRecord,
  makeElement,
  makeRelationship,
  makeRevision,
  validateProject,
  WORKSPACE_AREAS,
} from '../src/apps/sysml-advanced/model.ts';
import {
  analyzeExternalFlow,
  calculateAxialStress,
  estimateSpatialMobility,
  solveLumpedAdiabatic,
} from '../src/apps/sysml-advanced/calculations.ts';
import {
  AREA_SUMMARIES,
  DIAGRAM_RELATION,
  DIAGRAM_RELATION_OPTIONS,
} from '../src/apps/sysml-advanced/workspace-config.ts';

test('workspace configuration covers every area and diagram with valid default relations', () => {
  assert.equal(Object.keys(AREA_SUMMARIES).length, WORKSPACE_AREAS.length);
  assert.equal(Object.keys(DIAGRAM_RELATION).length, DIAGRAMS.length);
  assert.deepEqual(Object.keys(DIAGRAM_RELATION).sort(), Object.keys(DIAGRAM_RELATION_OPTIONS).sort());
  for (const [diagram, relation] of Object.entries(DIAGRAM_RELATION)) {
    assert.ok(DIAGRAM_RELATION_OPTIONS[diagram].includes(relation), `${diagram} default relation is selectable`);
    assert.ok(DIAGRAM_RELATION_OPTIONS[diagram].length > 0, `${diagram} has relation choices`);
  }
});

test('navigation excludes unimplemented engineering, behavior, and safety placeholder workspaces', () => {
  const ids = WORKSPACE_AREAS.map((area) => area.id);
  assert.deepEqual(ids, ['project', 'model', 'uml', 'requirements', 'physics', 'interop']);
  const appSource = fs.readFileSync(new URL('../src/apps/sysml-advanced/SysMLAdvancedApp.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(appSource, /Independent workspace module|Chat Copilot|Copilot not yet connected/);
});

test('new projects are genuinely empty and pass the versioned schema', () => {
  const project = createBlankProject();
  assert.equal(project.semantic.elements.length, 0);
  assert.equal(project.semantic.packages.length, 0);
  assert.equal(project.analyses.length, 0);
  assert.equal(project.executionJobs.length, 0);
  assert.equal(project.views.length, 9);
});

test('MagicGrid scaffold creates only package structure and is idempotent', () => {
  const project = createMagicGridScaffold(createBlankProject());
  assert.equal(project.semantic.packages.length, 14);
  assert.equal(project.semantic.elements.length, 0);
  assert.equal(createMagicGridScaffold(project).semantic.packages.length, 14);
});

test('same model element identity can be reused across diagram views', () => {
  const block = makeElement('block', 'Power unit');
  const project = addElementToProject(createBlankProject(), block, 'bdd');
  const ibdView = project.views.find((view) => view.kind === 'ibd');
  const updated = {
    ...project,
    views: project.views.map((view) => view.kind === 'ibd'
      ? { ...view, elementIds: [...view.elementIds, block.id], positions: { ...view.positions, [block.id]: { x: 20, y: 30 } } }
      : view),
  };
  assert.equal(updated.semantic.elements.length, 1);
  assert.equal(updated.views.find((view) => view.kind === 'bdd').elementIds[0], updated.views.find((view) => view.kind === 'ibd').elementIds[0]);
  assert.equal(ibdView.elementIds.length, 0);
});

test('traceability matrix counts direct satisfy and verify links exactly and exports safe CSV', () => {
  const req = makeElement('requirement', '=REQ-1, "quoted"', { code: 'REQ-1', text: 'The system shall work.' });
  const uncovered = makeElement('requirement', 'REQ-2', { code: 'REQ-2', text: 'The system shall be safe.' });
  const block = makeElement('block', 'Controller');
  const testCase = makeElement('testCase', 'Acceptance test');
  let project = createBlankProject();
  for (const element of [req, uncovered, block, testCase]) project = addElementToProject(project, element, 'req');
  project = {
    ...project,
    semantic: { ...project.semantic, relationships: [
      makeRelationship('satisfy', req.id, block.id),
      makeRelationship('verify', testCase.id, req.id),
      makeRelationship('deriveReqt', uncovered.id, req.id),
    ] },
  };
  const matrix = buildTraceabilityMatrix(project);
  assert.equal(matrix.coveragePercent, 50);
  const row = matrix.rows.find((candidate) => candidate.requirementId === req.id);
  assert.equal(row.covered, true);
  assert.deepEqual(row.satisfyBlocks, ['Controller']);
  assert.deepEqual(row.verifyTests, ['Acceptance test']);
  assert.equal(row.impactElementIds.length, 3);
  const csv = traceabilityMatrixToCsv(matrix);
  assert.match(csv, /"'=REQ-1, ""quoted"""/);
  assert.match(csv, /"Controller"/);
  assert.match(csv, /"yes"/);
});

test('restricted arithmetic evaluator respects precedence and rejects executable expressions', () => {
  assert.equal(evaluateSafeExpression('P1 + P2 * 2', { P1: 3, P2: 4 }), 11);
  assert.equal(evaluateSafeExpression('(P1 + P2)^2', { P1: 2, P2: 3 }), 25);
  assert.throws(() => evaluateSafeExpression('globalThis.process.exit()', {}), /Paramètre inconnu|Caractère non pris en charge/);
  assert.throws(() => evaluateSafeExpression('P1 / 0', { P1: 1 }), /Division par zéro/);
  assert.throws(() => evaluateSafeExpression('P1 + Secret', { P1: 1 }), /Paramètre inconnu/);
});

test('linter reports missing requirement text and statement wording', () => {
  const requirement = makeElement('requirement', 'SR-0001', { code: 'SR-0001', text: '' });
  const project = addElementToProject(createBlankProject(), requirement, 'req');
  assert.ok(validateProject(project).some((issue) => issue.includes("texte d'exigence manquant")));
  assert.ok(validateProject(project).some((issue) => issue.includes('shall')));
});

test('lumped adiabatic thermal calculation has reproducible energy balance', () => {
  const result = solveLumpedAdiabatic({ massKg: 2, specificHeatJPerKgK: 900, heatRateW: 50, durationS: 300, initialTemperatureK: 295 });
  assert.equal(result.energyJ, 15000);
  assert.equal(result.temperatureRiseK, 15000 / 1800);
  assert.equal(result.finalTemperatureK, 295 + 15000 / 1800);
  assert.throws(() => solveLumpedAdiabatic({ massKg: 0, specificHeatJPerKgK: 900, heatRateW: 50, durationS: 300, initialTemperatureK: 295 }), /Mass must be greater than zero/);
});

test('aerodynamic relations compute Reynolds, dynamic pressure, lift and drag', () => {
  const result = analyzeExternalFlow({ densityKgM3: 1.225, viscosityPaS: 0.0000181, velocityMS: 40, lengthM: 0.5, soundSpeedMS: 343, areaM2: 1.4, liftCoefficient: 0.8, zeroLiftDragCoefficient: 0.03, inducedDragFactor: 0.05 });
  assert.ok(Math.abs(result.dynamicPressurePa - 980) < 1e-9);
  assert.equal(result.machNumber, 40 / 343);
  assert.equal(result.liftN, 980 * 1.4 * 0.8);
  assert.equal(result.dragCoefficient, 0.03 + 0.05 * 0.8 ** 2);
  assert.ok(result.reynoldsNumber > 1_000_000);
});

test('axial stress check returns a transparent pass, fail, or zero-stress inconclusive state', () => {
  assert.equal(calculateAxialStress({ forceN: 5000, areaMm2: 250, yieldStrengthMpa: 250, requiredFactorOfSafety: 1.5 }).verdict, 'Satisfied');
  assert.equal(calculateAxialStress({ forceN: 5000, areaMm2: 250, yieldStrengthMpa: 10, requiredFactorOfSafety: 1.5 }).verdict, 'Not satisfied');
  assert.equal(calculateAxialStress({ forceN: 0, areaMm2: 250, yieldStrengthMpa: 250, requiredFactorOfSafety: 1.5 }).verdict, 'Inconclusive');
});

test('spatial mobility estimate uses joint counts and validates integer inputs', () => {
  assert.equal(estimateSpatialMobility({ bodiesIncludingGround: 4, revoluteJoints: 3, prismaticJoints: 0, fixedJoints: 0 }).mobilityDof, 3);
  assert.throws(() => estimateSpatialMobility({ bodiesIncludingGround: 2.5, revoluteJoints: 1, prismaticJoints: 0, fixedJoints: 0 }), /finite integer/);
});

test('analysis executions and revision snapshots are separate, persisted records', () => {
  const { analysis, job } = makeAnalysisRecord('aero-analytic', 'Aero run', { velocity: 40 }, { mach: 0.1 }, 'M = V/a', ['calculated']);
  let project = createBlankProject();
  project = { ...project, analyses: [analysis], executionJobs: [job] };
  assert.equal(project.analyses[0].id, job.analysisId);
  assert.deepEqual(project.executionJobs[0].logs, ['calculated']);
  project = makeRevision(project, 'v1 baseline');
  assert.equal(project.revisions.length, 1);
  assert.ok(JSON.parse(project.revisions[0].snapshot).semantic);
});
