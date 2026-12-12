import assert from 'node:assert/strict';
import test from 'node:test';
import { SceneDocumentSchema, createEmptyScene } from '../src/premium/si-systems/model/SceneSchema.ts';
import { SceneCommandSchema } from '../src/premium/si-systems/protocols/SceneCommandProtocol.ts';
import { SceneManager } from '../src/premium/si-systems/core/SceneManager.ts';
import { SystemsCore } from '../src/premium/si-systems/core/SystemsCore.ts';
import { compileSingleTypeScriptFile } from '../src/premium/si-systems/runtimes/browser/TypeScriptCompiler.ts';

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
