import { describe, expect, it } from 'vitest';
import { MECHANISM_LIBRARY } from './mechanismLibrary';
import { mechanismToMechaProject } from './mechanismToProject';

describe('adaptateur bibliothèque → MechaProject (UI §3.1)', () => {
  for (const [name, make] of Object.entries(MECHANISM_LIBRARY)) {
    it(`${name} produit un MechaProject complet et sérialisable`, () => {
      const project = mechanismToMechaProject(make());
      // structure minimale requise
      expect(project.solids.length).toBeGreaterThanOrEqual(2);
      expect(project.joints.length).toBeGreaterThanOrEqual(1);
      expect(project.bddBlocks.length).toBeGreaterThan(0);
      expect(project.ibd.parts.length).toBe(project.solids.length);
      expect(project.ibd.connectors.length).toBe(project.joints.length);
      expect(project.requirements.length).toBeGreaterThan(0);
      // le ground est bien marqué
      expect(project.solids.some((s) => s.isGround)).toBe(true);
      // sérialisation JSON sans perte
      const round = JSON.parse(JSON.stringify(project));
      expect(round.solids.length).toBe(project.solids.length);
    });
  }
});
