/**
 * ============================================================================
 * SI-STUDIO V14 — DEDICATED MBSE STORE (`useSysMLStore`)
 * Zustand v5 + Zundo v2 temporal history (Ctrl+Z / Ctrl+Y) + Per-Project Vault
 *
 * ZERO FORCED DEMO: initializes completely blank for every new project.
 * Stores all extended normalized OMG SysML v1.6 / v2 elements synchronized
 * cleanly alongside `MechaProject` (`requirements`, `bddBlocks`, `bddRelations`, `ibd`).
 * Développement de RYAD YAZIDI
 * ============================================================================
 */

import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { temporal, type TemporalState } from 'zundo';
import type { MechaProject, MechanicalAnalysis, ReqStatus } from '../../types/mecha';
import {
  createEmptyExtendedSysml,
  loadExtendedSysml,
  saveExtendedSysml,
  type SysMLExtendedBundle,
} from '../../sysml/sysmlExtendedTypes';
import type { SysMLParametricConstraint } from '../../resources/sysml-templates';
import { evaluateParametricConstraints, type EvaluatedParametricResult } from './sysmlV2Engine';
import type { SysmlDiagramTab } from './sysmlPaletteCatalog';

/* ── Extended Normalized SysML v1.6 / v2 Data Types ────────────────────── */

export type ReqPriority = 'Haute' | 'Moyenne' | 'Basse';
export type ReqLinkKind = 'deriveReqt' | 'satisfy' | 'verify' | 'refine' | 'containment';

export interface SysMLTestCaseNode {
  id: string;
  name: string;
  method: 'Simulation' | 'Essai banc' | 'Calcul analytique' | 'Inspection';
  verdict: 'Pass' | 'Fail' | 'En attente';
  description: string;
  color?: string;
  pos: { x: number; y: number };
}

export interface SysMLReqLink {
  id: string;
  source: string;
  target: string;
  kind: ReqLinkKind;
  label?: string;
}

export type BddExtraKind = 'constraintBlock' | 'valueType' | 'interfaceBlock' | 'actor';

export interface SysMLBddExtraNode {
  id: string;
  kind: BddExtraKind;
  name: string;
  description?: string;
  color?: string;
  // constraintBlock fields (real mathjs evaluation!)
  expression?: string;
  outputSymbol?: string;
  unit?: string;
  targetValue?: number;
  comparator?: '<=' | '>=' | '=' | '<' | '>';
  linkedReqId?: string;
  // valueType fields
  baseType?: 'Real' | 'Integer' | 'Boolean' | 'String';
  quantityKind?: string;
  // interfaceBlock fields
  signals?: string[];
  pos: { x: number; y: number };
}

export interface BddCardinalityMeta {
  sourceMult?: string;
  targetMult?: string;
}

export type MatrixRelationKind = 'satisfy' | 'verify' | 'allocate';

export interface SysMLSelection {
  diagram: SysmlDiagramTab;
  kind: 'node' | 'edge' | 'none';
  id: string | null;
  nodeSubKind?: 'standard' | 'testCase' | 'bddExtra' | 'fragment' | 'lifeline' | 'message';
}

export interface StmSimHistoryEntry {
  id: string;
  ts: string;
  fromLabel: string;
  toLabel: string;
  eventLabel: string;
}

export interface SysMLProjectWorkspaceData {
  frameTitle: string;
  // REQ extensions
  testCases: SysMLTestCaseNode[];
  reqLinks: SysMLReqLink[];
  reqPriorities: Record<string, ReqPriority>;
  reqColors: Record<string, string>;
  // BDD extensions
  bddExtraNodes: SysMLBddExtraNode[];
  blockColors: Record<string, string>;
  bddCardinalities: Record<string, BddCardinalityMeta>;
  // IBD extensions
  referencePartIds: string[];
  partColors: Record<string, string>;
  connectorRates: Record<string, string>;
  // Behavioral 4 diagrams (STM, SEQ, UC, ACT)
  extended: SysMLExtendedBundle;
  // Cross-matrix allocations (key = `${reqId}::${colId}`, supports BDD blocks + ISO solids/joints!)
  matrixLinks: Record<string, MatrixRelationKind>;
  // Parametric (PAR) mathjs constraints & live slider overrides
  parametricConstraints: SysMLParametricConstraint[];
  paramOverrides: Record<string, number>;
}

export interface SysMLClipboardPayload {
  diagram: SysmlDiagramTab;
  payload: unknown;
}

export type ActiveEdgeToolsMap = Record<SysmlDiagramTab, string>;

export const DEFAULT_EDGE_TOOLS: ActiveEdgeToolsMap = {
  req: 'deriveReqt',
  bdd: 'composition',
  ibd: 'energy',
  par: 'binding',
  stm: 'transition',
  seq: 'sync',
  uc: 'assoc',
  act: 'control',
};

export function createBlankSysMLWorkspaceData(
  systemName = 'Nouveau Système'
): SysMLProjectWorkspaceData {
  return {
    frameTitle: systemName,
    testCases: [],
    reqLinks: [],
    reqPriorities: {},
    reqColors: {},
    bddExtraNodes: [],
    blockColors: {},
    bddCardinalities: {},
    referencePartIds: [],
    partColors: {},
    connectorRates: {},
    extended: createEmptyExtendedSysml(systemName),
    matrixLinks: {},
    parametricConstraints: [],
    paramOverrides: {},
  };
}

const META_STORAGE_PREFIX = 'si_studio_sysml_v14_meta_v1:';

