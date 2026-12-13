import assert from 'node:assert/strict';
import test from 'node:test';
import { SceneDocumentSchema, createEmptyScene } from '../src/premium/si-systems/model/SceneSchema.ts';
import { SceneCommandSchema } from '../src/premium/si-systems/protocols/SceneCommandProtocol.ts';
import { SceneManager } from '../src/premium/si-systems/core/SceneManager.ts';
import { SystemsCore } from '../src/premium/si-systems/core/SystemsCore.ts';
import { compileSingleTypeScriptFile } from '../src/premium/si-systems/runtimes/browser/TypeScriptCompiler.ts';
import { sampleFourBar, solveFourBar } from '../src/premium/si-systems/kinematics/PlanarSolver.ts';
import { analyzeMechanism } from '../src/premium/si-systems/kinematics/MechanismSchema.ts';

const context = { protocolVersion: 1, projectId: 'project-test', sceneId: 'main-scene', executionId: 'exec-test' };
const create = (id, parentId = null, name = id) => ({
  ...context, operationId: `op-${id}`, type: 'CREATE_OBJECT',
  object: { id, name, type: 'object3d', parentId, transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, components: [], visible: true, enabled: true, metadata: {} },
});

test('canonical scene schema rejects duplicate IDs, missing parents, cycles and unsafe transforms', () => {
  const base = createEmptyScene('project-test');
  const object = (id, parentId) => ({ id, name: id, type: 'group', parentId, transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, components: [], visible: true, enabled: true, metadata: {} });
  assert.equal(SceneDocumentSchema.safeParse({ ...base, objects: [object('a', null), object('a', null)] }).success, false);
  assert.equal(SceneDocumentSchema.safeParse({ ...base, objects: [object('a', 'missing')] }).success, false);
  assert.equal(SceneDocumentSchema.safeParse({ ...base, objects: [object('a', 'b'), object('b', 'a')] }).success, false);
  assert.equal(SceneDocumentSchema.safeParse({ ...base, objects: [{ ...object('a', null), transform: { ...object('a', null).transform, scale: [1e8, 1, 1] } }] }).success, false);
});

test('scene command protocol validates versions, required identity and payload shape', () => {
  assert.equal(SceneCommandSchema.safeParse(create('box')).success, true);
  assert.equal(SceneCommandSchema.safeParse({ ...create('box'), protocolVersion: 9 }).success, false);
  assert.equal(SceneCommandSchema.safeParse({ ...create('box'), operationId: '' }).success, false);
  assert.equal(SceneCommandSchema.safeParse({ ...create('box'), type: 'RUN_ARBITRARY_HOST_COMMAND' }).success, false);
});

test('scene command batches are atomic and support undo/redo snapshots', () => {
  const manager = new SceneManager(createEmptyScene('project-test'));
  manager.applyBatch([create('base')]);
  const before = manager.getSnapshot();
  assert.throws(() => manager.applyBatch([create('good'), create('base')]), /already exists/);
  assert.deepEqual(manager.getSnapshot(), before, 'a rejected batch must not partially modify the scene');
  manager.applyBatch([create('child', 'base')]);
  assert.equal(manager.getSnapshot().objects.length, 2);
  assert.equal(manager.undo().objects.length, 1);
  assert.equal(manager.redo().objects.length, 2);
});

