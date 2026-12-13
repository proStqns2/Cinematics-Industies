import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.beforeEach(async ({ page }) => {
  const base = new URL(process.env.E2E_BASE_URL || 'http://127.0.0.1:4173');
  const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (!bypassSecret) return;
  await page.route('**/*', (route) => {
    const request = route.request();
    const target = new URL(request.url());
    if (target.origin !== base.origin) return route.continue();
    return route.continue({ headers: { ...request.headers(), 'x-vercel-protection-bypass': bypassSecret } });
  });
});

const studioRoutes = [
  { path: '/', label: 'SI-SPARK' },
  { path: '/si-cad', label: 'SI-CAD' },
  { path: '/si-simlab', label: 'SI-SimLab' },
  { path: '/sysml-advanced', label: 'SysML Advanced' },
] as const;

test.describe('Studio routes — browser smoke, accessibility, and evidence screenshots', () => {
  for (const route of studioRoutes) {
    test(`${route.label} route renders and exposes named controls`, async ({ page }, testInfo) => {
      const runtimeErrors: string[] = [];
      page.on('pageerror', (error) => runtimeErrors.push(error.message));
      const response = await page.goto(route.path, { waitUntil: 'domcontentloaded' });
      expect(response?.ok(), `${route.path} should serve a page`).toBeTruthy();
      await expect(page.locator('body')).not.toBeEmpty();
      await page.waitForTimeout(1_250);
      if (route.path === '/') {
        const throne = page.locator('picture img[fetchpriority="high"]');
        await expect(throne).toHaveAttribute('width', '1920');
        await expect.poll(() => throne.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
      }

      const inventory = await page.locator('button:visible, [role="button"]:visible, input:visible, select:visible, textarea:visible').evaluateAll((elements) => elements.map((element) => {
        const node = element as HTMLElement;
        return {
          tag: node.tagName,
          role: node.getAttribute('role'),
          name: node.getAttribute('aria-label') || node.getAttribute('title') || (node.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => document.getElementById(id)?.textContent?.trim() || '').join(' ') || node.innerText?.trim() || node.closest('label')?.innerText?.trim() || (node.id ? document.querySelector(`label[for="${CSS.escape(node.id)}"]`)?.textContent?.trim() : '') || (node as HTMLInputElement).placeholder || '',
          disabled: (node as HTMLButtonElement).disabled || node.getAttribute('aria-disabled') === 'true',
        };
      }));
      expect(inventory.length, `${route.label} should expose interactive controls`).toBeGreaterThan(0);
      const unnamed = inventory.filter((control) => !control.name);
      await testInfo.attach('visible-control-inventory.json', { body: JSON.stringify({ route, inventory, unnamedControlCount: unnamed.length }, null, 2), contentType: 'application/json' });
      expect(unnamed, `${route.label} must give each visible interactive control an accessible name`).toEqual([]);

      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const serious = axe.violations.filter((violation) => violation.impact === 'critical' || violation.impact === 'serious');
      await testInfo.attach('axe-serious-critical.json', { body: JSON.stringify(serious, null, 2), contentType: 'application/json' });
      expect(serious, `${route.label} has serious/critical axe violations`).toEqual([]);
      await page.screenshot({ path: testInfo.outputPath(`${route.label.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}.png`), fullPage: true, animations: 'disabled' });
      expect(runtimeErrors, `${route.label} raised browser runtime errors`).toEqual([]);
    });
  }
});

test('SI-SPARK navigation opens the real SI-CAD and IDE Pro 3D workspaces', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /IDE Pro 3D/ }).click();
  await expect(page.getByRole('heading', { name: /Générateur 3D C#/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'API & limites C#' })).toBeVisible();
  await page.getByRole('button', { name: /SI-CAD/ }).click();
  await expect(page.getByRole('textbox', { name: "Nom de l'assemblage SI-CAD" })).toBeVisible();
});

test('SI-SimLab view switch preserves an observable, accessible route change', async ({ page }) => {
  await page.goto('/si-simlab', { waitUntil: 'domcontentloaded' });
  const simlab = page.getByRole('tab', { name: 'SI-SimLab' });
  await expect(simlab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'Block Studio' })).toBeVisible();
  await page.getByRole('button', { name: 'Block Studio' }).click();
  await expect(page.getByRole('region', { name: 'Éditeur du diagramme de blocs SI-SimLab' })).toBeVisible();
  await page.getByRole('tab', { name: 'SI-Systems IDE' }).click();
  await expect(page.getByRole('tab', { name: 'SI-Systems IDE' })).toHaveAttribute('aria-selected', 'true');
});
