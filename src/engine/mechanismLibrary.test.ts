import { describe, expect, it } from 'vitest';
import { estimateMobility, KinematicModelV1Schema } from '../core/mechanics/kinematicModel';
import { MECHANISM_LIBRARY, bielleManivellePlan, listMechanismNames, pantographePlan, quatreBarresPlan } from './mechanismLibrary';

describe('bibliothèque de mécanismes paramétriques (PROMPT §3.1 — local déterministe)', () => {
  it('chaque générateur produit un modèle valide (Zod) sans clé API', () => {
    for (const make of Object.values(MECHANISM_LIBRARY)) {
      const m = make();
      expect(KinematicModelV1Schema.safeParse(m).success).toBe(true);
    }
  });

  it('quadruple barres plan => m = 1 (Grübler plan : 3(n-1) - 2j = 1)', () => {
    const m = estimateMobility(quatreBarresPlan());
    expect(m.grueblerMobilityEstimate).toBe(1);
  });

  it('bieille-manivelle plan => m = 1', () => {
    const m = estimateMobility(bielleManivellePlan());
    expect(m.grueblerMobilityEstimate).toBe(1);
  });

  it('pantographe plan => m = 1', () => {
    const m = estimateMobility(pantographePlan());
    expect(m.grueblerMobilityEstimate).toBe(1);
  });

  it('listMechanismNames expose au moins 3 mécanismes réels', () => {
    expect(listMechanismNames().length).toBeGreaterThanOrEqual(3);
  });
});
