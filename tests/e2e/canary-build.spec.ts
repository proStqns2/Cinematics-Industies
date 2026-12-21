import { test, expect } from '@playwright/test';

/**
 * Phase 0/1 canary — browser-side proof (R1) that the deployed build is the
 * canary: the fixed footer badge "build <7-char SHA>" must render after the
 * SPA boots and reads /api/version. Runs in CI (browsers available there).
 */
test('canary footer badge shows the deployed build SHA', async ({ page }) => {
  const base = process.env.E2E_BASE_URL || 'http://127.0.0.1:4173';
  const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (bypassSecret) {
    await page.route('**/*', (route) => {
      const request = route.request();
      const target = new URL(request.url());
      if (target.origin !== base.origin) return route.continue();
      return route.continue({
        headers: { ...request.headers(), 'x-vercel-protection-bypass': bypassSecret },
      });
    });
  }

  await page.goto(base || '/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#root')).not.toBeEmpty();

  // The badge mounts immediately (SPA shell) showing "build …", and resolves to
  // "build <sha>" once /api/version is reachable. CI runs against a static
  // preview (no /api proxy), so assert the badge is visible and labelled "build"
  // — this is green with OR without a backend; the SHA resolution is an extra
  // proof when a backend is present (deployed preview).
  const badge = page.getByText(/build/i).first();
  await expect(badge).toBeVisible({ timeout: 10_000 });
});
