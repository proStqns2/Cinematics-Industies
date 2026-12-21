import type { WorkshopId } from '../types/mecha';

export interface ResolvedWorkspace {
  workshop: WorkshopId;
  modelingTab?: 'sicad' | 'simlab' | 'ide3d';
}

/**
 * Route registry (ADR-001) — résolution PURE pathname -> workspace actif.
 *
 * Extrait de App.tsx (P2-d) pour dé-dupliquer la logique de routage et la
 * rendre unit-testable. L'app conserve `activeWorkshop` comme pilote de rendu ;
 * l'URL et la vue peuvent diverger volontairement (ex. `ide3d` pousse `/` mais
 * affiche `modeling`). Cette fonction ne fait QUE la résolution depuis l'URL.
 */
export function resolveWorkspaceFromPath(pathname: string): ResolvedWorkspace {
  const path = (pathname || '/').replace(/\/$/, '') || '/';
  if (path === '/sysml-advanced') return { workshop: 'sysml-advanced' };
  if (path === '/si-cad') return { workshop: 'si-cad' };
  if (path === '/si-systems' || path === '/si-simlab') {
    return { workshop: 'modeling', modelingTab: 'simlab' };
  }
  if (path === '/settings') return { workshop: 'settings' };
  if (path === '/spark') return { workshop: 'spark' };
  return { workshop: 'home' };
}
