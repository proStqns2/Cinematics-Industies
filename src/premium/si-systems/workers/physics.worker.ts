import * as RAPIERModule from '@dimforge/rapier3d-compat';
import type { SceneDocument } from '../model/SceneSchema.ts';
import { fromPhysicsLength, rapierGravityMetersPerSecondSquared, sceneUnitToMeters, toPhysicsLength } from '../simulation/PhysicsUnits.ts';

type RapierApi = typeof RAPIERModule;
const Rapier = ((RAPIERModule as unknown as { default?: RapierApi }).default ?? RAPIERModule) as RapierApi;
type RapierWorld = InstanceType<RapierApi['World']>;
let world: RapierWorld | null = null;
let records = new Map<string, { body: ReturnType<RapierWorld['createRigidBody']>; dynamic: boolean; scale: [number, number, number] }>();
let running = false;
let paused = false;
let lastTime = 0;
let accumulator = 0;
let simTime = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let ready = false;
let unitScaleMeters = 1;
let currentSceneUnit: SceneDocument['unit'] = 'm';

self.onmessage = async (event: MessageEvent<{ type: string; scene?: SceneDocument; paused?: boolean }>) => {
  const message = event.data;
  if (message.type === 'start' && message.scene) { await start(message.scene); return; }
  if (message.type === 'pause') { paused = Boolean(message.paused); lastTime = performance.now(); postMessage({ type: 'state', state: paused ? 'paused' : 'running' }); return; }
  if (message.type === 'stop') { stop(); return; }
};

async function start(scene: SceneDocument): Promise<void> {
  stop();
  try {
    if (!ready) { await Rapier.init(); ready = true; }
    currentSceneUnit = scene.unit;
    unitScaleMeters = sceneUnitToMeters(scene.unit);
    const physicsWorld = new Rapier.World({ x: 0, y: rapierGravityMetersPerSecondSquared(), z: 0 });
    physicsWorld.timestep = 1 / 60;
    records = new Map();
    for (const object of scene.objects) {
      const component = object.components.find((item) => item.type === 'physicsBody');
      if (!component || !object.enabled || !object.visible) continue;
      const scale = object.transform.scale.map(Math.abs) as [number, number, number];
      const geometry = object.components.find((item) => item.type === 'mesh')?.geometry;
      if (!geometry) continue;
      const desc = component.bodyType === 'fixed'
        ? Rapier.RigidBodyDesc.fixed()
        : component.bodyType === 'kinematicPosition'
          ? Rapier.RigidBodyDesc.kinematicPositionBased()
          : Rapier.RigidBodyDesc.dynamic().setLinearDamping(0.03).setAngularDamping(0.08);
      desc.setTranslation(...object.transform.position.map((value) => toPhysicsLength(value, scene.unit)) as [number, number, number]);
      const body = physicsWorld.createRigidBody(desc);
      let collider;
      if (geometry.kind === 'sphere') {
        collider = Rapier.ColliderDesc.ball(Math.max(0.00001, geometry.radius * Math.max(scale[0], scale[1], scale[2]) * unitScaleMeters));
      } else if (geometry.kind === 'cylinder') {
        collider = Rapier.ColliderDesc.cylinder(Math.max(0.00001, geometry.height * scale[1] * unitScaleMeters / 2), Math.max(0.00001, Math.max(geometry.radiusTop, geometry.radiusBottom) * Math.max(scale[0], scale[2]) * unitScaleMeters));
      } else {
        let dimensions: [number, number, number];
        if (geometry.kind === 'box') dimensions = [geometry.width, geometry.height, geometry.depth];
        else if (geometry.kind === 'plane') dimensions = [geometry.width, 0.04, geometry.height];
        else dimensions = [2 * (geometry.radius + geometry.tube), 2 * geometry.tube, 2 * (geometry.radius + geometry.tube)];
        collider = Rapier.ColliderDesc.cuboid(Math.max(0.00001, dimensions[0] * scale[0] * unitScaleMeters / 2), Math.max(0.00001, dimensions[1] * scale[1] * unitScaleMeters / 2), Math.max(0.00001, dimensions[2] * scale[2] * unitScaleMeters / 2));
      }
      collider.setFriction(component.friction).setRestitution(component.restitution);
      if (component.bodyType === 'dynamic') collider.setMass(component.massKg);
      physicsWorld.createCollider(collider, body);
      body.setRotation(eulerToQuaternion(object.transform.rotation), true);
      records.set(object.id, { body, dynamic: component.bodyType === 'dynamic', scale: [...object.transform.scale] });
    }
    if (![...records.values()].some((record) => record.dynamic)) {
      physicsWorld.free();
      postMessage({ type: 'failed', message: 'Add at least one dynamic body to the scene before starting the simulation.' });
      return;
    }
    world = physicsWorld;
    running = true;
    paused = false;
    simTime = 0;
    accumulator = 0;
    lastTime = performance.now();
    postMessage({ type: 'ready', runtime: 'Rapier 3D WASM', version: '0.21.0', fixedStep: 1 / 60, bodies: records.size, approximation: 'Primitive colliders; mesh geometry uses simple analytic or AABB proxies.' });
    tick();
  } catch (error) {
    stop();
    postMessage({ type: 'failed', message: error instanceof Error ? error.message : 'Rapier initialization failed.' });
  }
}

