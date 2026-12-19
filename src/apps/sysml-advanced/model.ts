import { z } from 'zod';

export const SYSML_ADVANCED_SCHEMA_VERSION = 1 as const;

export const PositionSchema = z.object({ x: z.number().finite(), y: z.number().finite() });
export const SaElementKindSchema = z.enum([
  'block', 'part', 'port', 'requirement', 'function', 'useCase', 'activity', 'state',
  'valueProperty', 'constraint', 'testCase', 'failureMode', 'hazard', 'umlClass',
]);
export const SaRelationKindSchema = z.enum([
  'composition', 'aggregation', 'generalization', 'dependency', 'connector', 'itemFlow',
  'deriveReqt', 'satisfy', 'verify', 'refine', 'trace', 'allocate', 'include', 'extend',
  'controlFlow', 'objectFlow', 'transition', 'binding', 'association',
]);
export const SaDiagramKindSchema = z.enum(['bdd', 'ibd', 'req', 'par', 'act', 'seq', 'stm', 'uc', 'uml-class']);

export const SaElementSchema = z.object({
  id: z.string().uuid(),
  kind: SaElementKindSchema,
  name: z.string().min(1).max(180),
  description: z.string().max(5000).default(''),
  packageId: z.string().uuid().nullable().default(null),
  properties: z.record(z.string(), z.unknown()).default({}),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export const SaRelationshipSchema = z.object({
  id: z.string().uuid(),
  kind: SaRelationKindSchema,
  sourceId: z.string().uuid(),
  targetId: z.string().uuid(),
  label: z.string().max(240).default(''),
  properties: z.record(z.string(), z.unknown()).default({}),
});
export const SaPackageSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(180),
  domain: z.enum(['problem', 'solution', 'implementation']),
  level: z.string().default(''),
  parentId: z.string().uuid().nullable().default(null),
});
export const SaViewSchema = z.object({
  kind: SaDiagramKindSchema,
  elementIds: z.array(z.string().uuid()).default([]),
  positions: z.record(z.string(), PositionSchema).default({}),
  isComplete: z.boolean().default(false),
});
export const SaAnalysisDefinitionSchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(['parametric', 'thermal-analytic', 'aero-analytic', 'structural-analytic', 'kinematics-analytic']),
  name: z.string().min(1),
  createdAt: z.string(),
  inputs: z.record(z.string(), z.unknown()),
  formula: z.string(),
});
export const SaExecutionJobSchema = z.object({
  id: z.string().uuid(),
  analysisId: z.string().uuid(),
  engine: z.string().min(1),
  status: z.enum(['completed', 'rejected']),
  startedAt: z.string(),
  completedAt: z.string(),
  inputs: z.record(z.string(), z.unknown()),
  outputs: z.record(z.string(), z.unknown()),
  logs: z.array(z.string()),
});
export const SaRevisionSchema = z.object({
  id: z.string().uuid(),
  label: z.string().min(1),
  createdAt: z.string(),
  elementCount: z.number().int().nonnegative(),
  relationshipCount: z.number().int().nonnegative(),
  snapshot: z.string(),
});
export const SysMLAdvancedProjectSchema = z.object({
  schemaVersion: z.literal(SYSML_ADVANCED_SCHEMA_VERSION),
  id: z.string().uuid(),
  name: z.string().min(1).max(160),
  description: z.string().max(2000).default(''),
  createdAt: z.string(),
  updatedAt: z.string(),
  archived: z.boolean().default(false),
  semantic: z.object({
    packages: z.array(SaPackageSchema).default([]),
    elements: z.array(SaElementSchema).default([]),
    relationships: z.array(SaRelationshipSchema).default([]),
  }),
  views: z.array(SaViewSchema).default([]),
  analyses: z.array(SaAnalysisDefinitionSchema).default([]),
  executionJobs: z.array(SaExecutionJobSchema).default([]),
  revisions: z.array(SaRevisionSchema).default([]),
});

