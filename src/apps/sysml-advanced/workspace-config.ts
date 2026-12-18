import {
  type SaDiagramKind,
  type SaRelationKind,
  type WorkspaceArea,
} from './model.ts';

/** Copy used by the workspace navigation; kept separate from the stateful shell. */
export const AREA_SUMMARIES: Record<WorkspaceArea, string> = {
  project: 'Gestion du projet vierge et structure MagicGrid.',
  model: 'Diagrammes reliés au dépôt sémantique du projet actif.',
  uml: 'Modèles UML séparés du métamodèle SysML.',
  requirements: 'Édition et contrôle local des exigences et liens.',
  physics: 'Calculs analytiques explicités ; pas de faux solveur numérique.',
  interop: 'Export JSON canonique versionné, PlantUML et instantanés.',
};

/** Default semantic relation chosen for each diagram when adding an edge. */
export const DIAGRAM_RELATION: Record<SaDiagramKind, SaRelationKind> = {
  bdd: 'composition',
  ibd: 'connector',
  req: 'deriveReqt',
  par: 'binding',
  act: 'controlFlow',
  seq: 'association',
  stm: 'transition',
  uc: 'include',
  'uml-class': 'association',
};

/** Relation choices are intentionally scoped to the active diagram notation. */
export const DIAGRAM_RELATION_OPTIONS: Record<SaDiagramKind, SaRelationKind[]> = {
  bdd: ['composition', 'aggregation', 'generalization', 'dependency'],
  ibd: ['connector', 'itemFlow'],
  req: ['deriveReqt', 'satisfy', 'verify', 'refine', 'trace', 'allocate'],
  par: ['binding'],
  act: ['controlFlow', 'objectFlow'],
  seq: ['association'],
  stm: ['transition'],
  uc: ['association', 'include', 'extend', 'generalization'],
  'uml-class': ['association', 'generalization', 'dependency'],
};