test('physics components are first-class validated scene data and command updates are undoable', () => {
  const manager = new SceneManager(createEmptyScene('project-test'));
  const cube = create('cube');
  cube.object.components = [{ type: 'mesh', geometry: { kind: 'box', width: 1, height: 1, depth: 1 }, material: { color: '#38bdf8', roughness: 0.5, metalness: 0, wireframe: false } }];
  manager.applyBatch([cube]);
  const component = { type: 'physicsBody', bodyType: 'dynamic', massKg: 2, friction: 0.6, restitution: 0.1 };
  manager.applyBatch([{ ...context, operationId: 'add-physics', type: 'ADD_COMPONENT', targetObjectId: 'cube', component }]);
  assert.equal(manager.getSnapshot().objects[0].components[1].type, 'physicsBody');
  assert.throws(() => manager.applyBatch([{ ...context, operationId: 'duplicate-physics', type: 'ADD_COMPONENT', targetObjectId: 'cube', component }]), /already has a physics body/);
  manager.applyBatch([{ ...context, operationId: 'update-physics', type: 'SET_PHYSICS_BODY', targetObjectId: 'cube', componentIndex: 1, component: { ...component, massKg: 5 } }]);
  assert.equal(manager.getSnapshot().objects[0].components[1].massKg, 5);
  assert.equal(manager.undo().objects[0].components[1].massKg, 2);
});

test('delete removes descendants and undo restores the hierarchy', () => {
  const manager = new SceneManager(createEmptyScene('project-test'));
  manager.applyBatch([create('root'), create('child', 'root'), create('grandchild', 'child')]);
  manager.applyBatch([{ ...context, operationId: 'delete-root', type: 'DELETE_OBJECT', targetObjectId: 'root' }]);
  assert.equal(manager.getSnapshot().objects.length, 0);
  assert.equal(manager.undo().objects.length, 3);
});

test('scene v2 stores normalized kinematic joints atomically and computes a transparent structure count', () => {
  const manager = new SceneManager(createEmptyScene('project-test'));
  manager.applyBatch([create('ground'), create('crank')]);
  const pivot = { id: 'J1', name: 'Pivot O', type: 'pivot', bodyA: 'ground', bodyB: 'crank', anchorA: [0, 0, 0], anchorB: [0, 0, 0], axis: [0, 0, 1], pitchMmPerTurn: 0, color: '#22d3ee', notes: '' };
  const mechanism = { groundBodyId: 'ground', joints: [pivot], traceability: [] };
  manager.applyBatch([{ ...context, operationId: 'set-mechanism', type: 'SET_MECHANISM', mechanism }]);
  assert.equal(manager.getSnapshot().mechanism.joints[0].type, 'pivot');
  assert.equal(manager.getSnapshot().schemaVersion, 2);
  const structural = analyzeMechanism(['ground', 'crank'], mechanism);
  assert.equal(structural.gamma, 0);
  assert.equal(structural.equationsEs, 6, 'Es must count six equations per independent moving body, not 6γ');
  assert.equal(structural.hyperstaticDegreeEstimate, 0);
  assert.equal(manager.undo().mechanism.joints.length, 0);
  assert.equal(SceneDocumentSchema.safeParse({ ...createEmptyScene('p'), objects: [create('ground').object], mechanism: { groundBodyId: 'absent', joints: [] } }).success, false);
});

test('rigid equivalence groups constrain references to class roots and re-parenting is undoable', () => {
  const manager = new SceneManager(createEmptyScene('project-test'));
  const group = { ...create('class-a').object, type: 'group', name: 'Class A' };
  manager.applyBatch([{ ...context, operationId: 'group-a', type: 'CREATE_OBJECT', object: group }, create('part-a')]);
  manager.applyBatch([{ ...context, operationId: 'parent-part', type: 'SET_PARENT', targetObjectId: 'part-a', parentId: 'class-a' }]);
  assert.equal(manager.getSnapshot().objects.find((object) => object.id === 'part-a').parentId, 'class-a');
  assert.equal(manager.undo().objects.find((object) => object.id === 'part-a').parentId, null);
  const invalid = { ...createEmptyScene('p'), objects: [group, { ...create('part-a').object, parentId: 'class-a' }], mechanism: { groundBodyId: 'part-a', joints: [], traceability: [] } };
  assert.equal(SceneDocumentSchema.safeParse(invalid).success, false, 'mechanism classes must reference root equivalence classes');
  assert.throws(() => manager.applyBatch([{ ...context, operationId: 'cycle-parent', type: 'SET_PARENT', targetObjectId: 'class-a', parentId: 'class-a' }]), /Parenting would create/);
});