export type SaElementKind = z.infer<typeof SaElementKindSchema>;
export type SaRelationKind = z.infer<typeof SaRelationKindSchema>;
export type SaDiagramKind = z.infer<typeof SaDiagramKindSchema>;
export type SaElement = z.infer<typeof SaElementSchema>;
export type SaRelationship = z.infer<typeof SaRelationshipSchema>;
export type SaPackage = z.infer<typeof SaPackageSchema>;
export type SaView = z.infer<typeof SaViewSchema>;
export type SaRevision = z.infer<typeof SaRevisionSchema>;
export type SaAnalysisDefinition = z.infer<typeof SaAnalysisDefinitionSchema>;
export type SaExecutionJob = z.infer<typeof SaExecutionJobSchema>;
export type SysMLAdvancedProject = z.infer<typeof SysMLAdvancedProjectSchema>;

export const DIAGRAMS: Array<{ id: SaDiagramKind; label: string; standard: string }> = [
  { id: 'bdd', label: 'Block Definition', standard: 'SysML v1.6' },
  { id: 'ibd', label: 'Internal Block', standard: 'SysML v1.6' },
  { id: 'req', label: 'Requirements', standard: 'SysML v1.6' },
  { id: 'par', label: 'Parametric', standard: 'SysML v1.6' },
  { id: 'act', label: 'Activity', standard: 'SysML v1.6' },
  { id: 'seq', label: 'Sequence', standard: 'SysML v1.6' },
  { id: 'stm', label: 'State Machine', standard: 'SysML v1.6' },
  { id: 'uc', label: 'Use Case', standard: 'SysML v1.6' },
  { id: 'uml-class', label: 'Class', standard: 'UML 2.x' },
];

export const WORKSPACE_AREAS = [
  { id: 'project', label: 'Project & MagicGrid', short: '01' },
  { id: 'model', label: 'SysML Modeling', short: '02' },
  { id: 'uml', label: 'UML & Reverse Engineering', short: '03' },
  { id: 'engineering', label: 'Engineering Diagrams', short: '04' },
  { id: 'requirements', label: 'Requirements & Traceability', short: '05' },
  { id: 'behavior', label: 'Behavior & Simulation', short: '06' },
  { id: 'physics', label: 'Physics & Parametric Lab', short: '07' },
  { id: 'safety', label: 'Safety & Reliability', short: '08' },
  { id: 'interop', label: 'Interoperability & Reports', short: '09' },
] as const;
export type WorkspaceArea = (typeof WORKSPACE_AREAS)[number]['id'];

export const MAGICGRID_CELLS = [
  { domain: 'Problem Domain', perspective: 'Black Box', artifacts: ['Stakeholder Needs', 'System Context', 'Use Cases', 'Measures of Effectiveness', 'Conceptual FMEA'] },
  { domain: 'Problem Domain', perspective: 'White Box', artifacts: ['Functional Analysis', 'Conceptual Subsystems', 'Subsystem MoEs', 'Functional FMEA', 'Need Traceability'] },
  { domain: 'Solution Domain', perspective: 'System · LSA', artifacts: ['System Requirements', 'System Structure', 'System Behavior', 'System Parameters', 'System Safety'] },
  { domain: 'Solution Domain', perspective: 'Subsystem · LSSA', artifacts: ['Subsystem Requirements', 'Subsystem Structure', 'Subsystem Behavior', 'Subsystem Parameters', 'Subsystem Safety'] },
  { domain: 'Solution Domain', perspective: 'Component', artifacts: ['Component Requirements', 'Component Structure', 'Component Behavior', 'Component Parameters', 'Component Safety'] },
  { domain: 'Solution Domain', perspective: 'Configuration', artifacts: ['Integrated Structure', 'Interface Verification', 'Integrated Behavior', 'Configuration Parameters', 'Trade-Off Analysis'] },
  { domain: 'Implementation Domain', perspective: 'Implementation', artifacts: ['Implementation Requirements', 'Technical Specifications', 'Verification Records', 'Deliverables'] },
] as const;

