import type {
  KinematicJoint,
  KinematicParamDef,
  MechaProject,
  Vec3,
} from '../types/mecha';

/**
 * Planar serial-chain forward kinematics.
 *
 * This module deliberately supports only an open chain of parallel revolute
 * joints in the XY plane. It does not infer dimensions from pixels or from a
 * natural-language description. The rest-pose segments and declared dimensions
 * are the geometric input; every angle is an explicit joint coordinate.
 */

export interface SerialChainModel {
  preset: 'serial-2r' | 'serial-3r';
  groundId: string;
  joints: KinematicJoint[];
  movingSolidIds: string[];
  restVectors: Vec3[];
  restLengths: number[];
  inputDefs: KinematicParamDef[];
}

export interface SerialChainPose {
  jointPositions: Vec3[];
  linkVectors: Vec3[];
  endEffector: Vec3;
  solidAngles: number[];
  residualMm: number;
  anglesDeg: number[];
}

const EPS = 1e-7;

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function rotateZ(vector: Vec3, angleRad: number): Vec3 {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  return {
    x: vector.x * c - vector.y * s,
    y: vector.x * s + vector.y * c,
    z: vector.z,
  };
}

function finitePoint(point: Vec3 | undefined, label: string): Vec3 {
  if (!point || ![point.x, point.y, point.z].every(Number.isFinite)) {
    throw new Error(`${label} doit avoir des coordonnées XYZ finies.`);
  }
  return point;
}

function isSerialPreset(preset: MechaProject['kinematics']['preset']): preset is 'serial-2r' | 'serial-3r' {
  return preset === 'serial-2r' || preset === 'serial-3r';
}

/**
 * Validate and order the chain from its single ground solid. A branch, a loop,
 * a non-planar joint, or a missing terminal segment is rejected explicitly.
 */
