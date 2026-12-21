import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * P3+ — Accessibility (axe) canaries on the key URL-backed routes.
 *
 * Runs the same WCAG tag set as the existing studio-smoke a11y check, but
 * per-route so a regression on one workshop is isolated. Requires a browser
 * (CI only — the sandbox has none), and `@axe-core/playwright` is a devDep.
 * Backend-independent: axe scans the rendered DOM, no /api needed.
 */
const baseUrl = new URL(process.env.E2E_BASE_URL || 'http://127.0.0.1:4173');
const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;

const ROUTES = [
  { path: '/', label: 'home' },
  { path: '/sysml-advanced', label: 'sysml-advanced' },
  { path: '/si-cad', label: 'si-cad' },
  { path: '/settings', label: 'settings' },
  { path: '/si-systems', label: 'modeling-systems' },
  { path: '/si-simlab', label: 'modeling-simlab' },
];

test.describe('accessibility (axe) on key routes (P3+)', () => {
  test.beforeEach(async ({ page }) => {
    if (bypassSecret) {
      await page.route('**/*', (route) => {
        const request = route.request();
        const target = new URL(request.url());
        if (target.origin !== baseUrl.origin) return route.continue();
        return route.continue({
          headers: { ...request.headers(), 'x-vercel-protection-bypass': bypassSecret },
        });
      });
    }
  });

  for (const route of ROUTES) {
    test(`no critical/serious axe violations on ${route.path}`, async ({ page }, testInfo) => {
      await page.goto(new URL(route.path, baseUrl).href, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#root')).not.toBeEmpty({ timeout: 15_000 });

      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      const issues = axe.violations.filter(
        (violation) => violation.impact === 'critical' || violation.impact === 'serious'
      );
      await testInfo.attach('axe-serious-critical.json', {
        body: JSON.stringify(issues, null, 2),
        contentType: 'application/json',
      });
      expect(issues, `${route.label} has serious/critical axe violations`).toEqual([]);
    });
  }
});
