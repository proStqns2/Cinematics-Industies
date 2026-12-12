import type { SceneDocument } from '../model/SceneSchema.ts';

type SceneUnit = SceneDocument['unit'];

/** Rapier uses SI metres; scene values are converted at the worker boundary. */
export function sceneUnitToMeters(unit: SceneUnit): number {
  return unit === 'mm' ? 0.001 : 1;
}

export function toPhysicsLength(value: number, unit: SceneUnit): number {
  return value * sceneUnitToMeters(unit);
}

export function fromPhysicsLength(valueInMeters: number, unit: SceneUnit): number {
  return valueInMeters / sceneUnitToMeters(unit);
}

export function rapierGravityMetersPerSecondSquared(): number {
  return -9.81;
}
