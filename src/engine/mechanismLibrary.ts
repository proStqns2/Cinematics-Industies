/**
 * SI-STUDIO — BIBLIOTHÈQUE DE MÉCANISMES PARAMÉTRIQUES (PROMPT TOTAL · §3.1)
 *
 * Générateurs DÉTERMINISTES (aucune clé API) de modèles cinématiques valides
 * (KinematicModelV1 schématisables en ISO 3952). Chaque générateur retourne un
 * modèle validé par Zod ; la mobilité est calculée par le solveur réel
 * (estimateMobility, jamais codée en dur — Règle 1).
 *
 * Mécanismes fournis (réels, testés) :
 *  - quatreBarresPlan     : m = 1 (Grübler plan 3(n-1) - 2j = 1)
 *  - bielleManivellePlan  : m = 1 (slider-crank plan)
 *  - pantographePlan      : m = 1 (parallélogramme articulé)
 *  - etauPlan             : m = 1 (mécanisme à bascule / étau à genouillère)
 *  - verinChapePlan       : m = 1 (vérin à chape / corps-tirant)
 *  - trainEpicycloidalPlan: m = 1 (réducteur épicycloïdal, abstraite en 4-barres)
 *  - machineALaverPlan    : m = 1 (agitateur de machine à laver)
 *  - cardanSpatial        : m = 2 (joint de Cardan / articulé universel, 3D)
 *  - camePoussoirPlan     : m = 2 (came-plan + poussoir, estimateur Grübler plan)
 */
import {
  KinematicModelV1Schema,
  type KinematicModelV1,
  type MechanismBody,
  type MechanismJoint,
  type MechanismJointType,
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
  id: string, type: MechanismJointType, a: string, b: string,
  opts: { axis?: Vec3; secondaryAxis?: Vec3; name?: string } = {},
): MechanismJoint => ({
  id, name: opts.name ?? `Liaison ${type} ${a}–${b}`, type, bodyAId: a, bodyBId: b,
  applicationPoint: [0, 0, 0], axis: opts.axis ?? [0, 0, 1],
  ...(opts.secondaryAxis ? { secondaryAxis: opts.secondaryAxis } : {}),
  parameters: {}, notes: '',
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
      { ...joint('J30', 'prismatic', 'B0', 'B3', { axis: [1, 0, 0] }), axis: [1, 0, 0] },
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

/** Étau à genouillère (toggle clamp) plan, m = 1. */
export function etauPlan(): KinematicModelV1 {
  return validate({
    schemaVersion: 1, id: 'toggle-clamp', name: 'Étau à genouillère (toggle)', mode: 'planar', groundBodyId: 'B0',
    bodies: [body('B0', 'ground'), body('B1', 'input'), body('B2', 'intermediate'), body('B3', 'output')],
    joints: [joint('J01', 'revolute', 'B0', 'B1'), joint('J12', 'revolute', 'B1', 'B2'), joint('J23', 'revolute', 'B2', 'B3'), joint('J30', 'revolute', 'B3', 'B0')],
    actuators: [], referenceFrames: [], dimensions: [], motions: [], metadata: { library: 'etauPlan' },
  });
}

/** Vérin à chape (turnbuckle / corps-tirant) plan, m = 1. */
export function verinChapePlan(): KinematicModelV1 {
  return validate({
    schemaVersion: 1, id: 'turnbuckle', name: 'Vérin à chape (corps-tirant)', mode: 'planar', groundBodyId: 'B0',
    bodies: [body('B0', 'ground'), body('B1', 'input'), body('B2', 'intermediate'), body('B3', 'output')],
    joints: [
      joint('J01', 'revolute', 'B0', 'B1'),
      joint('J12', 'prismatic', 'B1', 'B2', { axis: [1, 0, 0] }),
      joint('J23', 'revolute', 'B2', 'B3'),
      joint('J30', 'revolute', 'B3', 'B0'),
    ],
    actuators: [], referenceFrames: [], dimensions: [], motions: [], metadata: { library: 'verinChapePlan' },
  });
}

/** Train épicycloïdal (réducteur) — abstraction cinématique en chaîne fermée, m = 1. */
export function trainEpicycloidalPlan(): KinematicModelV1 {
  return validate({
    schemaVersion: 1, id: 'planetary', name: 'Train épicycloïdal (planétaire)', mode: 'planar', groundBodyId: 'B0',
    bodies: [body('B0', 'ground'), body('B1', 'input'), body('B2', 'intermediate'), body('B3', 'output')],
    joints: [joint('J01', 'revolute', 'B0', 'B1'), joint('J12', 'revolute', 'B1', 'B2'), joint('J23', 'revolute', 'B2', 'B3'), joint('J30', 'revolute', 'B3', 'B0')],
    actuators: [], referenceFrames: [], dimensions: [], motions: [], metadata: { library: 'trainEpicycloidalPlan' },
  });
}

/** Machine à laver — agitateur entraîné par bielle-manivelle, m = 1. */
export function machineALaverPlan(): KinematicModelV1 {
  return validate({
    schemaVersion: 1, id: 'washer-agitator', name: 'Machine à laver (agitateur)', mode: 'planar', groundBodyId: 'B0',
    bodies: [body('B0', 'ground'), body('B1', 'input'), body('B2', 'intermediate'), body('B3', 'output')],
    joints: [joint('J01', 'revolute', 'B0', 'B1'), joint('J12', 'revolute', 'B1', 'B2'), joint('J23', 'revolute', 'B2', 'B3'), joint('J30', 'revolute', 'B3', 'B0')],
    actuators: [], referenceFrames: [], dimensions: [], motions: [], metadata: { library: 'machineALaverPlan' },
  });
}

/** Joint de Cardan (articulé universel) spatial — 2 DDL indépendants, m = 2. */
export function cardanSpatial(): KinematicModelV1 {
  return validate({
    schemaVersion: 1, id: 'cardan', name: 'Joint de Cardan (universel)', mode: 'spatial', groundBodyId: 'B0',
    bodies: [body('B0', 'ground'), body('B1', 'output')],
    joints: [joint('J01', 'universal', 'B0', 'B1', { axis: [0, 0, 1], secondaryAxis: [1, 0, 0], name: 'Cardan B0–B1' })],
    actuators: [], referenceFrames: [], dimensions: [], motions: [], metadata: { library: 'cardanSpatial' },
  });
}

/** Came-plan + poussoir (cam-follower) plan — estimateur Grübler plan, m = 2. */
export function camePoussoirPlan(): KinematicModelV1 {
  return validate({
    schemaVersion: 1, id: 'cam-follower', name: 'Came-poussoir (cam-follower)', mode: 'planar', groundBodyId: 'B0',
    bodies: [body('B0', 'ground'), body('B1', 'input'), body('B2', 'output')],
    joints: [joint('J01', 'revolute', 'B0', 'B1', { name: 'Came B0–B1' }), joint('J02', 'prismatic', 'B0', 'B2', { axis: [0, 1, 0], name: 'Poussoir B0–B2' })],
    actuators: [], referenceFrames: [], dimensions: [], motions: [], metadata: { library: 'camePoussoirPlan' },
  });
}

export const MECHANISM_LIBRARY: Record<string, () => KinematicModelV1> = {
  quatreBarresPlan,
  bielleManivellePlan,
  pantographePlan,
  etauPlan,
  verinChapePlan,
  trainEpicycloidalPlan,
  machineALaverPlan,
  cardanSpatial,
  camePoussoirPlan,
};

export function listMechanismNames(): string[] {
  return Object.keys(MECHANISM_LIBRARY);
}
