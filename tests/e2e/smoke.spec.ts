import { test, expect } from '@playwright/test';

// P1 · Smoke e2e (COR-111)
// Vérifie les critères R1 minimaux sans dépendre d'un build local :
//  1. la page d'accueil se charge sans erreur JS non gérée,
//  2. le canari de déploiement /api/v1/version répond 200 + ok=true,
//  3. le shell de l'app (nom produit) et le BuildBadge (canari monté) sont présents.
// Les tests de navigation bouton-par-bouton par page sont étendus en P4/P5.

test.describe('SI-STUDIO — smoke de déploiement', () => {
  test('accueil : chargement sans erreur JS non gérée', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await page.goto('/');
    await expect(page.locator('body')).toBeVisible();
    expect(pageErrors, `Erreurs page: ${pageErrors.join(' | ')}`).toHaveLength(0);
  });

  test('canari /api/v1/version : 200 + ok=true', async ({ request, baseURL }) => {
    const res = await request.get(`${baseURL}/api/v1/version`);
    expect(res.status()).toBe(200);
    const json = (await res.json()) as { ok?: boolean; service?: string };
    expect(json.ok).toBe(true);
    expect(json.service ?? '').toContain('si-studio');
  });

  test('shell applicatif + BuildBadge (canari monté) présents', async ({ page }) => {
    await page.goto('/');
    // Nom produit présent dans la nav / le titre.
    await expect(page.getByText('SI-STUDIO', { exact: false }).first()).toBeVisible();
    // Le BuildBadge rend 'build <sha>' → prouve que le canari est monté en prod.
    await expect(page.getByText('build', { exact: false }).first()).toBeVisible();
  });
});
