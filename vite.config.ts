import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import wasm from 'vite-plugin-wasm';
import { visualizer } from 'rollup-plugin-visualizer';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

// SHA du commit de build injecté à la compilation (Section 6 — pied de page « build SHA »).
function resolveGitSha(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return process.env.GIT_SHA || 'dev';
  }
}

const directLucideEntry = fileURLToPath(new URL('./src/lib/lucide-react-direct.ts', import.meta.url));

// Vague « Architecture & Vitesse » — découpage par domaine (Section 6 du cahier des charges).
// Chaque moteur lourd (Three/R3F, Rapier WASM, Monaco, xyflow/ELK, AI SDK, PDF) est isolé dans
// son propre chunk Vite afin de respecter le budget bundle et le chargement à la demande.
function domainManualChunks(id: string): string | undefined {
  if (!id.includes('node_modules')) return undefined;
  if (id.includes('/node_modules/three/') || id.includes('/node_modules/@react-three/')) return 'three-engine';
  if (id.includes('/node_modules/@dimforge/rapier3d')) return 'cad-kernel';
  if (id.includes('/node_modules/@monaco-editor/') || id.includes('/node_modules/monaco-editor/')) return 'monaco';
  if (id.includes('/node_modules/@xyflow/') || id.includes('/node_modules/elkjs/')) return 'xyflow';
  if (
    id.includes('/node_modules/ai/') ||
    id.includes('/node_modules/@ai-sdk/') ||
    id.includes('/node_modules/@google/genai/') ||
    id.includes('/node_modules/@langchain/')
  )
    return 'ai-sdk';
  if (
    id.includes('/node_modules/jspdf/') ||
    id.includes('/node_modules/pdfjs-dist/') ||
    id.includes('/node_modules/html-to-image/') ||
    id.includes('/node_modules/katex/') ||
    id.includes('/node_modules/mermaid/')
  )
    return 'doc-export';
  if (id.includes('/node_modules/cytoscape/') || id.includes('/node_modules/d3-')) return 'graph-legacy';
  if (id.includes('/node_modules/uplot/')) return 'charts';
  if (id.includes('/node_modules/react/') || id.includes('/node_modules/scheduler/')) return 'vendor-react';
  return undefined;
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    wasm(),
    // Rapport de poids du bundle (Section 7 — preuve) ; activé via VITE_BUNDLE_REPORT=1 pour ne pas ralentir le build de prod.
    // Phase 1 : sortie double — treemap HTML (lecture) + raw-data JSON
    // (consommé par scripts/bundle-top.mjs : top 20 modules, doublons).
    process.env.VITE_BUNDLE_REPORT
      ? [
          visualizer({
            filename: 'dist/bundle-report.html',
            gzipSize: true,
            brotliSize: true,
            template: 'treemap',
          }),
          visualizer({
            filename: 'dist/bundle-stats.json',
            gzipSize: true,
            brotliSize: true,
            template: 'raw-data',
          }),
        ]
      : undefined,
  ].filter(Boolean),
  resolve: {
    alias: [{ find: /^lucide-react$/, replacement: directLucideEntry }],
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
    headers: {
      'Access-Control-Allow-Origin': '*',
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true,
  },
  worker: {
    format: 'es',
  },
  define: {
    // Exposé côté client via import.meta.env.VITE_GIT_SHA (pied de page de version).
    'import.meta.env.VITE_GIT_SHA': JSON.stringify(resolveGitSha()),
  },
  optimizeDeps: {
    // Paquets WASM / lourds : laissés hors pré-bundle pour un chargement correct en ESM (Section 0.règle 3).
    exclude: ['pdfjs-dist', '@dimforge/rapier3d-compat', 'three-bvh-csg'],
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    reportCompressedSize: false,
    chunkSizeWarningLimit: 4500,
    rollupOptions: {
      cache: false,
      maxParallelFileOps: 2,
      output: {
        manualChunks: domainManualChunks,
      },
    },
  },
});