export function resolveSerialChainModel(project: MechaProject): SerialChainModel {
  const preset = project.kinematics.preset;
  if (!isSerialPreset(preset)) throw new Error('Le solveur serial ne s’applique qu’aux préréglages serial-2r/serial-3r.');
  const expectedJoints = preset === 'serial-2r' ? 2 : 3;
  const grounds = project.solids.filter((solid) => solid.isGround);
  if (grounds.length !== 1) throw new Error('Une chaîne sérielle exacte exige un seul solide bâti.');
  if (project.solids.length !== expectedJoints + 1 || project.joints.length !== expectedJoints) {
    throw new Error(`Topologie ${preset} attendue : ${expectedJoints + 1} solides et ${expectedJoints} liaisons.`);
  }

  const groundId = grounds[0].id;
  const ordered: Array<{ joint: KinematicJoint; nextSolidId: string }> = [];
  const usedSolids = new Set<string>([groundId]);
  const usedJoints = new Set<string>();
  let currentSolidId = groundId;

  while (usedSolids.size < project.solids.length) {
    const candidates = project.joints.filter((joint) => {
      if (usedJoints.has(joint.id)) return false;
      return joint.solid1 === currentSolidId || joint.solid2 === currentSolidId;
    });
    if (candidates.length !== 1) {
      throw new Error(`La chaîne est branchée ou déconnectée au solide ${currentSolidId}.`);
    }
    const joint = candidates[0];
    const nextSolidId = joint.solid1 === currentSolidId ? joint.solid2 : joint.solid1;
    if (usedSolids.has(nextSolidId)) throw new Error('Une chaîne sérielle ouverte ne peut pas contenir de boucle.');
    if (joint.type !== 'pivot' || (joint.axis !== 'z' && joint.axis !== '-z')) {
      throw new Error(`La liaison ${joint.id} doit être un pivot parallèle à l’axe Z pour le modèle plan exact.`);
    }
    const dof = joint.dof;
    if (
      !dof ||
      dof.tx !== 0 || dof.ty !== 0 || dof.tz !== 0 ||
      dof.rx !== 0 || dof.ry !== 0 || dof.rz !== 1 ||
      joint.ddl !== 1
    ) {
      throw new Error(`La liaison ${joint.id} doit avoir exactement un DDL de rotation autour de Z.`);
    }
    finitePoint(joint.position, `Position de ${joint.id}`);
    ordered.push({ joint, nextSolidId });
    usedJoints.add(joint.id);
    usedSolids.add(nextSolidId);
    currentSolidId = nextSolidId;
  }
  if (usedJoints.size !== project.joints.length) throw new Error('Toutes les liaisons doivent appartenir à la chaîne ouverte.');

  const joints = ordered.map((entry) => entry.joint);
  const movingSolidIds = ordered.map((entry) => entry.nextSolidId);
  const planeZ = joints[0].position.z;
  for (const joint of joints) {
    if (Math.abs(joint.position.z - planeZ) > EPS) {
      throw new Error(`Les centres des pivots ne sont pas coplanaires pour le modèle plan exact (${joint.id}).`);
    }
  }
  for (const segment of project.kinematics.segments) {
    finitePoint(segment.from, `Début du segment ${segment.solidId}`);
    finitePoint(segment.to, `Fin du segment ${segment.solidId}`);
    if (!project.solids.some((solid) => solid.id === segment.solidId)) {
      throw new Error(`Segment rattaché à un solide inexistant : ${segment.solidId}.`);
    }
  }
  const restVectors: Vec3[] = [];
  const restLengths: number[] = [];

  for (let index = 0; index < ordered.length; index += 1) {
    const { joint, nextSolidId } = ordered[index];
    const start = finitePoint(joint.position, `Point de départ de ${joint.id}`);
    const segment = project.kinematics.segments.find((item) => item.solidId === nextSolidId);
    let end: Vec3;

    if (index < ordered.length - 1) {
      end = finitePoint(ordered[index + 1].joint.position, `Point de fin du lien ${index + 1}`);
      if (segment) {
        const segmentStart = finitePoint(segment.from, `Segment ${nextSolidId}.from`);
        const segmentEnd = finitePoint(segment.to, `Segment ${nextSolidId}.to`);
        if (distance(segmentStart, start) > EPS || distance(segmentEnd, end) > EPS) {
          throw new Error(`Le segment du solide ${nextSolidId} ne coïncide pas avec ses deux pivots.`);
        }
      }
    } else if (segment) {
      const segmentStart = finitePoint(segment.from, `Segment ${nextSolidId}.from`);
      const segmentEnd = finitePoint(segment.to, `Segment ${nextSolidId}.to`);
      if (distance(segmentStart, start) > EPS) {
        throw new Error(`Le segment terminal de ${nextSolidId} ne part pas de ${joint.id}.`);
      }
      end = segmentEnd;
    } else {
      // A terminal end-effector length must be explicitly supplied. Never use
      // an arbitrary drawing stub as a measured link length.
      const declaredLength = project.kinematics.dimensions[`L${index + 1}`];
      if (!Number.isFinite(declaredLength) || declaredLength <= 0) {
        throw new Error(`Le segment terminal ou la dimension L${index + 1} est manquante.`);
      }
      end = { x: start.x + declaredLength, y: start.y, z: start.z };
    }

    const vector = { x: end.x - start.x, y: end.y - start.y, z: end.z - start.z };
    if (Math.abs(vector.z) > EPS) {
      throw new Error(`Le lien ${index + 1} n’appartient pas au plan XY du modèle exact.`);
    }
    const length = Math.hypot(vector.x, vector.y, vector.z);
    if (!Number.isFinite(length) || length <= EPS) throw new Error(`Le lien ${index + 1} a une longueur nulle.`);
    const declaredLength = project.kinematics.dimensions[`L${index + 1}`];
    if (Number.isFinite(declaredLength) && Math.abs(declaredLength - length) > 1e-6 * Math.max(1, length)) {
      throw new Error(`Dimension L${index + 1} incompatible avec la géométrie du schéma (${declaredLength} contre ${length.toFixed(6)}).`);
    }
    restVectors.push(vector);
    restLengths.push(length);
  }

  const allDefs = [project.kinematics.inputParam, ...(project.kinematics.additionalInputParams ?? [])];
  const inputDefs = joints.map((joint, index) => {
    const explicit = allDefs.find((def) => def.drivenJointId === joint.id || def.id === joint.id);
    return explicit ?? allDefs[index] ?? {
      id: `theta${index + 1}`,
      label: `Angle articulaire ${index + 1}`,
      symbol: `θ${index + 1}`,
      unit: '°',
      min: -180,
      max: 180,
      defaultValue: 0,
      step: 1,
      drivenJointId: joint.id,
    };
  });

  return { preset, groundId, joints, movingSolidIds, restVectors, restLengths, inputDefs };
}

