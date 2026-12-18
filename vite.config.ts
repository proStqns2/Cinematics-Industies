import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

const directLucideEntry = fileURLToPath(new URL('./src/lib/lucide-react-direct.ts', import.meta.url));

export default defineConfig({
  // Expose only the public commit SHA; never expose the broader Vercel environment.
  define: {
    __SI_STUDIO_BUILD_SHA__: JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA || 'unknown'),
  },
  plugins: [react(), tailwindcss()],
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
  optimizeDeps: {
    exclude: ['pdfjs-dist'],
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    reportCompressedSize: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      cache: false,
      maxParallelFileOps: 2,
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('pdfjs-dist')) return 'vendor-pdf';
          if (id.includes('katex')) return 'vendor-katex';
          if (id.includes('/three-bvh-csg/') || id.includes('/three-mesh-bvh/')) return 'vendor-csg';
          if (id.includes('/three/')) return 'vendor-three';
          if (id.includes('/mathjs/')) return 'vendor-math';
          if (id.includes('/matter-js/')) return 'vendor-physics';
          if (id.includes('/cytoscape/') || id.includes('/d3-')) return 'vendor-graph';
          if (id.includes('/@xyflow/')) return 'vendor-xyflow';
          if (id.includes('/framer-motion/') || id.includes('/motion-')) return 'vendor-motion';
          if (id.includes('/yjs/') || id.includes('/comlink/') || id.includes('/zod/')) return 'vendor-collab';
          if (id.includes('/@google/genai/')) return 'vendor-ai';
          if (id.includes('/@supabase/')) return 'vendor-supabase';
          if (id.includes('/@monaco-editor/')) return 'vendor-monaco';
          if (id.includes('/effect/')) return 'vendor-effect';
          if (id.includes('/elkjs/')) return 'vendor-elk';
          if (id.includes('/jspdf/') || id.includes('/html-to-image/') || id.includes('/fflate/')) return 'vendor-pdf-export';
          if (id.includes('/@dimforge/rapier3d-compat/')) return 'vendor-rapier';
          if (id.includes('/react-dom/') || id.includes('/react/') || id.includes('/lucide-react/')) return 'vendor-react';
          return undefined;
        },
      },
    },
  },
});
