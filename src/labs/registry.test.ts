import { describe, expect, it } from 'vitest';
import { LAB_REGISTRY, getLabById, getLabByRoute } from './registry';

describe('registre des laboratoires (SI-STUDIO)', () => {
  it('expose au moins 10 ateliers réels', () => {
    expect(LAB_REGISTRY.length).toBeGreaterThanOrEqual(10);
  });

  it('garantit unicité des id et des routes', () => {
    const ids = LAB_REGISTRY.map((l) => l.id);
    const routes = LAB_REGISTRY.map((l) => l.route);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(routes).size).toBe(routes.length);
  });

  it('associe un lazyComponent typé à chaque atelier', () => {
    for (const lab of LAB_REGISTRY) {
      // lazy() et les icônes Lucide (forwardRef) sont des objets marqués $$typeof, pas des fonctions.
      const hasExotic = (c: unknown) =>
        typeof c === 'object' && c !== null && '$$typeof' in (c as object);
      expect(hasExotic(lab.lazyComponent)).toBe(true);
      expect(hasExotic(lab.icon)).toBe(true);
      expect(lab.status).toMatch(/^(actif|bientot)$/);
    }
  });

  it('résout par id et par route', () => {
    expect(getLabById('home')?.route).toBe('/');
    expect(getLabByRoute('/si-cad')?.id).toBe('si-cad');
    expect(getLabById('inexistant')).toBeUndefined();
  });
});
