import { EventBus } from './EventBus.ts';
import { SceneDocumentSchema, type SceneDocument } from '../model/SceneSchema.ts';
import { SceneCommandSchema, type SceneCommand } from '../protocols/SceneCommandProtocol.ts';

interface SceneEvents {
  'scene:changed': { scene: SceneDocument; executionId: string; commandCount: number };
  'scene:history': { canUndo: boolean; canRedo: boolean };
}

export class SceneManager {
  readonly events = new EventBus<SceneEvents>();
  private scene: SceneDocument;
  private past: SceneDocument[] = [];
  private future: SceneDocument[] = [];
  private readonly historyLimit: number;

  constructor(initialScene: SceneDocument, historyLimit = 100) {
    this.scene = SceneDocumentSchema.parse(initialScene);
    this.historyLimit = Math.max(1, historyLimit);
  }

  getSnapshot(): SceneDocument { return structuredClone(this.scene); }
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }

  replaceScene(next: unknown): SceneDocument {
    this.scene = SceneDocumentSchema.parse(next);
    this.past = [];
    this.future = [];
    this.emitHistory();
    return this.getSnapshot();
  }

  applyBatch(input: unknown[]): SceneDocument {
    if (input.length > 2_000) throw new Error('Scene command batch exceeds the 2000 operation limit.');
    const commands = input.map((value) => SceneCommandSchema.parse(value));
    if (commands.length === 0) return this.getSnapshot();
    const first = commands[0];
    for (const command of commands) {
      if (command.projectId !== this.scene.projectId || command.sceneId !== this.scene.id) throw new Error('Command project/scene does not match the active document.');
      if (command.executionId !== first.executionId) throw new Error('A batch cannot contain multiple execution IDs.');
    }

    const before = this.getSnapshot();
    let next = this.getSnapshot();
    for (const command of commands) next = applyOne(next, command);
    next = SceneDocumentSchema.parse(next);

    this.past = [...this.past, before].slice(-this.historyLimit);
    this.future = [];
    this.scene = next;
    this.events.emit('scene:changed', { scene: this.getSnapshot(), executionId: first.executionId, commandCount: commands.length });
    this.emitHistory();
    return this.getSnapshot();
  }

  undo(): SceneDocument | null {
    const previous = this.past.pop();
    if (!previous) return null;
    this.future.push(this.getSnapshot());
    this.scene = SceneDocumentSchema.parse(previous);
    this.events.emit('scene:changed', { scene: this.getSnapshot(), executionId: 'history:undo', commandCount: 0 });
    this.emitHistory();
    return this.getSnapshot();
  }

  redo(): SceneDocument | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(this.getSnapshot());
    this.scene = SceneDocumentSchema.parse(next);
    this.events.emit('scene:changed', { scene: this.getSnapshot(), executionId: 'history:redo', commandCount: 0 });
    this.emitHistory();
    return this.getSnapshot();
  }

  private emitHistory(): void { this.events.emit('scene:history', { canUndo: this.canUndo, canRedo: this.canRedo }); }
}