function readPersistedMeta(projectId: string): Partial<SysMLProjectWorkspaceData> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${META_STORAGE_PREFIX}${projectId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SysMLProjectWorkspaceData>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writePersistedMeta(projectId: string, data: SysMLProjectWorkspaceData): void {
  if (typeof window === 'undefined') return;
  try {
    const { extended, ...meta } = data;
    window.localStorage.setItem(`${META_STORAGE_PREFIX}${projectId}`, JSON.stringify(meta));
    saveExtendedSysml(projectId, extended);
  } catch {
    // ignore storage quota
  }
}

export function clearPersistedSysML(projectId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${META_STORAGE_PREFIX}${projectId}`);
    window.localStorage.removeItem(`si_studio_sysml_ext_v1:${projectId}`);
  } catch {
    // ignore
  }
}

/* ── Tracked Undo/Redo Slice & Store Interface ─────────────────────────── */

export interface SysMLTrackedSlice {
  workspace: SysMLProjectWorkspaceData;
}

export interface SysMLStoreState extends SysMLTrackedSlice {
  activeProjectId: string;
  activeEdgeTools: ActiveEdgeToolsMap;
  selection: SysMLSelection;
  clipboard: SysMLClipboardPayload | null;
  // Interactive STM State Machine simulator
  stmSimActive: boolean;
  stmCurrentStateId: string | null;
  stmHistory: StmSimHistoryEntry[];
  // Actions
  hydrateForProject: (project: MechaProject) => void;
  updateWorkspace: (updater: (prev: SysMLProjectWorkspaceData) => SysMLProjectWorkspaceData) => void;
  replaceExtended: (extended: SysMLExtendedBundle) => void;
  resetBlankWorkspace: (projectId: string, systemName?: string) => void;
  setActiveEdgeTool: (diagram: SysmlDiagramTab, edgeType: string) => void;
  setSelection: (sel: SysMLSelection) => void;
  clearSelection: () => void;
  setClipboard: (clip: SysMLClipboardPayload | null) => void;
  setParamOverride: (key: string, value: number) => void;
  clearParamOverrides: () => void;
  toggleMatrixCell: (reqId: string, colId: string, next?: MatrixRelationKind | null) => MatrixRelationKind | null;
  // STM simulation
  startStmSimulation: () => string | null;
  fireStmTransition: (transitionId: string) => void;
  stopStmSimulation: () => void;
}

export type SysMLBoundStore = UseBoundStore<StoreApi<SysMLStoreState>> & {
  temporal: StoreApi<TemporalState<SysMLTrackedSlice>>;
};

export const useSysMLStore: SysMLBoundStore = create<SysMLStoreState>()(
  temporal<SysMLStoreState, [], [], SysMLTrackedSlice>(
    (set, get) => ({
      activeProjectId: '',
      workspace: createBlankSysMLWorkspaceData('Nouveau Système'),
      activeEdgeTools: { ...DEFAULT_EDGE_TOOLS },
      selection: { diagram: 'bdd', kind: 'none', id: null },
      clipboard: null,
      stmSimActive: false,
      stmCurrentStateId: null,
      stmHistory: [],

      hydrateForProject: (project) => {
        const ext = loadExtendedSysml(project);
        const saved = readPersistedMeta(project.id);
        const blank = createBlankSysMLWorkspaceData(project.name || 'Nouveau Système');
        const hydrated: SysMLProjectWorkspaceData = {
          ...blank,
          ...(saved ?? {}),
          frameTitle: saved?.frameTitle || project.name || 'Nouveau Système',
          extended: ext,
          testCases: Array.isArray(saved?.testCases) ? saved.testCases : [],
          reqLinks: Array.isArray(saved?.reqLinks) ? saved.reqLinks : [],
          bddExtraNodes: Array.isArray(saved?.bddExtraNodes) ? saved.bddExtraNodes : [],
          referencePartIds: Array.isArray(saved?.referencePartIds) ? saved.referencePartIds : [],
          parametricConstraints: Array.isArray(saved?.parametricConstraints)
            ? saved.parametricConstraints
            : [],
          matrixLinks: saved?.matrixLinks && typeof saved.matrixLinks === 'object' ? saved.matrixLinks : {},
          paramOverrides:
            saved?.paramOverrides && typeof saved.paramOverrides === 'object' ? saved.paramOverrides : {},
        };
        set({
          activeProjectId: project.id,
          workspace: hydrated,
          selection: { diagram: 'bdd', kind: 'none', id: null },
          stmSimActive: false,
          stmCurrentStateId: null,
          stmHistory: [],
        });
      },

      updateWorkspace: (updater) => {
        const { activeProjectId, workspace } = get();
        const next = updater(workspace);
        set({ workspace: next });
        if (activeProjectId) writePersistedMeta(activeProjectId, next);
      },

      replaceExtended: (extended) => {
        const { activeProjectId, workspace } = get();
        const next: SysMLProjectWorkspaceData = { ...workspace, extended };
        set({ workspace: next });
        if (activeProjectId) writePersistedMeta(activeProjectId, next);
      },

      resetBlankWorkspace: (projectId, systemName = 'Nouveau Système') => {
        const empty = createBlankSysMLWorkspaceData(systemName);
        if (projectId) writePersistedMeta(projectId, empty);
        set({
          activeProjectId: projectId,
          workspace: empty,
          selection: { diagram: 'bdd', kind: 'none', id: null },
          stmSimActive: false,
          stmCurrentStateId: null,
          stmHistory: [],
        });
      },

      setActiveEdgeTool: (diagram, edgeType) =>
        set((s) => ({
          activeEdgeTools: { ...s.activeEdgeTools, [diagram]: edgeType },
        })),

      setSelection: (selection) => set({ selection }),

      clearSelection: () =>
        set((s) => ({ selection: { diagram: s.selection.diagram, kind: 'none', id: null } })),

      setClipboard: (clipboard) => set({ clipboard }),

      setParamOverride: (key, value) => {
        if (!Number.isFinite(value)) return;
        get().updateWorkspace((w) => ({
          ...w,
          paramOverrides: { ...w.paramOverrides, [key]: value },
        }));
      },

      clearParamOverrides: () => {
        get().updateWorkspace((w) => ({ ...w, paramOverrides: {} }));
      },

      toggleMatrixCell: (reqId, colId, explicit) => {
        const key = `${reqId}::${colId}`;
        const cur = get().workspace.matrixLinks[key] ?? null;
        let nextVal: MatrixRelationKind | null;
        if (explicit !== undefined) {
          nextVal = explicit;
        } else {
          nextVal =
            cur === null
              ? 'satisfy'
              : cur === 'satisfy'
                ? 'verify'
                : cur === 'verify'
                  ? 'allocate'
                  : null;
        }
        get().updateWorkspace((w) => {
          const copy = { ...w.matrixLinks };
          if (nextVal === null) delete copy[key];
          else copy[key] = nextVal;
          return { ...w, matrixLinks: copy };
        });
        return nextVal;
      },

      startStmSimulation: () => {
        const stm = get().workspace.extended.stm;
        if (stm.nodes.length === 0) return null;
        const initNode = stm.nodes.find((n) => n.kind === 'initial');
        let startId: string | null = null;
        if (initNode) {
          const firstTr = stm.transitions.find((t) => t.source === initNode.id);
          startId = firstTr ? firstTr.target : initNode.id;
        } else {
          startId = stm.nodes.find((n) => n.kind === 'state' || n.kind === 'composite')?.id ?? stm.nodes[0].id;
        }
        const targetLabel = stm.nodes.find((n) => n.id === startId)?.label ?? startId ?? 'État';
        set({
          stmSimActive: true,
          stmCurrentStateId: startId,
          stmHistory: [
            {
              id: `h-${Date.now()}`,
              ts: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
              fromLabel: initNode ? '● Initial' : 'Start',
              toLabel: targetLabel,
              eventLabel: 'init',
            },
          ],
        });
        return startId;
      },

      fireStmTransition: (transitionId) => {
        const { workspace, stmSimActive, stmCurrentStateId, stmHistory } = get();
        if (!stmSimActive) return;
        const tr = workspace.extended.stm.transitions.find((t) => t.id === transitionId);
        if (!tr) return;
        const fromNode = workspace.extended.stm.nodes.find((n) => n.id === (stmCurrentStateId ?? tr.source));
        const toNode = workspace.extended.stm.nodes.find((n) => n.id === tr.target);
        if (!toNode) return;
        const evtText = [
          tr.event || 'trigger',
          tr.guard ? `[${tr.guard}]` : '',
          tr.action ? `/ ${tr.action}` : '',
        ]
          .filter(Boolean)
          .join(' ');
        set({
          stmCurrentStateId: toNode.id,
          stmHistory: [
            {
              id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              ts: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
              fromLabel: fromNode?.label ?? tr.source,
              toLabel: toNode.label,
              eventLabel: evtText,
            },
            ...stmHistory.slice(0, 24),
          ],
        });
      },

      stopStmSimulation: () =>
        set({
          stmSimActive: false,
          stmCurrentStateId: null,
        }),
    }),
    {
      limit: 60,
      partialize: (state): SysMLTrackedSlice => ({
        workspace: state.workspace,
      }),
    }
  )
);

/* ── Live Parametric Verification Engine (BDD ConstraintBlocks + PAR) ───── */

export function evaluateAllSysMLConstraints(
  project: MechaProject,
  analysis: MechanicalAnalysis,
  workspace: SysMLProjectWorkspaceData
): EvaluatedParametricResult[] {
  // Merge BDD «constraintBlock» extra nodes + PAR constraints for unified live evaluation
  const bddConstraints: SysMLParametricConstraint[] = workspace.bddExtraNodes
    .filter((n) => n.kind === 'constraintBlock' && (n.expression ?? '').trim().length > 0)
    .map((n) => {
      const expr = n.expression!.trim();
      const tokens = Array.from(new Set(expr.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [])).filter(
        (tok) => !['sin', 'cos', 'tan', 'sqrt', 'abs', 'min', 'max', 'pi', 'e', 'log', 'exp', 'pow'].includes(tok)
      );
      return {
        id: n.id,
        name: n.name,
        outputSymbol: n.outputSymbol || 'y',
        expression: expr,
        unit: n.unit || '',
        comparator: n.comparator,
        targetValue: n.targetValue,
        linkedReqId: n.linkedReqId,
        parameters: tokens.map((sym) => ({
          symbol: sym,
          label: sym,
          defaultValue: workspace.paramOverrides[sym] ?? 1,
          unit: '',
        })),
      };
    });

  return evaluateParametricConstraints(
    [...workspace.parametricConstraints, ...bddConstraints],
    project,
    analysis,
    workspace.paramOverrides
  );
}

/**
 * Automatically computes real-time requirement status (`Vérifié`, `Non conforme`, `Partiel`, `À vérifier`)
 * from `satisfiedBy`, linked `«verify»` testCases, BDD numeric values, ISO analysis & `mathjs` constraints.
 */
export function computeLiveRequirementStatus(
  req: MechaProject['requirements'][number],
  project: MechaProject,
  analysis: MechanicalAnalysis,
  workspace: SysMLProjectWorkspaceData,
  evalResults: EvaluatedParametricResult[]
): { status: ReqStatus; reason: string; measuredValue?: number } {
  // 1. Check any mathjs constraint linked directly to this REQ
  const linkedConstraintNode = workspace.bddExtraNodes.find(
    (n) => n.kind === 'constraintBlock' && n.linkedReqId === req.id
  );
  const linkedEval = linkedConstraintNode
    ? evalResults.find((e) => e.id === linkedConstraintNode.id)
    : evalResults.find((e) =>
        workspace.parametricConstraints.some((pc) => pc.id === e.id && pc.linkedReqId === req.id)
      );
  if (linkedEval && linkedEval.computedValue !== null) {
    if (linkedEval.status === 'pass') {
      return {
        status: 'Vérifié',
        reason: `${linkedEval.outputSymbol} = ${linkedEval.formattedValue} ${linkedEval.unit} conforme`,
        measuredValue: linkedEval.computedValue,
      };
    }
    if (linkedEval.status === 'fail') {
      return {
        status: 'Non conforme',
        reason: `${linkedEval.outputSymbol} = ${linkedEval.formattedValue} hors seuil (${linkedEval.comparator ?? ''} ${linkedEval.targetValue})`,
        measuredValue: linkedEval.computedValue,
      };
    }
  }

  // 2. Check numeric targetValue against matching BDD values / slider overrides / ISO metrics
  if (typeof req.targetValue === 'number' && Number.isFinite(req.targetValue)) {
    const keyCandidates = [req.linkedValueKey, req.criterion]
      .filter(Boolean)
      .map((s) => String(s).trim().split(/[\s<>=!]+/)[0]);

    const isoLookup: Record<string, number> = {
      m: analysis.m,
      m_u: analysis.mu,
      mu: analysis.mu,
      mi: analysis.mi,
      h: analysis.h,
      h_plan: analysis.hPlanar,
      gamma: analysis.gamma,
      Ic: analysis.Ic,
      N: analysis.N,
      L: analysis.L,
      nb_solides: analysis.N,
      nb_liaisons: analysis.L,
    };

    let measured: number | undefined;
    for (const k of keyCandidates) {
      if (!k) continue;
      if (Number.isFinite(workspace.paramOverrides[k])) {
        measured = workspace.paramOverrides[k];
        break;
      }
      for (const blk of project.bddBlocks) {
        const hit = blk.values.find((v) => v.name.toLowerCase() === k.toLowerCase());
        if (hit !== undefined) {
          const n = Number(String(hit.value).replace(',', '.'));
          if (Number.isFinite(n)) {
            measured = n;
            break;
          }
        }
      }
      if (measured !== undefined) break;
      if (k in isoLookup) {
        measured = isoLookup[k];
        break;
      }
    }

    if (measured !== undefined) {
      const cmp = req.comparator ?? '>=';
      const ok =
        cmp === '>='
          ? measured >= req.targetValue
          : cmp === '<='
            ? measured <= req.targetValue
            : cmp === '=='
              ? Math.abs(measured - req.targetValue) <= 1e-6
              : true;
      return {
        status: ok ? 'Vérifié' : 'Non conforme',
        reason: `Mesuré ${Number(measured.toFixed(3))} ${cmp} ${req.targetValue} ${req.unit ?? ''}`.trim(),
        measuredValue: measured,
      };
    }
  }

  // 3. Check linked «testCase» verdict via «verify»
  const verifyLinks = workspace.reqLinks.filter(
    (l) => l.kind === 'verify' && (l.target === req.id || l.source === req.id)
  );
  for (const vl of verifyLinks) {
    const tcId = vl.source === req.id ? vl.target : vl.source;
    const tc = workspace.testCases.find((t) => t.id === tcId);
    if (tc?.verdict === 'Fail') {
      return { status: 'Non conforme', reason: `Test ${tc.name} en échec` };
    }
    if (tc?.verdict === 'Pass' && req.satisfiedBy.length > 0) {
      return { status: 'Vérifié', reason: `Couvert & testé (${tc.name})` };
    }
  }

  // 4. Coverage check via satisfiedBy OR matrix links
  const hasMatrixSat = Object.entries(workspace.matrixLinks).some(
    ([k, rel]) => k.startsWith(`${req.id}::`) && (rel === 'satisfy' || rel === 'verify')
  );
  if (req.satisfiedBy.length > 0 || hasMatrixSat) {
    return { status: 'Partiel', reason: `${Math.max(1, req.satisfiedBy.length)} lien(s) «satisfy»` };
  }
  return { status: 'À vérifier', reason: 'Non couvert' };
}

/* ── Complete OMG XMI 2.5.1 + SysML 1.6 XML Serializer (ALL 7 Diagrams!) ── */

function escXml(v: string): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function xmlSafeId(v: string): string {
  const clean = String(v || 'id').replace(/[^A-Za-z0-9_.-]/g, '_');
  return /^[A-Za-z_]/.test(clean) ? clean : `id_${clean}`;
}

export function serializeFullSysMLToXmi25(
  project: MechaProject,
  workspace: SysMLProjectWorkspaceData
): string {
  const modelId = xmlSafeId(project.id || 'si_studio_mbse');
  const ts = new Date().toISOString();
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<xmi:XMI xmi:version="2.5.1"',
    '  xmlns:xmi="http://www.omg.org/spec/XMI/20131001"',
    '  xmlns:uml="http://www.omg.org/spec/UML/20131001"',
    '  xmlns:sysml="http://www.omg.org/spec/SysML/20181001/SysML">',
    `  <xmi:Documentation exporter="SI-STUDIO V14 MBSE Studio (RYAD YAZIDI)" exporterVersion="14.0" timestamp="${escXml(ts)}"/>`,
    `  <uml:Model xmi:id="${modelId}" name="${escXml(workspace.frameTitle || project.name)}">`,
  ];

  // Package 1: Requirements (REQ + TestCases)
  lines.push(`    <packagedElement xmi:type="uml:Package" xmi:id="${modelId}_pkg_req" name="Requirements">`);
  for (const r of project.requirements) {
    const rid = xmlSafeId(`req_${r.id}`);
    lines.push(`      <packagedElement xmi:type="uml:Class" xmi:id="${rid}" name="${escXml(r.title)}"/>`);
  }
  for (const tc of workspace.testCases) {
    const tid = xmlSafeId(`tc_${tc.id}`);
    lines.push(`      <packagedElement xmi:type="uml:Activity" xmi:id="${tid}" name="${escXml(tc.name)}"/>`);
  }
  for (const rl of workspace.reqLinks) {
    const lid = xmlSafeId(`rlnk_${rl.id}`);
    lines.push(
      `      <packagedElement xmi:type="uml:Abstraction" xmi:id="${lid}" name="${escXml(rl.kind)}" client="${xmlSafeId(rl.source)}" supplier="${xmlSafeId(rl.target)}"/>`
    );
  }
  lines.push('    </packagedElement>');

  // Package 2: Structure (BDD + IBD + ConstraintBlocks + ValueTypes + InterfaceBlocks + Actors)
  lines.push(`    <packagedElement xmi:type="uml:Package" xmi:id="${modelId}_pkg_bdd" name="Structure">`);
  for (const b of project.bddBlocks) {
    const bid = xmlSafeId(`blk_${b.id}`);
    lines.push(`      <packagedElement xmi:type="uml:Class" xmi:id="${bid}" name="${escXml(b.name)}">`);
    for (const v of b.values) {
      lines.push(
        `        <ownedAttribute xmi:type="uml:Property" xmi:id="${xmlSafeId(`${bid}_val_${v.name}`)}" name="${escXml(v.name)}"><defaultValue xmi:type="uml:LiteralString" value="${escXml(String(v.value))}"/></ownedAttribute>`
      );
    }
    for (const op of b.operations) {
      lines.push(
        `        <ownedOperation xmi:type="uml:Operation" xmi:id="${xmlSafeId(`${bid}_op_${op}`)}" name="${escXml(op)}"/>`
      );
    }
    lines.push('      </packagedElement>');
  }
  for (const ex of workspace.bddExtraNodes) {
    const eid = xmlSafeId(`ex_${ex.id}`);
    const umlType =
      ex.kind === 'actor'
        ? 'uml:Actor'
        : ex.kind === 'valueType'
          ? 'uml:DataType'
          : 'uml:Class';
    lines.push(`      <packagedElement xmi:type="${umlType}" xmi:id="${eid}" name="${escXml(ex.name)}"/>`);
  }
  for (const pt of project.ibd.parts) {
    const pid = xmlSafeId(`part_${pt.id}`);
    lines.push(`      <packagedElement xmi:type="uml:Property" xmi:id="${pid}" name="${escXml(pt.name)} : ${escXml(pt.typeName)}">`);
    for (const port of pt.ports) {
      lines.push(
        `        <ownedPort xmi:type="uml:Port" xmi:id="${xmlSafeId(`port_${port.id}`)}" name="${escXml(port.name)}" aggregation="${port.kind === 'ProxyPort' ? 'shared' : 'composite'}"/>`
      );
    }
    lines.push('      </packagedElement>');
  }
  for (const c of project.ibd.connectors) {
    lines.push(
      `      <packagedElement xmi:type="uml:InformationFlow" xmi:id="${xmlSafeId(`flow_${c.id}`)}" name="${escXml(c.label || c.nature)}" informationSource="${xmlSafeId(`part_${c.fromPartId}`)}" informationTarget="${xmlSafeId(`part_${c.toPartId}`)}"/>`
    );
  }
  lines.push('    </packagedElement>');

  // Package 3: State Machine (STM)
  const { stm, seq, uc, act } = workspace.extended;
  if (stm.nodes.length > 0) {
    lines.push(`    <packagedElement xmi:type="uml:StateMachine" xmi:id="${modelId}_stm" name="${escXml(stm.title)}">`);
    lines.push(`      <region xmi:type="uml:Region" xmi:id="${modelId}_stm_reg" name="Main">`);
    for (const n of stm.nodes) {
      const t =
        n.kind === 'initial' || n.kind === 'choice' || n.kind === 'fork'
          ? 'uml:Pseudostate'
          : n.kind === 'final'
            ? 'uml:FinalState'
            : 'uml:State';
      const kindAttr =
        n.kind === 'initial' || n.kind === 'choice' || n.kind === 'fork' ? ` kind="${n.kind}"` : '';
      lines.push(`        <subvertex xmi:type="${t}" xmi:id="${xmlSafeId(n.id)}" name="${escXml(n.label)}"${kindAttr}/>`);
    }
    for (const tr of stm.transitions) {
      const lbl = [tr.event, tr.guard ? `[${tr.guard}]` : '', tr.action ? `/ ${tr.action}` : ''].filter(Boolean).join(' ');
      lines.push(
        `        <transition xmi:type="uml:Transition" xmi:id="${xmlSafeId(tr.id)}" name="${escXml(lbl)}" source="${xmlSafeId(tr.source)}" target="${xmlSafeId(tr.target)}"/>`
      );
    }
    lines.push('      </region>');
    lines.push('    </packagedElement>');
  }

  // Package 4: Sequence (SEQ)
  if (seq.lifelines.length > 0) {
    lines.push(`    <packagedElement xmi:type="uml:Interaction" xmi:id="${modelId}_seq" name="${escXml(seq.title)}">`);
    for (const ll of seq.lifelines) {
      lines.push(`      <lifeline xmi:type="uml:Lifeline" xmi:id="${xmlSafeId(ll.id)}" name="${escXml(ll.name)}"/>`);
    }
    seq.messages.forEach((m, idx) => {
      lines.push(
        `      <message xmi:type="uml:Message" xmi:id="${xmlSafeId(m.id)}" name="${idx + 1}: ${escXml(m.label)}" messageSort="${m.kind === 'reply' ? 'reply' : m.kind === 'async' ? 'asynchSignal' : 'synchCall'}"/>`
      );
    });
    lines.push('    </packagedElement>');
  }

  // Package 5: Use Cases (UC)
  if (uc.nodes.length > 0) {
    lines.push(`    <packagedElement xmi:type="uml:Package" xmi:id="${modelId}_uc" name="${escXml(uc.systemName)}">`);
    for (const n of uc.nodes) {
      if (n.kind === 'boundary') continue;
      const t = n.kind === 'usecase' ? 'uml:UseCase' : 'uml:Actor';
      lines.push(`      <packagedElement xmi:type="${t}" xmi:id="${xmlSafeId(n.id)}" name="${escXml(n.label)}"/>`);
    }
    lines.push('    </packagedElement>');
  }

  // Package 6: Activity (ACT)
  if (act.nodes.length > 0) {
    lines.push(`    <packagedElement xmi:type="uml:Activity" xmi:id="${modelId}_act" name="${escXml(act.title)}">`);
    for (const n of act.nodes) {
      if (n.kind === 'swimlane') {
        lines.push(`      <group xmi:type="uml:ActivityPartition" xmi:id="${xmlSafeId(n.id)}" name="${escXml(n.label)}"/>`);
      } else {
        const t =
          n.kind === 'initial'
            ? 'uml:InitialNode'
            : n.kind === 'final'
              ? 'uml:ActivityFinalNode'
              : n.kind === 'decision'
                ? 'uml:DecisionNode'
                : n.kind === 'fork'
                  ? 'uml:ForkNode'
                  : 'uml:OpaqueAction';
        lines.push(`      <node xmi:type="${t}" xmi:id="${xmlSafeId(n.id)}" name="${escXml(n.label)}"/>`);
      }
    }
    for (const f of act.flows) {
      const t = f.isObjectFlow ? 'uml:ObjectFlow' : 'uml:ControlFlow';
      lines.push(
        `      <edge xmi:type="${t}" xmi:id="${xmlSafeId(f.id)}" name="${escXml(f.guard || '')}" source="${xmlSafeId(f.source)}" target="${xmlSafeId(f.target)}"/>`
      );
    }
    lines.push('    </packagedElement>');
  }

  lines.push('  </uml:Model>');

  // Applied OMG SysML Stereotypes
  for (const r of project.requirements) {
    lines.push(
      `  <sysml:Requirement xmi:id="${xmlSafeId(`st_req_${r.id}`)}" id="${escXml(r.id)}" text="${escXml(r.text)}" base_Class="${xmlSafeId(`req_${r.id}`)}"/>`
    );
  }
  for (const b of project.bddBlocks) {
    lines.push(
      `  <sysml:Block xmi:id="${xmlSafeId(`st_blk_${b.id}`)}" base_Class="${xmlSafeId(`blk_${b.id}`)}"/>`
    );
  }
  for (const ex of workspace.bddExtraNodes) {
    if (ex.kind === 'constraintBlock') {
      lines.push(
        `  <sysml:ConstraintBlock xmi:id="${xmlSafeId(`st_cb_${ex.id}`)}" base_Class="${xmlSafeId(`ex_${ex.id}`)}"/>`
      );
    } else if (ex.kind === 'valueType') {
      lines.push(
        `  <sysml:ValueType xmi:id="${xmlSafeId(`st_vt_${ex.id}`)}" base_DataType="${xmlSafeId(`ex_${ex.id}`)}"/>`
      );
    } else if (ex.kind === 'interfaceBlock') {
      lines.push(
        `  <sysml:InterfaceBlock xmi:id="${xmlSafeId(`st_ib_${ex.id}`)}" base_Class="${xmlSafeId(`ex_${ex.id}`)}"/>`
      );
    }
  }

  lines.push('</xmi:XMI>');
  return lines.join('\n');
}

/* ── Official OMG SysML Pentagon-Framed SVG & 4K PNG (3840×2160) Exports ── */

export function exportFramedDiagramSvg(
  diagram: SysmlDiagramTab,
  project: MechaProject,
  workspace: SysMLProjectWorkspaceData
): string {
  const title = workspace.frameTitle || project.name || 'Nouveau Système';
  const kwMap: Record<SysmlDiagramTab, [string, string]> = {
    req: ['req', 'package'],
    bdd: ['bdd', 'block'],
    ibd: ['ibd', 'block'],
    par: ['par', 'block'],
    stm: ['stm', 'stateMachine'],
    seq: ['sd', 'interaction'],
    uc: ['uc', 'model'],
    act: ['act', 'activity'],
  };
  const [kw, kind] = kwMap[diagram];
  const headerText = `${kw} [${kind}] ${title}`;
  const tagW = Math.max(220, headerText.length * 7.6 + 34);
  const w = 1280;
  const h = 760;
  const body: string[] = [];

  if (diagram === 'req') {
    project.requirements.forEach((r, i) => {
      const x = r.pos?.x ?? 60 + (i % 4) * 280;
      const y = (r.pos?.y ?? 90 + Math.floor(i / 4) * 150) + 40;
      body.push(`<rect x="${x}" y="${y}" width="248" height="106" rx="8" fill="#0b1324" stroke="#38BDF8" stroke-width="1.6"/>`);
      body.push(`<text x="${x + 12}" y="${y + 20}" fill="#7dd3fc" font-size="10" font-family="monospace">«requirement» ${escXml(r.id)}</text>`);
      body.push(`<text x="${x + 12}" y="${y + 39}" fill="#f8fafc" font-size="12" font-weight="bold" font-family="sans-serif">${escXml(r.title.slice(0, 30))}</text>`);
      body.push(`<text x="${x + 12}" y="${y + 60}" fill="#94a3b8" font-size="10" font-family="sans-serif">${escXml((r.text || '').slice(0, 38))}</text>`);
      body.push(`<text x="${x + 12}" y="${y + 88}" fill="#00F5D4" font-size="10" font-family="monospace">${escXml(r.criterion || '')} [${escXml(r.status)}]</text>`);
    });
    workspace.testCases.forEach((tc) => {
      const x = tc.pos.x;
      const y = tc.pos.y + 40;
      body.push(`<rect x="${x}" y="${y}" width="210" height="78" rx="8" fill="#130f26" stroke="#A78BFA" stroke-width="1.5"/>`);
      body.push(`<text x="${x + 10}" y="${y + 20}" fill="#c4b5fd" font-size="10" font-family="monospace">«testCase»</text>`);
      body.push(`<text x="${x + 10}" y="${y + 40}" fill="#f8fafc" font-size="12" font-weight="bold" font-family="sans-serif">${escXml(tc.name)}</text>`);
      body.push(`<text x="${x + 10}" y="${y + 60}" fill="#a7f3d0" font-size="10" font-family="monospace">${escXml(tc.verdict)}</text>`);
    });
  } else if (diagram === 'bdd') {
    const posMap = new Map<string, { x: number; y: number }>();
    project.bddBlocks.forEach((b, i) => {
      const x = b.pos?.x ?? 60 + (i % 4) * 280;
      const y = (b.pos?.y ?? 90 + Math.floor(i / 4) * 180) + 40;
      posMap.set(b.id, { x: x + 120, y: y + 54 });
    });
    project.bddRelations.forEach((rel) => {
      const a = posMap.get(rel.from);
      const b = posMap.get(rel.to);
      if (a && b) {
        body.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#00F5D4" stroke-width="1.6"/>`);
      }
    });
    project.bddBlocks.forEach((b, i) => {
      const x = b.pos?.x ?? 60 + (i % 4) * 280;
      const y = (b.pos?.y ?? 90 + Math.floor(i / 4) * 180) + 40;
      const bh = 88 + b.values.length * 15 + b.operations.length * 14;
      body.push(`<rect x="${x}" y="${y}" width="240" height="${bh}" rx="8" fill="#091322" stroke="#00F5D4" stroke-width="1.6"/>`);
      body.push(`<text x="${x + 120}" y="${y + 18}" text-anchor="middle" fill="#67e8f9" font-size="10" font-family="monospace">«${escXml(b.stereotype)}»</text>`);
      body.push(`<text x="${x + 120}" y="${y + 36}" text-anchor="middle" fill="#ffffff" font-size="12.5" font-weight="bold" font-family="sans-serif">${escXml(b.name.slice(0, 28))}</text>`);
      body.push(`<line x1="${x}" y1="${y + 46}" x2="${x + 240}" y2="${y + 46}" stroke="#1e293b"/>`);
      b.values.forEach((v, vi) => {
        body.push(`<text x="${x + 10}" y="${y + 62 + vi * 15}" fill="#cbd5e1" font-size="10" font-family="monospace">${escXml(v.name)} = ${escXml(String(v.value))} ${escXml(v.unit)}</text>`);
      });
    });
  } else if (diagram === 'ibd') {
    const pMap = new Map<string, { x: number; y: number }>();
    project.ibd.parts.forEach((pt) => pMap.set(pt.id, { x: pt.x + (pt.width || 190) / 2, y: pt.y + 80 }));
    project.ibd.connectors.forEach((c) => {
      const a = pMap.get(c.fromPartId);
      const b = pMap.get(c.toPartId);
      const stroke = c.nature === 'matter' ? '#10B981' : c.nature === 'energy' ? '#F59E0B' : '#00F0FF';
      if (a && b) {
        body.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${stroke}" stroke-width="2" ${c.nature === 'information' ? 'stroke-dasharray="6 4"' : ''}/>`);
      }
    });
    project.ibd.parts.forEach((pt) => {
      const isRef = workspace.referencePartIds.includes(pt.id);
      body.push(`<rect x="${pt.x}" y="${pt.y + 40}" width="${pt.width || 196}" height="${pt.height || 86}" rx="6" fill="#0b1324" stroke="#F59E0B" stroke-width="1.6" ${isRef ? 'stroke-dasharray="6 4"' : ''}/>`);
      body.push(`<text x="${pt.x + 12}" y="${pt.y + 68}" fill="#fff" font-size="11.5" font-weight="bold" font-family="monospace">${escXml(pt.name)} : ${escXml(pt.typeName)}</text>`);
    });
  } else if (diagram === 'stm') {
    const nMap = new Map(workspace.extended.stm.nodes.map((n) => [n.id, n]));
    workspace.extended.stm.transitions.forEach((tr) => {
      const a = nMap.get(tr.source);
      const b = nMap.get(tr.target);
      if (a && b) {
        body.push(`<line x1="${a.x + 70}" y1="${a.y + 72}" x2="${b.x + 70}" y2="${b.y + 72}" stroke="#34D399" stroke-width="1.7"/>`);
      }
    });
    workspace.extended.stm.nodes.forEach((n) => {
      if (n.kind === 'initial') {
        body.push(`<circle cx="${n.x + 18}" cy="${n.y + 58}" r="12" fill="#e2e8f0"/>`);
      } else if (n.kind === 'final') {
        body.push(`<circle cx="${n.x + 18}" cy="${n.y + 58}" r="14" fill="none" stroke="#FB7185" stroke-width="2"/><circle cx="${n.x + 18}" cy="${n.y + 58}" r="8" fill="#FB7185"/>`);
      } else {
        body.push(`<rect x="${n.x}" y="${n.y + 40}" width="176" height="72" rx="14" fill="#071a15" stroke="#34D399" stroke-width="1.6"/>`);
        body.push(`<text x="${n.x + 88}" y="${n.y + 66}" text-anchor="middle" fill="#fff" font-size="12" font-weight="bold" font-family="sans-serif">${escXml(n.label)}</text>`);
      }
    });
  } else if (diagram === 'seq') {
    const lls = workspace.extended.seq.lifelines;
    const xPos = new Map<string, number>();
    lls.forEach((ll, idx) => {
      const x = 140 + idx * 210;
      xPos.set(ll.id, x);
      body.push(`<rect x="${x - 70}" y="72" width="140" height="44" rx="6" fill="#0d1428" stroke="${escXml(ll.color)}" stroke-width="1.6"/>`);
      body.push(`<text x="${x}" y="98" text-anchor="middle" fill="#fff" font-size="11.5" font-weight="bold" font-family="sans-serif">:${escXml(ll.name)}</text>`);
      body.push(`<line x1="${x}" y1="116" x2="${x}" y2="680" stroke="#475569" stroke-dasharray="6 5"/>`);
    });
    workspace.extended.seq.messages.forEach((m, i) => {
      const x1 = xPos.get(m.from) ?? 140;
      const x2 = xPos.get(m.to) ?? 350;
      const y = 160 + i * 52;
      body.push(`<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="#00F5D4" stroke-width="1.7" ${m.kind === 'reply' ? 'stroke-dasharray="5 4"' : ''}/>`);
      body.push(`<text x="${(x1 + x2) / 2}" y="${y - 6}" text-anchor="middle" fill="#e2e8f0" font-size="10.5" font-family="monospace">${i + 1}: ${escXml(m.label)}</text>`);
    });
  } else if (diagram === 'uc') {
    workspace.extended.uc.nodes.forEach((n) => {
      if (n.kind === 'usecase') {
        body.push(`<ellipse cx="${n.x + 88}" cy="${n.y + 72}" rx="86" ry="32" fill="#1b0e19" stroke="#FB7185" stroke-width="1.6"/>`);
        body.push(`<text x="${n.x + 88}" y="${n.y + 76}" text-anchor="middle" fill="#fff" font-size="11.5" font-family="sans-serif">${escXml(n.label)}</text>`);
      } else if (n.kind === 'boundary') {
        body.push(`<rect x="${n.x}" y="${n.y + 40}" width="${n.width || 420}" height="${n.height || 340}" rx="8" fill="none" stroke="#00F5D4" stroke-dasharray="6 4" stroke-width="1.5"/>`);
      } else {
        body.push(`<circle cx="${n.x + 28}" cy="${n.y + 58}" r="10" fill="none" stroke="#F59E0B" stroke-width="2"/>`);
        body.push(`<text x="${n.x + 28}" y="${n.y + 104}" text-anchor="middle" fill="#fef3c7" font-size="11" font-family="sans-serif">${escXml(n.label)}</text>`);
      }
    });
  } else if (diagram === 'act') {
    workspace.extended.act.nodes.forEach((n) => {
      body.push(`<rect x="${n.x}" y="${n.y + 40}" width="168" height="54" rx="16" fill="#081a24" stroke="#22D3EE" stroke-width="1.6"/>`);
      body.push(`<text x="${n.x + 84}" y="${n.y + 71}" text-anchor="middle" fill="#fff" font-size="11.5" font-family="sans-serif">${escXml(n.label)}</text>`);
    });
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`,
    `  <rect width="${w}" height="${h}" fill="#040812"/>`,
    `  <rect x="14" y="14" width="${w - 28}" height="${h - 28}" rx="4" fill="none" stroke="#1e293b" stroke-width="1.6"/>`,
    `  <polygon points="14,14 ${14 + tagW},14 ${14 + tagW},34 ${14 + tagW - 14},46 14,46" fill="#0d182b" stroke="#00F5D4" stroke-width="1.4"/>`,
    `  <text x="26" y="34" fill="#e2e8f0" font-size="12" font-weight="bold" font-family="monospace">${escXml(headerText)}</text>`,
    `  <text x="${w - 26}" y="${h - 24}" text-anchor="end" fill="#64748b" font-size="10" font-family="monospace">SI-STUDIO V14 MBSE · OMG SysML v1.6/v2</text>`,
    ...body.map((l) => `  ${l}`),
    '</svg>',
  ].join('\n');
}

/**
 * Exports either a live DOM canvas element (via `html-to-image`) OR fallback SVG to a genuine
 * **4K Ultra HD (`3840 × 2160`) PNG** download!
 */
export async function exportDiagramPng4K(
  element: HTMLElement | null,
  filename: string,
  fallbackSvg?: string,
  backgroundColor = '#040812'
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    let sourceImgUrl = '';
    if (element) {
      const { toPng } = await import('html-to-image');
      const rect = element.getBoundingClientRect();
      const ratio = Math.min(3.5, Math.max(2, 3840 / Math.max(640, rect.width)));
      sourceImgUrl = await toPng(element, {
        pixelRatio: ratio,
        backgroundColor,
        cacheBust: true,
        filter: (node) =>
          !(node instanceof HTMLElement && node.dataset?.sysmlExportIgnore === 'true'),
      });
    } else if (fallbackSvg) {
      sourceImgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(fallbackSvg)}`;
    }
    if (!sourceImgUrl) return false;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = (e) => reject(e);
      img.src = sourceImgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = 3840;
    canvas.height = 2160;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, 3840, 2160);
    const scale = Math.min(3840 / img.width, 2160 / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, (3840 - dw) / 2, (2160 - dh) / 2, dw, dh);

    const pngUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = filename.endsWith('.png') ? filename : `${filename}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } catch {
    return false;
  }
}