export function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `sa-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function createBlankProject(name = 'Untitled engineering project'): SysMLAdvancedProject {
  const now = new Date().toISOString();
  return SysMLAdvancedProjectSchema.parse({
    schemaVersion: SYSML_ADVANCED_SCHEMA_VERSION,
    id: newId(), name, description: '', createdAt: now, updatedAt: now,
    archived: false,
    semantic: { packages: [], elements: [], relationships: [] },
    views: DIAGRAMS.map(({ id }) => ({ kind: id, elementIds: [], positions: {}, isComplete: false })),
    analyses: [], executionJobs: [], revisions: [],
  });
}

export function makeElement(kind: SaElementKind, name: string, props: Record<string, unknown> = {}): SaElement {
  const now = new Date().toISOString();
  return SaElementSchema.parse({ id: newId(), kind, name, description: '', packageId: null, properties: props, createdAt: now, updatedAt: now });
}

export function makeRelationship(kind: SaRelationKind, sourceId: string, targetId: string, label = ''): SaRelationship {
  return SaRelationshipSchema.parse({ id: newId(), kind, sourceId, targetId, label, properties: {} });
}

export function createMagicGridScaffold(project: SysMLAdvancedProject): SysMLAdvancedProject {
  if (project.semantic.packages.length) return project;
  const domains = [
    { name: 'Problem Domain', domain: 'problem' as const, levels: ['Black Box', 'White Box', 'Exchange Items', 'Traceability'] },
    { name: 'Solution Domain', domain: 'solution' as const, levels: ['System · LSA', 'Subsystem · LSSA', 'Component', 'System Configuration'] },
    { name: 'Implementation Domain', domain: 'implementation' as const, levels: ['Implementation', 'Verification', 'Deliverables'] },
  ];
  const packages: SaPackage[] = [];
  for (const domain of domains) {
    const rootId = newId();
    packages.push({ id: rootId, name: domain.name, domain: domain.domain, level: '', parentId: null });
    for (const level of domain.levels) packages.push({ id: newId(), name: level, domain: domain.domain, level, parentId: rootId });
  }
  return { ...project, updatedAt: new Date().toISOString(), semantic: { ...project.semantic, packages } };
}

export function addElementToProject(project: SysMLAdvancedProject, element: SaElement, viewKind: SaDiagramKind): SysMLAdvancedProject {
  const view = project.views.find((candidate) => candidate.kind === viewKind);
  return {
    ...project,
    updatedAt: new Date().toISOString(),
    semantic: { ...project.semantic, elements: [...project.semantic.elements, element] },
    views: project.views.map((candidate) => candidate.kind === viewKind
      ? { ...candidate, elementIds: [...candidate.elementIds, element.id], positions: { ...candidate.positions, [element.id]: { x: 110 + (candidate.elementIds.length % 4) * 235, y: 90 + Math.floor(candidate.elementIds.length / 4) * 150 } } }
      : candidate),
  };
}

export function makeRevision(project: SysMLAdvancedProject, label = 'Manual checkpoint'): SysMLAdvancedProject {
  const snapshot = JSON.stringify({ semantic: project.semantic, views: project.views });
  const revision: SaRevision = {
    id: newId(), label, createdAt: new Date().toISOString(),
    elementCount: project.semantic.elements.length,
    relationshipCount: project.semantic.relationships.length,
    snapshot,
  };
  return { ...project, updatedAt: new Date().toISOString(), revisions: [...project.revisions, revision].slice(-40) };
}

export function makeAnalysisRecord(
  kind: SaAnalysisDefinition['kind'],
  name: string,
  inputs: Record<string, unknown>,
  outputs: Record<string, unknown>,
  formula: string,
  logs: string[],
): { analysis: SaAnalysisDefinition; job: SaExecutionJob } {
  const startedAt = new Date().toISOString();
  const analysis = SaAnalysisDefinitionSchema.parse({ id: newId(), kind, name, createdAt: startedAt, inputs, formula });
  const completedAt = new Date().toISOString();
  const job = SaExecutionJobSchema.parse({ id: newId(), analysisId: analysis.id, engine: 'sysml-advanced-analytic-v1', status: 'completed', startedAt, completedAt, inputs, outputs, logs });
  return { analysis, job };
}

export function validateProject(project: SysMLAdvancedProject): string[] {
  const errors: string[] = [];
  const ids = new Set(project.semantic.elements.map((element) => element.id));
  for (const relationship of project.semantic.relationships) {
    if (!ids.has(relationship.sourceId) || !ids.has(relationship.targetId)) errors.push(`Relation ${relationship.id} pointe vers un élément absent.`);
  }
  for (const element of project.semantic.elements) {
    if (element.kind === 'requirement') {
      const text = String(element.properties.text ?? '').trim();
      if (!text) errors.push(`${element.name}: texte d'exigence manquant.`);
      if (!/\bshall\b/i.test(text)) errors.push(`${element.name}: formulation « shall » absente (règle de qualité à confirmer selon la langue du projet).`);
    }
    if (element.kind === 'port' && !element.properties.direction) errors.push(`${element.name}: direction de port manquante.`);
  }
  return errors;
}

