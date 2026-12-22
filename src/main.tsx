import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { RouterProvider } from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router } from './router/router';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BuildShaFooter } from './components/BuildShaFooter';

// Cache d'API typé (Section 2 — TanStack Query). Une seule instance, partagée par toute l'app.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

// Reversible, opt-in visual proposal flag. Defaults to the current theme unless explicitly selected.
const visualPaletteFlag = new URLSearchParams(window.location.search).get('palette');
if (visualPaletteFlag === 'PALETTE-V1') {
  document.documentElement.dataset.siPalette = visualPaletteFlag;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary label="root">
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <BuildShaFooter />
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
);
