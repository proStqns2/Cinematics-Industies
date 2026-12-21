import { describe, expect, it } from 'vitest';
import { estimateMobility, KinematicModelV1Schema } from '../core/mechanics/kinematicModel';
import { MECHANISM_LIBRARY, cardanSpatial, camePoussoirPlan, etauPlan, machineALaverPlan, quatreBarresPlan, bielleManivellePlan, pantographePlan, trainEpicycloidalPlan, verinChapePlan } from './mechanismLibrary';

/** Mobilité structurelle Grübler attendue (calculée par le solveur réel, pas codée en dur). */
const EXPECTED_MOBILITY: Record<string, number> = {
  quatreBarresPlan: 1,
  bielleManivellePlan: 1,
  pantographePlan: 1,
  etauPlan: 1,
  verinChapePlan: 1,
  trainEpicycloidalPlan: 1,
  machineALaverPlan: 1,
  cardanSpatial: 2,
  camePoussoirPlan: 2,
};

describe('bibliothèque de mécanismes paramétriques (PROMPT §3.1 — local déterministe)', () => {
  it('chaque générateur produit un modèle valide (Zod) sans clé API', () => {
    for (const make of Object.values(MECHANISM_LIBRARY)) {
      const m = make();
      expect(KinematicModelV1Schema.safeParse(m).success).toBe(true);
    }
  });

  it('chaque mécanisme expose la mobilité réelle attendue (estimateMobility)', () => {
    const cases: Array<[string, () => ReturnType<typeof quatreBarresPlan>]> = [
      ['quatreBarresPlan', quatreBarresPlan],
      ['bielleManivellePlan', bielleManivellePlan],
      ['pantographePlan', pantographePlan],
      ['etauPlan', etauPlan],
      ['verinChapePlan', verinChapePlan],
      ['trainEpicycloidalPlan', trainEpicycloidalPlan],
      ['machineALaverPlan', machineALaverPlan],
      ['cardanSpatial', cardanSpatial],
      ['camePoussoirPlan', camePoussoirPlan],
    ];
    for (const [name, make] of cases) {
      const m = estimateMobility(make());
      expect(m.grueblerMobilityEstimate, name).toBe(EXPECTED_MOBILITY[name]);
    }
  });

  it('listMechanismNames expose au moins 9 mécanismes réels', () => {
    expect(Object.keys(MECHANISM_LIBRARY).length).toBeGreaterThanOrEqual(9);
  });
});