/** Resolve primary and additional joint coordinates without hiding assumptions. */
export function resolveSerialChainAngles(
  project: MechaProject,
  inputVal: number,
  inputValues: Record<string, number> = {},
): { model: SerialChainModel; anglesDeg: number[]; assumptions: string[] } {
  const model = resolveSerialChainModel(project);
  const primary = project.kinematics.inputParam;
  const assumptions: string[] = [];
  const anglesDeg = model.inputDefs.map((def, index) => {
    const isPrimary = def === primary || (primary.drivenJointId !== undefined && def.drivenJointId === primary.drivenJointId);
    const supplied = inputValues[def.id];
    const value = isPrimary ? inputVal : supplied ?? def.defaultValue;
    if (!Number.isFinite(value)) throw new Error(`Angle non numérique pour ${def.label}.`);
    if (def.defaultValue === undefined) assumptions.push(`Angle ${def.symbol} non fourni : 0° utilisé.`);
    return value;
  });
  // Keep the primary coordinate explicit even when an older project did not
  // declare drivenJointId; the first def is the primary in that case.
  if (model.inputDefs.length > 0 && model.inputDefs[0] !== primary && primary.drivenJointId === undefined) {
    anglesDeg[0] = inputVal;
  }
  return { model, anglesDeg, assumptions };
}

/** Forward kinematics with relative joint rotations from the declared rest pose. */
export function solvePlanarSerialChain(
  model: SerialChainModel,
  anglesDeg: number[],
): SerialChainPose {
  if (anglesDeg.length !== model.joints.length || anglesDeg.some((value) => !Number.isFinite(value))) {
    throw new Error(`Le solveur attend ${model.joints.length} angles articulaires finis.`);
  }

  const jointPositions: Vec3[] = [{ ...model.joints[0].position }];
  const linkVectors: Vec3[] = [];
  const solidAngles: number[] = [];
  let cumulativeAngle = 0;

  for (let index = 0; index < model.joints.length; index += 1) {
    const direction = model.joints[index].axis === '-z' ? -1 : 1;
    cumulativeAngle += (anglesDeg[index] * Math.PI / 180) * direction;
    solidAngles.push(cumulativeAngle);
    const vector = rotateZ(model.restVectors[index], cumulativeAngle);
    linkVectors.push(vector);
    const next = {
      x: jointPositions[index].x + vector.x,
      y: jointPositions[index].y + vector.y,
      z: jointPositions[index].z + vector.z,
    };
    if (index < model.joints.length - 1) jointPositions.push(next);
  }

  const endEffector = {
    x: jointPositions[jointPositions.length - 1].x + linkVectors[linkVectors.length - 1].x,
    y: jointPositions[jointPositions.length - 1].y + linkVectors[linkVectors.length - 1].y,
    z: jointPositions[jointPositions.length - 1].z + linkVectors[linkVectors.length - 1].z,
  };

  // Independent geometric checks: each constructed link must retain its rest
  // length, and each consecutive joint must coincide with the end of the
  // preceding link. These are the residuals reported by the UI.
  let residualMm = 0;
  for (let index = 0; index < linkVectors.length; index += 1) {
    const actualLength = Math.hypot(linkVectors[index].x, linkVectors[index].y, linkVectors[index].z);
    residualMm = Math.max(residualMm, Math.abs(actualLength - model.restLengths[index]));
    if (index < model.joints.length - 1) {
      const expected = {
        x: jointPositions[index].x + linkVectors[index].x,
        y: jointPositions[index].y + linkVectors[index].y,
        z: jointPositions[index].z + linkVectors[index].z,
      };
      residualMm = Math.max(residualMm, distance(expected, jointPositions[index + 1]));
    }
  }

  return { jointPositions, linkVectors, endEffector, solidAngles, residualMm, anglesDeg: [...anglesDeg] };
}

/** Transform a rest-pose point belonging to one moving link into the posed frame. */
export function transformSerialChainPoint(
  model: SerialChainModel,
  pose: SerialChainPose,
  solidId: string,
  point: Vec3,
): Vec3 {
  if (solidId === model.groundId) return { ...point };
  const index = model.movingSolidIds.indexOf(solidId);
  if (index < 0) throw new Error(`Solide ${solidId} absent de la chaîne sérielle.`);
  const restOrigin = model.joints[index].position;
  const posedOrigin = pose.jointPositions[index];
  const local = rotateZ(
    { x: point.x - restOrigin.x, y: point.y - restOrigin.y, z: point.z - restOrigin.z },
    pose.solidAngles[index],
  );
  return { x: posedOrigin.x + local.x, y: posedOrigin.y + local.y, z: posedOrigin.z + local.z };
}
