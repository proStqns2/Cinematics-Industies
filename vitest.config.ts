import { defineConfig } from 'vitest/config';

// Configuration des tests (Section 6 — Vitest). Réutilise la résolution Vite.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    globals: false,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.*', 'src/**/types/**'],
    },
  },
});