test('deleting mechanism classes removes dependent joints and traces, and clears ground', () => {
  const manager = new SceneManager(createEmptyScene('project-test'));
  manager.applyBatch([create('ground'), create('crank')]);
  const joint = { id: 'J1', name: 'Pivot', type: 'pivot', bodyA: 'ground', bodyB: 'crank', anchorA: [0, 0, 0], anchorB: [0, 0, 0], axis: [0, 0, 1], pitchMmPerTurn: 0, color: '#22d3ee', notes: '' };
  manager.applyBatch([{ ...context, operationId: 'setup-mechanism', type: 'SET_MECHANISM', mechanism: { groundBodyId: 'ground', joints: [joint], traceability: [{ id: 'T1', sourceId: 'REQ-1', targetId: 'J1', relation: 'satisfies' }, { id: 'T2', sourceId: 'REQ-2', targetId: 'crank', relation: 'allocated-to' }] } }]);
  manager.applyBatch([{ ...context, operationId: 'delete-crank', type: 'DELETE_OBJECT', targetObjectId: 'crank' }]);
  assert.equal(manager.getSnapshot().mechanism.joints.length, 0);
  assert.equal(manager.getSnapshot().mechanism.traceability.length, 0);
  manager.undo();
  manager.applyBatch([{ ...context, operationId: 'delete-ground', type: 'DELETE_OBJECT', targetObjectId: 'ground' }]);
  assert.equal(manager.getSnapshot().mechanism.groundBodyId, null);
  assert.equal(manager.getSnapshot().mechanism.joints.length, 0);
});

test('planar four-bar Newton solver closes a known loop and worker simulation samples motion', () => {
  const geometry = { groundMm: 120, crankMm: 25, couplerMm: 100, rockerMm: 90 };
  const pose = solveFourBar(geometry, 0.8);
  const x = geometry.crankMm * Math.cos(pose.inputAngleRad) + geometry.couplerMm * Math.cos(pose.couplerAngleRad) - geometry.groundMm - geometry.rockerMm * Math.cos(pose.rockerAngleRad);
  const y = geometry.crankMm * Math.sin(pose.inputAngleRad) + geometry.couplerMm * Math.sin(pose.couplerAngleRad) - geometry.rockerMm * Math.sin(pose.rockerAngleRad);
  assert.ok(Math.hypot(x, y) < 1e-7);
  const samples = sampleFourBar(geometry, 6, 1, 61);
  assert.equal(samples.length, 61);
  assert.ok(samples.every((sample) => sample.residualMm < 1e-7 && Number.isFinite(sample.outputVelocityDegSec)));
});

test('SystemsCore registers only real browser execution runtimes as ready', () => {
  const core = new SystemsCore(createEmptyScene('project-test'));
  assert.equal(core.runtimes.get('browser-javascript').status, 'initializing');
  assert.equal(core.runtimes.get('browser-typescript').status, 'initializing');
  for (const id of ['csharp-runtime', 'gdscript-runtime', 'python-runtime', 'wgsl-runtime']) assert.equal(core.runtimes.get(id).status, 'unavailable');
  assert.equal(core.languages.list().length, 7);
});

test('TypeScript single-file compiler transpiles syntax, rejects modules, and reports syntax diagnostics', () => {
  const valid = compileSingleTypeScriptFile('const radius: number = 2; console.log(radius);');
  assert.equal(valid.ok, true);
  assert.match(valid.code, /const radius = 2/);
  const module = compileSingleTypeScriptFile('import { x } from "./x"; console.log(x);');
  assert.equal(module.ok, false);
  assert.match(module.diagnostics[0], /imports\/exports/);
  const invalid = compileSingleTypeScriptFile('const x: = 4;');
  assert.equal(invalid.ok, false);
  assert.ok(invalid.diagnostics.length > 0);
});
