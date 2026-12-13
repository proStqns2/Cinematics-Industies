import test from 'node:test';
import assert from 'node:assert/strict';
import { runSimLabModel, runBlockChain } from '../src/core/simlab/SimLabComputeEngine.ts';
import { executeSimLabScript } from '../src/core/simlab/SimLabScriptEngine.ts';
import { frequencyResponse, routhHurwitz } from '../src/core/simlab/ControlSignalEngine.ts';
import { SIMLAB_MODELS } from '../src/core/simlab/SimLabModels.ts';
import { idePartsToNativeCadScene } from '../src/core/simlab/ideCadExport.ts';
import { createCadPart } from '../src/premium/si-cad/siCadSchema.ts';
import { CadSceneSchema } from '../src/apps/si-cad/model.ts';

const request = (modelId, solver = 'rk45', parameters = {}, duration = 2, sampleStep = 0.01) => ({ runId: `test-${modelId}`, modelId, solver, parameters, duration, sampleStep });

test('SI-SimLab RK45 resolves a real Van der Pol trajectory with adaptive steps', async () => {
  const out = await runSimLabModel(request('van-der-pol'));
  assert.equal(out.executedInWorker, true);
  assert.equal(out.stateNames.length, 2);
  assert.equal(out.time.length, 201);
  assert.ok(out.acceptedSteps > 0);
  assert.ok(out.series[0].values.some((value) => Math.abs(value - 2) > 0.05));
});

test('SI-SimLab BDF2 converges a stiff first-order motor state', async () => {
  const out = await runSimLabModel(request('dc-motor-pid', 'bdf2', { L: 0.01, R: 8 }, 0.25, 0.002));
  assert.ok(out.acceptedSteps > 10);
  assert.ok([...out.states[0]].every(Number.isFinite));
});

test('SI-SimLab 2D plate calculates a changing Crank-Nicolson temperature field', async () => {
  const out = await runSimLabModel(request('heat-plate-2d', 'crank-nicolson', {}, 1, 0.03));
  assert.equal(out.fieldWidth, 32);
  assert.equal(out.fieldHeight, 24);
  assert.equal(out.field.length, 32 * 24);
  assert.ok(out.field.some((value) => value > 293.15));
  assert.ok(out.time.length > 2);
  await assert.rejects(() => runSimLabModel(request('heat-plate-2d', 'rk45')), /requiert le solveur/);
});

test('RLC transfer-function Bode data and Routh-Hurwitz stability use coefficients', () => {
  const bode = frequencyResponse([1], [1, 18 * 0.0008, 0.12 * 0.0008], 101);
  assert.equal(bode.omega.length, 101);
  assert.ok(bode.gainDb[0] < 1 && bode.gainDb[0] > -1);
  assert.equal(routhHurwitz([1, 2, 1]).stable, true);
  assert.equal(routhHurwitz([1, -2, 1]).stable, false);
});

test('safe MATLAB ode45 subset executes a user-authored damped oscillator and rejects host code', async () => {
  const result = await executeSimLabScript({
    runId: 'script-ok', language: 'matlab', solver: 'rk45', sampleStep: 0.01, parameters: { damping: 0.2 },
    source: `% @param damping "Amortissement" 0 2 0.2 0.02\n[t, y] = ode45(@(t,y) [y(2); -damping*y(2)-4*y(1)], [0 1], [1 0]);\nplot(t,y);`,
  });
  assert.equal(result.states.length, 2);
  assert.equal(result.time.length, 101);
  assert.ok(result.states[0][100] < 1);
  await assert.rejects(() => executeSimLabScript({ runId: 'script-bad', language: 'matlab', solver: 'rk45', sampleStep: 0.01, parameters: {}, source: 'x = process.exit(1);' }), /non autorisé|caractères/);
});