export function evaluateSafeExpression(expression: string, variables: Record<string, number>): number {
  const normalized = expression.trim();
  if (!normalized || normalized.length > 300) throw new Error('Expression vide ou trop longue (maximum 300 caractères).');
  if (!/^[\w\s.+\-*/^(),%]+$/.test(normalized)) throw new Error('Caractère non pris en charge dans cette expression arithmétique.');
  const names = new Set(normalized.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []);
  for (const name of names) if (!(name in variables)) throw new Error(`Paramètre inconnu : ${name}.`);
  const tokens = normalized.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [];
  if (tokens.some((token) => !/^[A-Za-z_]/.test(token))) throw new Error('Expression invalide.');
  // A hand-written arithmetic parser prevents property access, function calls and executable code.
  const source = normalized.replace(/\s+/g, '');
  let cursor = 0;
  const parsePrimary = (): number => {
    if (source[cursor] === '+' || source[cursor] === '-') {
      const sign = source[cursor++] === '-' ? -1 : 1;
      return sign * parsePrimary();
    }
    if (source[cursor] === '(') {
      cursor++;
      const value = parseAddSub();
      if (source[cursor++] !== ')') throw new Error('Parenthèses non équilibrées.');
      return value;
    }
    const identifier = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(cursor));
    if (identifier) {
      cursor += identifier[0].length;
      if (!(identifier[0] in variables)) throw new Error(`Paramètre inconnu : ${identifier[0]}.`);
      return variables[identifier[0]];
    }
    const number = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i.exec(source.slice(cursor));
    if (!number) throw new Error(`Valeur attendue à la position ${cursor + 1}.`);
    cursor += number[0].length;
    return Number(number[0]);
  };
  const parsePower = (): number => {
    let left = parsePrimary();
    if (source[cursor] === '^') { cursor++; left **= parsePower(); }
    return left;
  };
  const parseMulDiv = (): number => {
    let value = parsePower();
    while (source[cursor] === '*' || source[cursor] === '/' || source[cursor] === '%') {
      const op = source[cursor++]; const rhs = parsePower();
      if ((op === '/' || op === '%') && rhs === 0) throw new Error('Division par zéro.');
      value = op === '*' ? value * rhs : op === '/' ? value / rhs : value % rhs;
    }
    return value;
  };
  const parseAddSub = (): number => {
    let value = parseMulDiv();
    while (source[cursor] === '+' || source[cursor] === '-') {
      const op = source[cursor++]; const rhs = parseMulDiv();
      value = op === '+' ? value + rhs : value - rhs;
    }
    return value;
  };
  const result = parseAddSub();
  if (cursor !== source.length || !Number.isFinite(result)) throw new Error(`Expression invalide à la position ${cursor + 1}.`);
  return result;
}

