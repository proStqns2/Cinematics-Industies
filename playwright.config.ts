import { defineConfig } from '@playwright/test';

// P1 · e2e smoke (COR-111) — "chaque bouton fait ce qu'il annonce".
// Cible par défaut : déploiement de production Vercel (cinematics-industies.vercel.app).
// Surcharger via E2E_BASE_URL (ex: URL de preview Vercel d'une PR) si besoin.
const baseURL = process.env.E2E_BASE_URL || 'https://cinematics-industies.vercel.app';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  retries: 1,
  use: {
    baseURL,
    headless: true,
  },
  reporter: [['list']],
});
