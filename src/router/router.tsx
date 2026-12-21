import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router';
import App from '../App';

/**
 * Route registry (ADR-001: TanStack Router — PO décision 2026-12-20).
 *
 * Design de strangler (R2) : l'app conserve `activeWorkshop` comme pilote de
 * rendu (source de vérité de la vue). Le routeur est l'autorité typée pour
 * l'URL et l'historique du navigateur. Le rendu par composant de route
 * (lazy React.lazy des 4 vues déjà en place) sera branché sur des routes
 * dédiées lors du split de App.tsx (P2-d). Le listener `popstate` existant
 * dans App.tsx reste le repli pushState (R9 / demande PO).
 */
const rootRoute = createRootRoute({
  component: () => (
    <>
      <App />
      {/* Outlet needed so the router can mount the matched child routes. */}
      <Outlet />
    </>
  ),
});

const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: () => null });
const sysmlAdvancedRoute = createRoute({ getParentRoute: () => rootRoute, path: 'sysml-advanced', component: () => null });
const siCadRoute = createRoute({ getParentRoute: () => rootRoute, path: 'si-cad', component: () => null });
const settingsRoute = createRoute({ getParentRoute: () => rootRoute, path: 'settings', component: () => null });
const systemsRoute = createRoute({ getParentRoute: () => rootRoute, path: 'si-systems', component: () => null });
const simlabRoute = createRoute({ getParentRoute: () => rootRoute, path: 'si-simlab', component: () => null });
const freecadTechRoute = createRoute({ getParentRoute: () => rootRoute, path: 'freecad-tech', component: () => null });
const sparkRoute = createRoute({ getParentRoute: () => rootRoute, path: 'spark', component: () => null });

const routeTree = rootRoute.addChildren([
  indexRoute,
  sysmlAdvancedRoute,
  siCadRoute,
  settingsRoute,
  systemsRoute,
  simlabRoute,
  freecadTechRoute,
  sparkRoute,
]);

export const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