function tick(): void {
  if (!running || !world) return;
  const now = performance.now();
  const elapsed = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;
  if (!paused) {
    accumulator += elapsed;
    let steps = 0;
    while (accumulator >= 1 / 60 && steps < 5) {
      world.timestep = 1 / 60;
      world.step();
      accumulator -= 1 / 60;
      simTime += 1 / 60;
      steps += 1;
    }
    if (steps > 0) {
      const transforms = [...records.entries()].filter(([, record]) => record.dynamic).map(([id, record]) => {
        const position = record.body.translation();
        const rotation = quaternionToEuler(record.body.rotation());
        return { id, position: [fromPhysicsLength(position.x, currentSceneUnit), fromPhysicsLength(position.y, currentSceneUnit), fromPhysicsLength(position.z, currentSceneUnit)], rotation, scale: record.scale };
      });
      postMessage({ type: 'step', simTimeSec: simTime, transforms });
    }
  }
  timer = setTimeout(tick, 16);
}

function eulerToQuaternion(degrees: [number, number, number]) {
  const [x, y, z] = degrees.map((value) => value * Math.PI / 360);
  const c1 = Math.cos(x); const c2 = Math.cos(y); const c3 = Math.cos(z);
  const s1 = Math.sin(x); const s2 = Math.sin(y); const s3 = Math.sin(z);
  return { x: s1 * c2 * c3 + c1 * s2 * s3, y: c1 * s2 * c3 - s1 * c2 * s3, z: c1 * c2 * s3 + s1 * s2 * c3, w: c1 * c2 * c3 - s1 * s2 * s3 };
}

function quaternionToEuler(q: { x: number; y: number; z: number; w: number }): [number, number, number] {
  const sinr = 2 * (q.w * q.x + q.y * q.z);
  const cosr = 1 - 2 * (q.x * q.x + q.y * q.y);
  const sinp = 2 * (q.w * q.y - q.z * q.x);
  const siny = 2 * (q.w * q.z + q.x * q.y);
  const cosy = 1 - 2 * (q.y * q.y + q.z * q.z);
  const radians: [number, number, number] = [Math.atan2(sinr, cosr), Math.asin(Math.max(-1, Math.min(1, sinp))), Math.atan2(siny, cosy)];
  return radians.map((value) => value * 180 / Math.PI) as [number, number, number];
}

function stop(): void {
  running = false;
  if (timer) clearTimeout(timer);
  timer = null;
  if (world) world.free();
  world = null;
  records.clear();
  accumulator = 0;
  simTime = 0;
}
