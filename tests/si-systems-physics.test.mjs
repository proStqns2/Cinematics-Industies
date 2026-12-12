import assert from 'node:assert/strict';
import test from 'node:test';
import * as RapierModule from '@dimforge/rapier3d-compat';
import { fromPhysicsLength, rapierGravityMetersPerSecondSquared, sceneUnitToMeters, toPhysicsLength } from '../src/premium/si-systems/simulation/PhysicsUnits.ts';

test('Rapier 3D WASM initializes and advances a fixed-timestep body under gravity', async () => {
  const Rapier = RapierModule.default ?? RapierModule;
  await Rapier.init();
  const world = new Rapier.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  const floor = Rapier.ColliderDesc.cuboid(10, 0.1, 10).setTranslation(0, -0.1, 0).setFriction(0.7);
  world.createCollider(floor);
  const body = world.createRigidBody(Rapier.RigidBodyDesc.dynamic().setTranslation(0, 2, 0));
  world.createCollider(Rapier.ColliderDesc.ball(0.5).setMass(1).setRestitution(0), body);
  const startY = body.translation().y;
  for (let step = 0; step < 120; step += 1) world.step();
  const finalY = body.translation().y;
  assert.ok(finalY < startY - 0.5, `body should fall under gravity; started=${startY} ended=${finalY}`);
  assert.ok(finalY >= 0.35 && finalY <= 0.75, `body should settle near the ground contact; y=${finalY}`);
  world.free();
});

test('Rapier preserves equivalent SI motion for metre and millimetre scenes', async () => {
  const Rapier = RapierModule.default ?? RapierModule;
  await Rapier.init();
  const runDrop = (unit) => {
    const sceneValue = (metres) => unit === 'mm' ? metres * 1_000 : metres;
    const world = new Rapier.World({ x: 0, y: rapierGravityMetersPerSecondSquared(), z: 0 });
    world.timestep = 1 / 60;
    const floor = Rapier.ColliderDesc.cuboid(toPhysicsLength(sceneValue(10), unit), toPhysicsLength(sceneValue(0.1), unit), toPhysicsLength(sceneValue(10), unit))
      .setTranslation(0, toPhysicsLength(sceneValue(-0.1), unit), 0)
      .setFriction(0.7);
    world.createCollider(floor);
    const body = world.createRigidBody(Rapier.RigidBodyDesc.dynamic().setTranslation(0, toPhysicsLength(sceneValue(2), unit), 0));
    world.createCollider(Rapier.ColliderDesc.ball(toPhysicsLength(sceneValue(0.5), unit)).setMass(1).setRestitution(0), body);
    for (let step = 0; step < 120; step += 1) world.step();
    const finalYMetres = fromPhysicsLength(body.translation().y, unit) * sceneUnitToMeters(unit);
    world.free();
    return finalYMetres;
  };
  const metres = runDrop('m');
  const millimetres = runDrop('mm');
  assert.ok(Math.abs(metres - millimetres) < 1e-3, `metre=${metres}, millimetre=${millimetres}`);
  assert.ok(millimetres >= 0.35 && millimetres <= 0.75, `expected SI ground contact, got ${millimetres} m`);
});
