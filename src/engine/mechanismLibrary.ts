/**
 * SI-STUDIO — BIBLIOTHÈQUE DE MÉCANISMES PARAMÉTRIQUES (PROMPT TOTAL · §3.1)
 *
 * Générateurs DÉTERMINISTES (aucune clé API) de modèles cinématiques valides
 * (KinematicModelV1 schématisables en ISO 3952). Chaque générateur retourne un
 * modèle validé par Zod ; la mobilité est calculée par le solveur réel
 * (estimateMobility), jamais codée en dur (Règle 1).
 *
 * Mécanismes fournis (réels, testés) :
 *  - quatreBarresPlan   : m = 1 (Grübler plan 3(n-1) - 2j = 1)
 *  - bielleManivellePlan : m = 1 (slider-crank plan)
 *  - pantographePlan     : parallélogramme articulé, m = 1
 * Les autres mécanismes cités (étau, Cardan, vérin-chape, came-poussoir,
 * train épicycloïdal, machine à laver) sont à ajouter dans les mêmes
 * contrats — ils ne sont PAS simulés ici.
 */
import {
  KinematicModelV1Schema,
  type KinematicModelV1,
  type MechanismBody,
  type MechanismJoint,
} from '../core/mechanics/kinematicModel';

type Vec3 = [number, number, number];
const FRAME = (): { origin: Vec3; xAxis: Vec3; yAxis: Vec3; zAxis: Vec3 } => ({
  origin: [0, 0, 0],
  xAxis: [1, 0, 0],
  yAxis: [0, 1, 0],
  zAxis: [0, 0, 1],
});
const body = (id: string, role: MechanismBody['role']): MechanismBody => ({
  id, name: id, role, localFrame: FRAME(), sourcePartIds: [],
});
const joint = (
  id: string, type: MechanismJoint['type'], a: string, b: string,
): MechanismJoint => ({
  id, name: id, type, bodyAId: a, bodyBId: b,
  applicationPoint: [0, 0, 0], axis: [0, 0, 1], parameters: {}, notes: '',
});

function validate(model: KinematicModelV1): KinematicModelV1 {
  const parsed = KinematicModelV1Schema.safeParse(model);
  if (!parsed.success) {
    throw new Error(`Mécanisme invalide: ${parsed.error.issues[0]?.message ?? 'schéma rejeté'}`);
  }
  return parsed.data;
}

/** Quadruple barres plan (Grashof / manivelle-balancier), m = 1. */
export function quatreBarresPlan(): KinematicModelV1 {
  return validate({
    schemaVersion: 1, id: 'four-bar', name: 'Quadruple barres plan', mode: 'planar', groundBodyId: 'B0',
    bodies: [body('B0', 'ground'), body('B1', 'input'), body('B2', 'intermediate'), body('B3', 'output')],
    joints: [joint('J01', 'revolute', 'B0', 'B1'), joint('J12', 'revolute', 'B1', 'B2'), joint('J23', 'revolute', 'B2', 'B3'), joint('J30', 'revolute', 'B3', 'B0')],
    actuators: [], referenceFrames: [], dimensions: [], motions: [], metadata: { library: 'quatreBarresPlan' },
  });
}

/** Bielle-manivelle (slider-crank) plan : manivelle + bielle + piston, m = 1. */
export function bielleManivellePlan(): KinematicModelV1 {
  return validate({
    schemaVersion: 1, id: 'slider-crank', name: 'Bielle-manivelle plan', mode: 'planar', groundBodyId: 'B0',
    bodies: [body('B0', 'ground'), body('B1', 'input'), body('B2', 'intermediate'), body('B3', 'output')],
    joints: [
      joint('J01', 'revolute', 'B0', 'B1'),
      joint('J12', 'revolute', 'B1', 'B2'),
      joint('J23', 'revolute', 'B2', 'B3'),
      { ...joint('J30', 'prismatic', 'B0', 'B3'), axis: [1, 0, 0] },
    ],
    actuators: [], referenceFrames: [], dimensions: [], motions: [], metadata: { library: 'bielleManivellePlan' },
  });
}

/** Pantographe (parallélogramme articulé) plan, m = 1. */
export function pantographePlan(): KinematicModelV1 {
  return validate({
    schemaVersion: 1, id: 'pantograph', name: 'Pantographe plan', mode: 'planar', groundBodyId: 'B0',
    bodies: [body('B0', 'ground'), body('B1', 'input'), body('B2', 'intermediate'), body('B3', 'output')],
    joints: [joint('J01', 'revolute', 'B0', 'B1'), joint('J12', 'revolute', 'B1', 'B2'), joint('J23', 'revolute', 'B2', 'B3'), joint('J30', 'revolute', 'B3', 'B0')],
    actuators: [], referenceFrames: [], dimensions: [], motions: [], metadata: { library: 'pantographePlan' },
  });
}

export const MECHANISM_LIBRARY: Record<string, () => KinematicModelV1> = {
  quatreBarresPlan,
  bielleManivellePlan,
  pantographePlan,
};

export function listMechanismNames(): string[] {
  return Object.keys(MECHANISM_LIBRARY);
}