// ---- Traceability matrix (SysML requirement satisfaction / verification) ----

export interface SaTraceabilityRow {
  requirementId: string;
  code: string;
  requirementName: string;
  satisfyBlocks: string[];
  verifyTests: string[];
  covered: boolean;
  derives: string[];
  allocates: string[];
  refines: string[];
  impactElementIds: string[];
}

export interface SaTraceabilityMatrix {
  rows: SaTraceabilityRow[];
  coveragePercent: number;
}

export function buildTraceabilityMatrix(project: SysMLAdvancedProject): SaTraceabilityMatrix {
  const elementsById = new Map<string, SaElement>(project.semantic.elements.map((e) => [e.id, e]));
  const requirements = project.semantic.elements.filter((e) => e.kind === 'requirement');
  const rows: SaTraceabilityRow[] = requirements.map((req) => {
    const satisfy = project.semantic.relationships.filter((r) => r.kind === 'satisfy' && r.sourceId === req.id);
    const verify = project.semantic.relationships.filter((r) => r.kind === 'verify' && r.sourceId === req.id);
    const derive = project.semantic.relationships.filter((r) => r.kind === 'deriveReqt' && r.sourceId === req.id);
    const allocate = project.semantic.relationships.filter((r) => r.kind === 'allocate' && r.sourceId === req.id);
    const refine = project.semantic.relationships.filter((r) => r.kind === 'refine' && r.sourceId === req.id);
    const nameOf = (id: string): string => elementsById.get(id)?.name ?? id;
    const satisfyBlocks = satisfy
      .map((r) => elementsById.get(r.targetId))
      .filter((e): e is SaElement => !!e && (e.kind === 'block' || e.kind === 'part'))
      .map((e) => e.name);
    const verifyTests = verify
      .map((r) => elementsById.get(r.targetId))
      .filter((e): e is SaElement => !!e && e.kind === 'testCase')
      .map((e) => e.name);
    const impactElementIds = Array.from(
      new Set([...satisfy, ...verify, ...derive, ...allocate, ...refine].map((r) => r.targetId)),
    );
    const code = typeof req.properties.code === 'string' && req.properties.code.length > 0 ? req.properties.code : req.id;
    return {
      requirementId: req.id,
      code,
      requirementName: req.name,
      satisfyBlocks,
      verifyTests,
      covered: satisfyBlocks.length > 0 && verifyTests.length > 0,
      derives: derive.map((r) => nameOf(r.targetId)),
      allocates: allocate.map((r) => nameOf(r.targetId)),
      refines: refine.map((r) => nameOf(r.targetId)),
      impactElementIds,
    };
  });
  const coveredCount = rows.filter((r) => r.covered).length;
  const coveragePercent = rows.length ? Math.round((coveredCount / rows.length) * 100) : 100;
  return { rows, coveragePercent };
}

export function traceabilityMatrixToCsv(traceability: SaTraceabilityMatrix): string {
  const header = ['Requirement ID', 'Code', 'Requirement', 'Satisfying Blocks', 'Verifying Tests', 'Covered', 'Derived', 'Allocated', 'Refined'];
  const cell = (v: string): string => `"${v.replace(/"/g, '""')}"`;
  const lines = [header.join(',')];
  for (const r of traceability.rows) {
    lines.push(
      [r.requirementId, r.code, r.requirementName, r.satisfyBlocks.join('; '), r.verifyTests.join('; '), r.covered ? 'yes' : 'no', r.derives.join('; '), r.allocates.join('; '), r.refines.join('; ')]
        .map(cell)
        .join(','),
    );
  }
  return lines.join('\n');
}
