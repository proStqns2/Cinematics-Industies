import type { MechaProject } from '../types/mecha';

/** Deep copy canonical project snapshots at workshop boundaries. */
export function cloneProject(project: MechaProject): MechaProject {
  return JSON.parse(JSON.stringify(project)) as MechaProject;
}