test('all non-PDE built-in templates execute as numeric MATLAB and Python trajectories', async () => {
  const odeModels = SIMLAB_MODELS.filter((model) => !model.field);
  assert.equal(odeModels.length, 9);
  for (const model of odeModels) {
    for (const language of ['matlab', 'python']) {
      const result = await executeSimLabScript({
        runId: `${model.id}-${language}`, language, solver: 'rk45', sampleStep: 0.1,
        parameters: Object.fromEntries(model.parameters.map(({ key, value }) => [key, value])),
        source: language === 'matlab' ? model.sourceMatlab : model.sourcePython,
      });
      assert.ok(result.time?.length > 2, `${model.id} ${language} must return solved samples`);
      assert.ok(result.states?.every((state) => [...state].every(Number.isFinite)), `${model.id} ${language} has finite states`);
    }
  }
});

test('IDE Pro 3D triangle geometry exports as a valid native SI-CAD mesh scene', () => {
  const part = createCadPart('csg_result', {
    name: 'Exported solid', position: [4, 5, 6], rotationDeg: [0, 30, 0], customColor: '#123abc',
  });
  part.csgData = { op: 'union', sourceAName: 'A', sourceBName: 'B', positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], triangles: 1, volumeMm3: 0, surfaceAreaMm2: 0 };
  const scene = idePartsToNativeCadScene([part], 'Generator.cs');
  assert.equal(CadSceneSchema.safeParse(scene).success, true);
  assert.equal(scene.objects.length, 1);
  assert.deepEqual(scene.objects[0].meshPositions, part.csgData.positions);
  assert.deepEqual(scene.objects[0].transform.rotation, part.rotationDeg);
  assert.equal(scene.objects[0].color, '#123abc');
  assert.throws(() => idePartsToNativeCadScene([createCadPart('box')], 'empty.cs'), /mesh triangulé/);
});

test('block-chain worker kernel propagates a step through gain and integrator', () => {
  const out = runBlockChain({ runId: 'blocks', duration: 1, sampleStep: 0.01, blocks: [
    { id: 'src', type: 'step', label: 'Step', value: 2, lower: -1, upper: 1, numerator: [1], denominator: [1, 1] },
    { id: 'gain', type: 'gain', label: 'K=3', value: 3, lower: -1, upper: 1, numerator: [1], denominator: [1, 1] },
    { id: 'int', type: 'integrator', label: '1/s', value: 1, lower: -1, upper: 1, numerator: [1], denominator: [1, 1] },
  ] });
  assert.ok(Math.abs(out.values.at(-1) - 6) < 0.05);
  assert.equal(out.executedInWorker, true);
});

test('SimLab connected block graph branches, merges inputs at a sum node and returns sinks', () => {
  const out = runBlockChain({ runId: 'graph-branch-merge', duration: 1, sampleStep: 0.01, blocks: [
    { id: 'source-a', type: 'step', label: 'u₁', value: 1 },
    { id: 'gain-a', type: 'gain', label: '2u₁', value: 2 },
    { id: 'source-b', type: 'step', label: 'u₂', value: 3 },
    { id: 'sum', type: 'sum', label: 'Σ', value: 1 },
    { id: 'scope', type: 'scope', label: 'y', value: 1 },
  ], wires: [
    { id: 'e1', source: 'source-a', target: 'gain-a' },
    { id: 'e2', source: 'gain-a', target: 'sum' },
    { id: 'e3', source: 'source-b', target: 'sum' },
    { id: 'e4', source: 'sum', target: 'scope' },
  ] });
  assert.equal(out.executedInWorker, true);
  assert.deepEqual(out.labels, ['y']);
  assert.ok(Math.abs(out.values.at(-1) - 5) < 1e-12);
});

test('SimLab explicit graphs reject algebraic cycles and disconnected unary blocks with clear errors', () => {
  const block = (id, type) => ({ id, type, label: id, value: 1 });
  assert.throws(() => runBlockChain({ runId: 'cycle', duration: 1, sampleStep: 0.1, blocks: [block('u', 'step'), block('gain', 'gain'), block('scope', 'scope')], wires: [
    { id: 'a', source: 'u', target: 'gain' }, { id: 'b', source: 'gain', target: 'scope' }, { id: 'c', source: 'scope', target: 'gain' },
  ] }), /Boucle algébrique détectée/);
  assert.throws(() => runBlockChain({ runId: 'missing-input', duration: 1, sampleStep: 0.1, blocks: [block('gain', 'gain')], wires: [] }), /requiert exactement une entrée/);
});
