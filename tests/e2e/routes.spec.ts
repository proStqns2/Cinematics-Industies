import { test, expect } from '@playwright/test';

/**
 * P3 — Route canaries (ADR-001).
 *
 * Proves each URL-backed route deep-links correctly through the SPA:
 *   1. the SPA boots and mounts into #root,
 *   2. no React error overlay is shown (the route component rendered),
 *   3. the URL is preserved (the router resolved the deep link, no redirect).
 *
 * Intentionally BACKEND-INDEPENDENT: CI runs `npm run preview` (static only,
 * no /api proxy), so this must pass without a backend. The SHA badge (which
 * needs /api/version) is covered by canary-build.spec.ts.
 */
const baseUrl = new URL(process.env.E2E_BASE_URL || 'http://127.0.0.1:4173');
const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;

const ROUTES = [
  { path: '/', label: 'home' },
  { path: '/sysml-advanced', label: 'sysml-advanced' },
  { path: '/si-cad', label: 'si-cad' },
  { path: '/settings', label: 'settings' },
  { path: '/si-systems', label: 'modeling (si-systems)' },
  { path: '/si-simlab', label: 'modeling (si-simlab)' },
];

test.describe('route canaries (P3)', () => {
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
    test(`deep-link ${route.path} boots the SPA without crashing`, async ({ page }) => {
      await page.goto(new URL(route.path, baseUrl).href, { waitUntil: 'domcontentloaded' });

      // SPA mounted.
      await expect(page.locator('#root')).not.toBeEmpty({ timeout: 15_000 });

      // No React error overlay ("Application error: a client-side exception has occurred").
      await expect(page.getByText(/application error/i)).toHaveCount(0);

      // The workshop view mounted a real heading (not an empty shell). Every
      // route component renders at least one h1/h2/h3 title.
      await expect(page.locator('h1, h2, h3').first()).not.toBeEmpty({ timeout: 5_000 });

      // The router preserved the deep-linked path (no silent redirect to home).
      if (route.path !== '/') {
        await expect(page).toHaveURL(new RegExp(`/${route.path.replace('/', '\\/')}`));
      }
    });
  }
});