function applyOne(scene: SceneDocument, command: SceneCommand): SceneDocument {
  const objects = [...scene.objects];
  switch (command.type) {
    case 'CREATE_OBJECT': {
      if (objects.some((object) => object.id === command.object.id)) throw new Error(`Object already exists: ${command.object.id}`);
      objects.push(command.object);
      break;
    }
    case 'DELETE_OBJECT': {
      if (!objects.some((object) => object.id === command.targetObjectId)) throw new Error(`Unknown object: ${command.targetObjectId}`);
      const remove = new Set([command.targetObjectId]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const object of objects) if (object.parentId && remove.has(object.parentId) && !remove.has(object.id)) { remove.add(object.id); grew = true; }
      }
      const removedJointIds = new Set(scene.mechanism.joints.filter((joint) => remove.has(joint.bodyA) || remove.has(joint.bodyB)).map((joint) => joint.id));
      return {
        ...scene,
        objects: objects.filter((object) => !remove.has(object.id)),
        mechanism: {
          ...scene.mechanism,
          groundBodyId: scene.mechanism.groundBodyId && remove.has(scene.mechanism.groundBodyId) ? null : scene.mechanism.groundBodyId,
          joints: scene.mechanism.joints.filter((joint) => !removedJointIds.has(joint.id)),
          traceability: scene.mechanism.traceability.filter((trace) => !remove.has(trace.targetId) && !removedJointIds.has(trace.targetId)),
        },
      };
    }
    case 'RENAME_OBJECT': {
      const index = objects.findIndex((object) => object.id === command.targetObjectId);
      if (index < 0) throw new Error(`Unknown object: ${command.targetObjectId}`);
      objects[index] = { ...objects[index], name: command.name };
      break;
    }
    case 'SET_TRANSFORM': {
      const index = objects.findIndex((object) => object.id === command.targetObjectId);
      if (index < 0) throw new Error(`Unknown object: ${command.targetObjectId}`);
      objects[index] = { ...objects[index], transform: command.transform };
      break;
    }
    case 'SET_VISIBILITY': {
      const index = objects.findIndex((object) => object.id === command.targetObjectId);
      if (index < 0) throw new Error(`Unknown object: ${command.targetObjectId}`);
      objects[index] = { ...objects[index], visible: command.visible };
      break;
    }
    case 'SET_PARENT': {
      const index = objects.findIndex((object) => object.id === command.targetObjectId);
      if (index < 0) throw new Error(`Unknown object: ${command.targetObjectId}`);
      if (command.parentId && !objects.some((object) => object.id === command.parentId && object.type === 'group')) throw new Error('A scene object can only be parented to an existing group.');
      const descendantIds = new Set<string>();
      const findDescendants = (parentId: string) => { for (const object of objects) if (object.parentId === parentId && !descendantIds.has(object.id)) { descendantIds.add(object.id); findDescendants(object.id); } };
      findDescendants(command.targetObjectId);
      if (command.parentId === command.targetObjectId || descendantIds.has(command.parentId ?? '')) throw new Error('Parenting would create a scene hierarchy cycle.');
      const affectedIds = new Set([command.targetObjectId, ...descendantIds]);
      const targetObject = objects[index];
      objects[index] = { ...targetObject, parentId: command.parentId };
      if (affectedIds.has(scene.mechanism.groundBodyId ?? '') || scene.mechanism.joints.some((joint) => affectedIds.has(joint.bodyA) || affectedIds.has(joint.bodyB))) throw new Error('Cannot re-parent a mechanism class that is referenced by ground or joints.');
      break;
    }
    case 'ADD_COMPONENT': {
      const index = objects.findIndex((object) => object.id === command.targetObjectId);
      if (index < 0) throw new Error(`Unknown object: ${command.targetObjectId}`);
      if (objects[index].components.length >= 32) throw new Error('Object component limit reached.');
      if (command.component.type === 'physicsBody' && objects[index].components.some((component) => component.type === 'physicsBody')) throw new Error('Object already has a physics body.');
      objects[index] = { ...objects[index], components: [...objects[index].components, command.component] };
      break;
    }
    case 'REMOVE_COMPONENT': {
      const index = objects.findIndex((object) => object.id === command.targetObjectId);
      if (index < 0) throw new Error(`Unknown object: ${command.targetObjectId}`);
      if (!objects[index].components[command.componentIndex]) throw new Error('Component index out of range.');
      objects[index] = { ...objects[index], components: objects[index].components.filter((_, componentIndex) => componentIndex !== command.componentIndex) };
      break;
    }
    case 'SET_PHYSICS_BODY': {
      const index = objects.findIndex((object) => object.id === command.targetObjectId);
      if (index < 0) throw new Error(`Unknown object: ${command.targetObjectId}`);
      const target = objects[index];
      if (!target.components[command.componentIndex] || target.components[command.componentIndex].type !== 'physicsBody') throw new Error('Target component is not a physics body.');
      const components = [...target.components];
      components[command.componentIndex] = command.component;
      objects[index] = { ...target, components };
      break;
    }
    case 'SET_MECHANISM': {
      return { ...scene, mechanism: command.mechanism };
    }
    case 'SET_MATERIAL': {
      const index = objects.findIndex((object) => object.id === command.targetObjectId);
      if (index < 0) throw new Error(`Unknown object: ${command.targetObjectId}`);
      const target = objects[index];
      if (!target.components[command.componentIndex] || target.components[command.componentIndex].type !== 'mesh') throw new Error('Target component is not a mesh.');
      const components = [...target.components];
      const mesh = components[command.componentIndex];
      if (mesh.type !== 'mesh') throw new Error('Target component is not a mesh.');
      components[command.componentIndex] = { ...mesh, material: command.material };
      objects[index] = { ...target, components };
      break;
    }
  }
  return { ...scene, objects };
}
