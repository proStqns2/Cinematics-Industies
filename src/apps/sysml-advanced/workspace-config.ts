import type { SaDiagramKind, SaRelationKind, WorkspaceArea } from './model';

export const AREA_SUMMARIES: Record<WorkspaceArea, string> = {
  project: 'MagicGrid scaffolding, packages and project metadata.',
  model: 'Core SysML blocks, parts, ports and relationships.',
  uml: 'UML class models and reverse-engineered structures.',
  engineering: 'BDD / IBD / Parametric engineering diagrams.',
  requirements: 'Requirements capture and satisfaction traceability.',
  behavior: 'Activities, sequences, state machines and simulation.',
  physics: 'Parametric and physics analytics lab.',
  safety: 'FMEA, hazards and reliability analysis.',
  interop: 'Import / export and reporting.',
};

export const DIAGRAM_RELATION: Record<SaDiagramKind, SaRelationKind> = {
  bdd: 'composition',
  ibd: 'itemFlow',
  req: 'satisfy',
  par: 'allocate',
  act: 'objectFlow',
  seq: 'connector',
  stm: 'transition',
  uc: 'association',
  'uml-class': 'association',
};

export const DIAGRAM_RELATION_OPTIONS: Record<SaDiagramKind, SaRelationKind[]> = {
  bdd: ['composition', 'aggregation', 'generalization', 'dependency', 'association'],
  ibd: ['itemFlow', 'composition', 'aggregation', 'connector', 'binding'],
  req: ['satisfy', 'verify', 'deriveReqt', 'refine', 'trace'],
  par: ['allocate', 'binding', 'dependency'],
  act: ['controlFlow', 'objectFlow', 'dependency'],
  seq: ['connector', 'dependency', 'association'],
  stm: ['transition', 'dependency'],
  uc: ['association', 'include', 'extend', 'generalization', 'dependency'],
  'uml-class': ['association', 'aggregation', 'composition', 'generalization', 'dependency'],
};
