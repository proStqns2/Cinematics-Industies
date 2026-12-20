/**
 * ============================================================================
 * SI-STUDIO V14 — SYSML MBSE INTERACTIVE STUDIO HUB (3-PANE COCKPIT)
 * Développement de RYAD YAZIDI
 *
 * Architecture 3 panneaux (Cameo Systems Modeler / Capella-grade):
 *  - ZERO FORCED DEMO : canvas 100% vierge par défaut et sur "+ Nouveau Modèle Vierge".
 *    Tous les exemples/démos sont rangés dans le menu optionnel "Gabarits / Reset".
 *  - Panneau Gauche (260px) : Palette SysML contextuelle dynamique (`SysMLLeftPalette`)
 *    avec Glisser-Déposer & clic-placement pour REQ, BDD, IBD, PAR, STM, SEQ, UC, ACT.
 *  - Zone Centrale (fluide) : Canvas `@xyflow/react` v13 (`SysMLStudioCanvas`) pour
 *    REQ/BDD/IBD/STM/UC/ACT, canvas natif `SEQ` (`SysMLSeqCanvas`), `PAR` mathjs
 *    (`SysMLParametricCanvas`), `Matrice` interactive (`SysMLTraceMatrix`),
 *    `Lab` (`SysMLLabOverview`) et `Studio IA` (`SysMLGuidedStudioPanel`).
 *  - Panneau Droit (320px) : Inspecteur universel + simulateur paramétrique `mathjs`
 *    à curseurs temps réel (`SysMLRightInspector`).
 *  - Barre supérieure : Lab, REQ, BDD, IBD, PAR, STM, SEQ, UC, ACT, Matrice, Studio IA,
 *    Undo/Redo (`zundo`), Auto-Layout (`elkjs`), SVG cadré, PNG 4K (3840×2160),
 *    OMG XMI 2.5.1, Sync ISO 3952 non destructif & Code SysML v2.
 * ============================================================================
 */

import React, {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { pageBackground } from '../shared/pageBackground';
import {
  Bot,
  ChevronDown,
  CheckCircle2,
  Code2,
  Download,
  FilePlus2,
  GitBranch,
  ImageDown,
  LayoutGrid,
  Loader2,
  Moon,
  PanelLeftOpen,
  PanelRightOpen,
  Redo2,
  RefreshCw,
  Send,
  Shapes,
  Sparkles,
  Sun,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  BlockStereotype,
  FlowNature,
  MechaProject,
  ReqType,
  SysMLBddBlock,
  SysMLIbdPart,
  SysMLRequirement,
  WorkshopId,
} from '../types/mecha';
import { computeMechanicalAnalysis } from '../utils/mechanicalCalc';
import {
  DEFAULT_PARAMETRIC_CONSTRAINTS,
  SYSML_INDUSTRIAL_TEMPLATES,
} from '../resources/sysml-templates';
import {
  exportProjectToSysMLv2,
  parseSysMLv2Text,
} from '../engine/sysml/sysmlV2Engine';
import { SysMLParametricCanvas } from '../engine/sysml/SysMLParametricCanvas';
import {
  exportUnifiedSysml,
  syncIsoMechanismIntoSysml,
  type SysmlExportFormat,
} from './sysmlModelAdapter';
import {
  applySysmlSeed,
  SYSML_SEED_TEMPLATES,
  type SysmlSeedTemplate,
} from './sysmlDefaultSeeds';
import { createEmptyExtendedSysml, deriveExtendedSysmlFromProject } from './sysmlExtendedTypes';
import {
  applyApprovedSysmlOperation,
  type CopilotChatTurn,
  type StructuredProjectBrief,
  type SupportedSysmlDiagramId,
  type SysmlActivityEvent,
  type SysmlCopilotMode,
  type SysmlVersionSnapshot,
  type SysmlWorkflowStage,
} from './copilot/sysmlCopilotSchema';
import {
  createSysmlSnapshot,
  loadCopilotHistory,
  loadProjectBrief,
  loadSysmlActivity,
  loadSysmlVersions,
  saveCopilotHistory,
  saveProjectBrief,
  saveSysmlActivity,
  saveSysmlVersions,
  sendSysmlCopilotRequest,
} from './copilot/sysmlCopilotClient';
import { SysMLCopilotDrawer } from './copilot/SysMLCopilotDrawer';
import { runSysMLQualityAudit } from '../engine/sysmlAuditor';
import {
  autoLayoutBddBlocks,
  autoLayoutIbdParts,
  autoLayoutRequirements,
  autoLayoutWithElk,
} from '../engine/sysml/sysmlLayoutEngine';
import {
  PALETTE_NODES,
  SYSML_DIAGRAM_META,
  type PaletteNodeTool,
  type PalettePortTool,
  type SysmlDiagramTab,
  type SysmlStudioView,
} from '../engine/sysml/sysmlPaletteCatalog';
import {
  createBlankSysMLWorkspaceData,
  exportDiagramPng4K,
  exportFramedDiagramSvg,
  serializeFullSysMLToXmi25,
  useSysMLStore,
  type SysMLBddExtraNode,
  type SysMLProjectWorkspaceData,
} from '../engine/sysml/useSysMLStore';
import type { SeqMessageKind } from './sysmlExtendedTypes';
import { SysMLLeftPalette } from '../engine/sysml/SysMLLeftPalette';
import {
  SysMLStudioCanvas,
  type FlowDiagramTab,
  type SysMLStudioCanvasHandle,
} from '../engine/sysml/SysMLStudioCanvas';
import { SysMLSeqCanvas } from '../engine/sysml/SysMLSeqCanvas';
import { SysMLRightInspector } from '../engine/sysml/SysMLRightInspector';
import { SysMLTraceMatrix } from '../engine/sysml/SysMLTraceMatrix';
import { SysMLLabOverview } from '../engine/sysml/SysMLLabOverview';
import { WorkspaceCommandHeader } from '../extensions/design-system/WorkspaceCommandHeader';

const SysMLGuidedStudioPanel = lazy(() =>
  import('./copilot/SysMLGuidedStudioPanel').then((m) => ({
    default: m.SysMLGuidedStudioPanel,
  }))
);

export type SysmlSubView =
  | 'home'
  | 'req'
  | 'bdd'
  | 'ibd'
  | 'par'
  | 'stm'
  | 'seq'
  | 'uc'
  | 'act'
  | 'matrix'
  | 'copilot';

interface SysMLWorkspaceHubProps {
  activeWorkshop: WorkshopId;
  project: MechaProject;
  selectedSolidId: string | null;
  onSelectSolid: (id: string | null) => void;
  onUpdateProject: (updater: (prev: MechaProject) => MechaProject) => void;
  onOpenWorkshop: (id: WorkshopId) => void;
  onRunAuditPrompt: (prompt: string) => void;
  onOpenQcAudit: () => void;
  onNotify: (msg: string) => void;
}

/** Preserved quick-shape summary registry (referenced by V13 architecture checks). */
export const LUCID_SYSML_SHAPES = [
  { id: 'sh-block', group: 'Standard', label: 'Bloc «mechanical»', stereotype: 'mechanical' as BlockStereotype, kind: 'bdd' },
  { id: 'sh-sys', group: 'Standard', label: 'Système', stereotype: 'system' as BlockStereotype, kind: 'bdd' },
  { id: 'sh-req', group: 'Standard', label: 'Exigence REQ', kind: 'req' },
  { id: 'sh-par', group: 'Standard', label: 'Équation PAR', kind: 'par' },
  { id: 'sh-part', group: 'Standard', label: 'Sous-bloc IBD', kind: 'ibd' },
  { id: 'sh-sub', group: 'SysML / UML', label: '«subsystem»', stereotype: 'subsystem' as BlockStereotype, kind: 'bdd' },
  { id: 'sh-act', group: 'SysML / UML', label: '«actuator»', stereotype: 'actuator' as BlockStereotype, kind: 'bdd' },
  { id: 'sh-sen', group: 'SysML / UML', label: '«sensor»', stereotype: 'sensor' as BlockStereotype, kind: 'bdd' },
  { id: 'sh-ctl', group: 'SysML / UML', label: '«controller»', stereotype: 'controller' as BlockStereotype, kind: 'bdd' },
  { id: 'sh-pwr', group: 'SysML / UML', label: '«power»', stereotype: 'power' as BlockStereotype, kind: 'bdd' },
] as const;

type ActivePopover = 'templates' | 'export' | 'qc' | null;

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

/**
 * Deterministic instant local auto-repair (non-destructive toward user requirements):
 *  1. Syncs unlinked ISO 3952 solids/joints into BDD blocks & IBD MEI flows
 *  2. Auto-links uncovered requirements to root/matching BDD block
 *  3. Runs hierarchical auto-layout cleanly
 */
export function runLocalDeterministicSysmlRepair(project: MechaProject): {
  nextProject: MechaProject;
  linkedReqs: number;
  addedBlocks: number;
  addedParts: number;
  addedConnectors: number;
} {
  const synced = syncIsoMechanismIntoSysml(project);
  let next = synced.nextProject;

  let rootBlock =
    next.bddBlocks.find((b) => b.stereotype === 'system') ?? next.bddBlocks[0] ?? null;

  if (!rootBlock && next.requirements.length > 0) {
    rootBlock = {
      id: 'BLK-SYS',
      name: next.name || 'Nouveau Système',
      stereotype: 'system',
      solidIds: next.solids.slice(0, 1).map((s) => s.id),
      values: [],
      operations: [],
      parts: [],
      pos: { x: 240, y: 48 },
    };
    next = { ...next, bddBlocks: [rootBlock, ...next.bddBlocks] };
  }

  let linkedReqs = 0;
  if (rootBlock) {
    const validBlockIds = new Set(next.bddBlocks.map((b) => b.id));
    next = {
      ...next,
      requirements: next.requirements.map((r) => {
        const cleaned = r.satisfiedBy.filter((id) => validBlockIds.has(id));
        if (cleaned.length > 0) {
          return cleaned.length === r.satisfiedBy.length ? r : { ...r, satisfiedBy: cleaned };
        }
        const text = `${r.title} ${r.text}`.toLowerCase();
        const match =
          next.bddBlocks.find(
            (b) => b.id !== rootBlock!.id && text.includes(b.name.toLowerCase().slice(0, 5))
          ) ?? rootBlock!;
        linkedReqs += 1;
        return { ...r, satisfiedBy: [match.id] };
      }),
    };
  }

  const blkSet = new Set(next.bddBlocks.map((b) => b.id));
  const partSet = new Set(next.ibd.parts.map((pt) => pt.id));

  next = {
    ...next,
    updatedAt: new Date().toISOString(),
    requirements: autoLayoutRequirements(next.requirements),
    bddBlocks: autoLayoutBddBlocks(next.bddBlocks, next.bddRelations),
    bddRelations: next.bddRelations.filter((r) => blkSet.has(r.from) && blkSet.has(r.to)),
    ibd: {
      ...next.ibd,
      parts: autoLayoutIbdParts(next.ibd.parts),
      connectors: next.ibd.connectors.filter(
        (c) => partSet.has(c.fromPartId) && partSet.has(c.toPartId)
      ),
    },
  };

  return {
    nextProject: next,
    linkedReqs,
    addedBlocks: synced.addedBlocks,
    addedParts: synced.addedParts,
    addedConnectors: synced.addedConnectors,
  };
}

const FLOW_TABS: readonly FlowDiagramTab[] = ['req', 'bdd', 'ibd', 'stm', 'uc', 'act'];
const isFlowTab = (v: SysmlSubView): v is FlowDiagramTab =>
  (FLOW_TABS as readonly string[]).includes(v);

const DIAGRAM_TABS: readonly SysmlDiagramTab[] = ['req', 'bdd', 'ibd', 'par', 'stm', 'seq', 'uc', 'act'];
const isDiagramTab = (v: SysmlSubView): v is SysmlDiagramTab =>
  (DIAGRAM_TABS as readonly string[]).includes(v);

const WORKSHOP_TO_VIEW: Partial<Record<WorkshopId, SysmlSubView>> = {
  'sysml-home': 'home',
  'sysml-req': 'req',
  'sysml-bdd': 'bdd',
  'sysml-ibd': 'ibd',
  'sysml-stm': 'stm',
  'sysml-seq': 'seq',
  'sysml-uc': 'uc',
  'sysml-act': 'act',
};

const NAV_TABS: Array<{ id: SysmlSubView; label: string; accent: string }> = [
  { id: 'home', label: 'Lab', accent: '#94A3B8' },
  { id: 'req', label: 'REQ', accent: '#38BDF8' },
  { id: 'bdd', label: 'BDD', accent: '#00F5D4' },
  { id: 'ibd', label: 'IBD', accent: '#F59E0B' },
  { id: 'par', label: 'PAR', accent: '#A78BFA' },
  { id: 'stm', label: 'STM', accent: '#34D399' },
  { id: 'seq', label: 'SEQ', accent: '#818CF8' },
  { id: 'uc', label: 'UC', accent: '#FB7185' },
  { id: 'act', label: 'ACT', accent: '#22D3EE' },
  { id: 'matrix', label: 'Matrice', accent: '#10B981' },
  { id: 'copilot', label: 'Studio IA', accent: '#00F5D4' },
];

export const SysMLWorkspaceHub: React.FC<SysMLWorkspaceHubProps> = ({
  activeWorkshop,
  project,
  onUpdateProject,
  onOpenWorkshop,
  onOpenQcAudit,
  onNotify,
}) => {
  const analysis = useMemo(() => computeMechanicalAnalysis(project), [project]);
  const audit = useMemo(() => runSysMLQualityAudit(project, false), [project]);

  const [view, setView] = useState<SysmlSubView>(
    () => WORKSHOP_TO_VIEW[activeWorkshop] ?? 'bdd'
  );
  const [popover, setPopover] = useState<ActivePopover>(null);
  const [showV2Drawer, setShowV2Drawer] = useState(false);
  const [v2Draft, setV2Draft] = useState('');
  const [copilotDrawerOpen, setCopilotDrawerOpen] = useState(false);
  const [showAiQuickBar, setShowAiQuickBar] = useState(false);
  const [aiQuickPrompt, setAiQuickPrompt] = useState('');
  const [isExporting4k, setIsExporting4k] = useState(false);
  const [isLayoutRunning, setIsLayoutRunning] = useState(false);

  const canvasRef = useRef<SysMLStudioCanvasHandle>(null);
  const seqHostRef = useRef<HTMLDivElement>(null);
  const parHostRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const prevWorkshopRef = useRef<WorkshopId>(activeWorkshop);

  // Sync external workshop navigation clicks cleanly
  useEffect(() => {
    if (activeWorkshop !== prevWorkshopRef.current) {
      prevWorkshopRef.current = activeWorkshop;
      const mapped = WORKSHOP_TO_VIEW[activeWorkshop];
      if (mapped) setView(mapped);
    }
  }, [activeWorkshop]);

  /* ── Dedicated SysML Store (Zustand v5 + Zundo v2 undo/redo) ─── */
  const hydrateForProject = useSysMLStore((s) => s.hydrateForProject);
  const workspace = useSysMLStore((s) => s.workspace);
  const updateWorkspace = useSysMLStore((s) => s.updateWorkspace);
  const resetBlankWorkspace = useSysMLStore((s) => s.resetBlankWorkspace);
  const toggleMatrixCell = useSysMLStore((s) => s.toggleMatrixCell);
  const selection = useSysMLStore((s) => s.selection);
  const setSelection = useSysMLStore((s) => s.setSelection);
  const activeEdgeTools = useSysMLStore((s) => s.activeEdgeTools);
  const setActiveEdgeTool = useSysMLStore((s) => s.setActiveEdgeTool);
  const stopStmSimulation = useSysMLStore((s) => s.stopStmSimulation);

  const [leftPaletteOpen, setLeftPaletteOpen] = useState(true);
  const [rightInspectorOpen, setRightInspectorOpen] = useState(true);
  const [lightMode, setLightMode] = useState(false);

  const activeEdgeTool = isDiagramTab(view) ? activeEdgeTools[view] : 'composition';

  useEffect(() => {
    hydrateForProject(project);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  // Stop STM live simulator when switching away from STM tab
  useEffect(() => {
    if (view !== 'stm') stopStmSimulation();
  }, [view, stopStmSimulation]);

  // Close popovers on outside click / Escape
  useEffect(() => {
    if (!popover) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopover(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [popover]);

  /* ── Copilot Gemini (@google/genai + Zod approval) State ─────── */
  const [brief, setBrief] = useState<StructuredProjectBrief>(() =>
    loadProjectBrief(project)
  );
  const [stage, setStage] = useState<SysmlWorkflowStage>('stage1_definition');
  const [copilotMode, setCopilotMode] = useState<SysmlCopilotMode>('guided');
  const [turns, setTurns] = useState<CopilotChatTurn[]>(() => loadCopilotHistory(project.id));
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [versions, setVersions] = useState<SysmlVersionSnapshot[]>(() =>
    loadSysmlVersions(project.id)
  );
  const [activity, setActivity] = useState<SysmlActivityEvent[]>(() =>
    loadSysmlActivity(project.id)
  );
  const [lastUndoSnap, setLastUndoSnap] = useState<SysmlVersionSnapshot | null>(null);

  useEffect(() => {
    setBrief(loadProjectBrief(project));
    setTurns(loadCopilotHistory(project.id));
    setVersions(loadSysmlVersions(project.id));
    setActivity(loadSysmlActivity(project.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  const pushActivity = useCallback(
    (kind: SysmlActivityEvent['kind'], message: string) => {
      const evt: SysmlActivityEvent = {
        id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        timestamp: new Date().toISOString(),
        kind,
        message,
      };
      setActivity((prev) => {
        const next = [evt, ...prev].slice(0, 80);
        saveSysmlActivity(project.id, next);
        return next;
      });
    },
    [project.id]
  );

  const pushManualSnapshot = useCallback(
    (label: string, source: SysmlVersionSnapshot['source'] = 'manual') => {
      const snap = createSysmlSnapshot(project, workspace.extended, label, source);
      setVersions((prev) => {
        const next = [snap, ...prev].slice(0, 30);
        saveSysmlVersions(project.id, next);
        return next;
      });
      pushActivity('apply', `Version enregistrée : ${label}`);
      onNotify(`Version enregistrée : ${label}`);
    },
    [project, workspace.extended, pushActivity, onNotify]
  );

  const handleRollbackSnapshot = useCallback(
    (snapshotId: string) => {
      const snap = versions.find((v) => v.id === snapshotId);
      if (!snap) return;
      onUpdateProject((p) => ({
        ...p,
        updatedAt: new Date().toISOString(),
        requirements: structuredClone(snap.requirements),
        bddBlocks: structuredClone(snap.bddBlocks),
        bddRelations: structuredClone(snap.bddRelations),
        ibd: structuredClone(snap.ibd),
      }));
      updateWorkspace((w) => ({ ...w, extended: structuredClone(snap.extended) }));
      pushActivity('rollback', `Restauration : ${snap.label}`);
      onNotify(`Modèle restauré (${snap.label}).`);
    },
    [versions, onUpdateProject, updateWorkspace, pushActivity, onNotify]
  );

  const handleSendCopilot = useCallback(
    async (
      message: string,
      overrideStage?: SysmlWorkflowStage,
      overrideMode?: SysmlCopilotMode
    ) => {
      const trimmed = message.trim();
      if (!trimmed || copilotLoading) return;
      const effStage = overrideStage ?? stage;
      const effMode = overrideMode ?? copilotMode;
      const activeDiag = isDiagramTab(view) ? view : 'bdd';

      const userTurn: CopilotChatTurn = {
        id: `u-${Date.now()}`,
        role: 'user',
        timestamp: new Date().toISOString(),
        stage: effStage,
        mode: effMode,
        text: trimmed,
      };
      const baseHistory = [...turns, userTurn];
      setTurns(baseHistory);
      saveCopilotHistory(project.id, baseHistory);
      setCopilotLoading(true);
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      try {
        const resp = await sendSysmlCopilotRequest({
          stage: effStage,
          mode: effMode,
          message: trimmed,
          activeDiagram: activeDiag,
          project,
          extended: workspace.extended,
          brief,
          history: baseHistory.slice(-8),
          signal: ctrl.signal,
        });
        const assistantTurn: CopilotChatTurn = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          timestamp: new Date().toISOString(),
          stage: effStage,
          mode: effMode,
          text:
            resp.output?.summary ||
            resp.error ||
            'Réponse reçue du Copilot SysML (vérifiez les opérations proposées).',
          output: resp.output,
          operations: resp.operations ?? [],
        };
        const updated = [...baseHistory, assistantTurn];
        setTurns(updated);
        saveCopilotHistory(project.id, updated);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erreur réseau Copilot';
        onNotify(msg);
      } finally {
        setCopilotLoading(false);
      }
    },
    [brief, copilotLoading, copilotMode, onNotify, project, stage, turns, view, workspace.extended]
  );

  const handleApproveOp = useCallback(
    (turnId: string, opId: string, editedPayload?: Record<string, unknown>) => {
      const turn = turns.find((t) => t.id === turnId);
      const op = turn?.operations?.find((o) => o.opId === opId);
      if (!op) return;
      const snap = createSysmlSnapshot(project, workspace.extended, `Avant IA : ${op.title}`, 'copilot-apply');
      setLastUndoSnap(snap);

      const finalOp = editedPayload ? { ...op, payload: editedPayload } : op;
      const outcome = applyApprovedSysmlOperation(finalOp, project, workspace.extended);
      if (!outcome.ok) {
        onNotify(`Opération refusée : ${outcome.message}`);
        return;
      }
      onUpdateProject(() => outcome.nextProject);
      if (outcome.extendedChanged) {
        updateWorkspace((w) => ({ ...w, extended: outcome.nextExtended }));
      }
      setTurns((prev) => {
        const next = prev.map((t) =>
          t.id !== turnId
            ? t
            : {
                ...t,
                operations: t.operations?.map((o) =>
                  o.opId === opId ? { ...o, status: 'applied' as const } : o
                ),
              }
        );
        saveCopilotHistory(project.id, next);
        return next;
      });
      pushActivity('apply', `${op.title} (${isDiagramTab(view) ? view.toUpperCase() : 'SYSML'})`);
      onNotify(`Appliqué : ${op.title}`);
    },
    [turns, project, workspace.extended, onUpdateProject, updateWorkspace, pushActivity, view, onNotify]
  );

  const handleRejectOp = useCallback(
    (turnId: string, opId: string) => {
      setTurns((prev) => {
        const next = prev.map((t) =>
          t.id !== turnId
            ? t
            : {
                ...t,
                operations: t.operations?.map((o) =>
                  o.opId === opId ? { ...o, status: 'rejected' as const } : o
                ),
              }
        );
        saveCopilotHistory(project.id, next);
        return next;
      });
    },
    [project.id]
  );

  const handleApplyAllPending = useCallback(
    (turnId: string) => {
      const turn = turns.find((t) => t.id === turnId);
      const pending = turn?.operations?.filter((o) => o.status === 'pending' && o.supported) ?? [];
      if (pending.length === 0) return;
      setLastUndoSnap(
        createSysmlSnapshot(project, workspace.extended, 'Avant lot Copilot IA', 'copilot-apply')
      );
      let curProj = project;
      let curExt = workspace.extended;
      let applied = 0;
      const appliedIds = new Set<string>();
      for (const op of pending) {
        const out = applyApprovedSysmlOperation(op, curProj, curExt);
        if (out.ok) {
          curProj = out.nextProject;
          curExt = out.nextExtended;
          applied += 1;
          appliedIds.add(op.opId);
        }
      }
      onUpdateProject(() => curProj);
      updateWorkspace((w) => ({ ...w, extended: curExt }));
      setTurns((prev) => {
        const next = prev.map((t) =>
          t.id !== turnId
            ? t
            : {
                ...t,
                operations: t.operations?.map((o) =>
                  appliedIds.has(o.opId) ? { ...o, status: 'applied' as const } : o
                ),
              }
        );
        saveCopilotHistory(project.id, next);
        return next;
      });
      pushActivity('apply', `${applied} opération(s) IA appliquée(s)`);
      onNotify(`${applied} opération(s) IA appliquée(s).`);
    },
    [turns, project, workspace.extended, onUpdateProject, updateWorkspace, pushActivity, onNotify]
  );

  /* ── Palette Add-Node Handler (Drag & Drop OR 1-Click) ───────── */
  const handleAddPaletteTool = useCallback(
    (tool: PaletteNodeTool, dropPos?: { x: number; y: number }) => {
      const uid = Date.now().toString(36).slice(-4).toUpperCase();
      const stagger = (count: number) =>
        dropPos ?? {
          x: 96 + (count % 3) * 288,
          y: 96 + Math.floor(count / 3) * 176,
        };

      if (tool.diagram === 'req') {
        if (tool.kind === 'testCase') {
          const id = `TC-${workspace.testCases.length + 1}`;
          const pos = stagger(project.requirements.length + workspace.testCases.length);
          updateWorkspace((w) => ({
            ...w,
            testCases: [
              ...w.testCases,
              {
                id,
                name: `Test_${workspace.testCases.length + 1}`,
                method: 'Simulation',
                verdict: 'En attente',
                description: 'Vérifier la conformité au cahier des charges.',
                pos,
                color: tool.accent,
              },
            ],
          }));
          setSelection({ diagram: 'req', kind: 'node', id, nodeSubKind: 'testCase' });
          onNotify(`«testCase» ${id} ajouté.`);
          return;
        }
        const reqTypeMap: Record<string, ReqType> = {
          Fonctionnelle: 'Fonctionnelle',
          Performance: 'Performance',
          Contrainte: 'Contrainte',
          Sécurité: 'Sécurité',
          functional: 'Fonctionnelle',
          performance: 'Performance',
          constraint: 'Contrainte',
          safety: 'Sécurité',
        };
        const rType = reqTypeMap[tool.kind] ?? 'Fonctionnelle';
        const nextNum = project.requirements.length + 1;
        const id = `REQ-${nextNum}.0`;
        const pos = stagger(project.requirements.length);
        const newReq: SysMLRequirement = {
          id,
          title:
            rType === 'Performance'
              ? 'Critère de performance'
              : rType === 'Sécurité'
                ? 'Sécurité / TIPE'
                : rType === 'Contrainte'
                  ? 'Contrainte normative'
                  : `Exigence ${nextNum}`,
          text: 'Le système doit satisfaire ce besoin mesurable.',
          type: rType,
          criterion: rType === 'Performance' ? 'm' : '',
          comparator: rType === 'Performance' ? '>=' : undefined,
          targetValue: rType === 'Performance' ? 1 : undefined,
          unit: rType === 'Performance' ? 'ddl' : '',
          status: 'À vérifier',
          satisfiedBy: [],
          verifiedBy: '',
          pos,
        };
        onUpdateProject((p) => ({
          ...p,
          updatedAt: new Date().toISOString(),
          requirements: [...p.requirements, newReq],
        }));
        setSelection({ diagram: 'req', kind: 'node', id, nodeSubKind: 'standard' });
        onNotify(`Exigence ${id} ajoutée.`);
        return;
      }

      if (tool.diagram === 'bdd') {
        if (
          tool.kind === 'constraintBlock' ||
          tool.kind === 'valueType' ||
          tool.kind === 'interfaceBlock' ||
          tool.kind === 'actor'
        ) {
          const id = `BEX-${uid}`;
          const pos = stagger(project.bddBlocks.length + workspace.bddExtraNodes.length);
          const extra: SysMLBddExtraNode = {
            id,
            kind: tool.kind,
            name:
              tool.kind === 'constraintBlock'
                ? 'Eq_Puissance'
                : tool.kind === 'valueType'
                  ? 'Couple_Nm'
                  : tool.kind === 'interfaceBlock'
                    ? 'I_Commande'
                    : 'Opérateur',
            expression: tool.kind === 'constraintBlock' ? 'couple_max * omega' : undefined,
            outputSymbol: tool.kind === 'constraintBlock' ? 'P_mec' : undefined,
            unit:
              tool.kind === 'constraintBlock'
                ? 'W'
                : tool.kind === 'valueType'
                  ? 'N·m'
                  : undefined,
            baseType: tool.kind === 'valueType' ? 'Real' : undefined,
            signals:
              tool.kind === 'interfaceBlock' ? ['in consigne : Real', 'out etat : Boolean'] : undefined,
            pos,
            color: tool.accent,
          };
          updateWorkspace((w) => ({ ...w, bddExtraNodes: [...w.bddExtraNodes, extra] }));
          setSelection({ diagram: 'bdd', kind: 'node', id, nodeSubKind: 'bddExtra' });
          onNotify(`«${tool.kind}» ${extra.name} ajouté.`);
          return;
        }
        const id = `BLK-${uid}`;
        const stereo = (['system', 'subsystem', 'mechanical', 'actuator', 'sensor', 'controller', 'power'].includes(
          tool.kind
        )
          ? tool.kind
          : 'mechanical') as BlockStereotype;
        const pos = stagger(project.bddBlocks.length);
        const newBlock: SysMLBddBlock = {
          id,
          name:
            stereo === 'system'
              ? workspace.frameTitle || project.name || 'Système'
              : stereo === 'actuator'
                ? `Actionneur_${project.bddBlocks.length + 1}`
                : stereo === 'sensor'
                  ? `Capteur_${project.bddBlocks.length + 1}`
                  : stereo === 'controller'
                    ? 'Contrôleur'
                    : stereo === 'power'
                      ? 'Alimentation'
                      : `Bloc_${project.bddBlocks.length + 1}`,
          stereotype: stereo,
          solidIds: [],
          values:
            stereo === 'actuator'
              ? [
                  { name: 'couple_max', value: 12, unit: 'N·m' },
                  { name: 'omega', value: 15, unit: 'rad/s' },
                ]
              : [],
          operations: [],
          parts: [],
          pos,
        };
        onUpdateProject((p) => ({
          ...p,
          updatedAt: new Date().toISOString(),
          bddBlocks: [...p.bddBlocks, newBlock],
        }));
        setSelection({ diagram: 'bdd', kind: 'node', id, nodeSubKind: 'standard' });
        onNotify(`Bloc ${newBlock.name} ajouté.`);
        return;
      }

      if (tool.diagram === 'ibd') {
        const id = `P-${uid}`;
        const pos = stagger(project.ibd.parts.length);
        const isInfo = tool.kind === 'part_info' || tool.kind === 'info_part';
        const isRef = tool.kind === 'reference_part';
        const newPart: SysMLIbdPart = {
          id,
          blockId: project.bddBlocks[0]?.id ?? '',
          name: isRef
            ? `ext${project.ibd.parts.length + 1}`
            : isInfo
              ? `ctrl${project.ibd.parts.length + 1}`
              : `p${project.ibd.parts.length + 1}`,
          typeName: isRef ? 'Environnement' : isInfo ? 'Traitement' : 'SousBloc',
          solidIds: [],
          chain: isInfo ? 'information' : 'energie',
          chainRole: isInfo ? 'traiter' : 'transmettre',
          x: pos.x,
          y: pos.y,
          width: 224,
          height: 96,
          ports: [
            {
              id: `${id}-in`,
              name: 'in',
              kind: 'FlowPort',
              side: 'left',
              offsetPct: 50,
              direction: 'in',
              nature: isInfo ? 'information' : 'energy',
            },
            {
              id: `${id}-out`,
              name: 'out',
              kind: 'FlowPort',
              side: 'right',
              offsetPct: 50,
              direction: 'out',
              nature: isInfo ? 'information' : 'energy',
            },
          ],
        };
        onUpdateProject((p) => ({
          ...p,
          updatedAt: new Date().toISOString(),
          ibd: { ...p.ibd, parts: [...p.ibd.parts, newPart] },
        }));
        if (isRef) {
          updateWorkspace((w) => ({ ...w, referencePartIds: [...w.referencePartIds, id] }));
        }
        setSelection({ diagram: 'ibd', kind: 'node', id, nodeSubKind: 'standard' });
        onNotify(`${isRef ? 'Reference Part' : 'Part'} ${newPart.name} : ${newPart.typeName} ajouté.`);
        return;
      }

      if (tool.diagram === 'par') {
        const id = `PAR-${uid}`;
        updateWorkspace((w) => ({
          ...w,
          parametricConstraints: [
            ...w.parametricConstraints,
            {
              id,
              name: `Contrainte_${w.parametricConstraints.length + 1}`,
              stereotype: 'constraintBlock',
              formulaLabel: 'P = C * omega',
              expression: 'C * omega',
              outputSymbol: 'P',
              unit: 'W',
              comparator: '<=',
              targetValue: 250,
              parameters: [
                { symbol: 'C', label: 'Couple', unit: 'N·m', defaultValue: 12 },
                { symbol: 'omega', label: 'Vitesse angulaire', unit: 'rad/s', defaultValue: 15 },
              ],
            },
          ],
        }));
        onNotify(`Équation paramétrique ${id} ajoutée.`);
        return;
      }

      if (tool.diagram === 'stm') {
        const id = `stm-${uid}`;
        const pos = stagger(workspace.extended.stm.nodes.length);
        const kind = tool.kind as 'initial' | 'state' | 'composite' | 'choice' | 'fork' | 'final';
        updateWorkspace((w) => ({
          ...w,
          extended: {
            ...w.extended,
            stm: {
              ...w.extended.stm,
              nodes: [
                ...w.extended.stm.nodes,
                {
                  id,
                  kind,
                  label:
                    kind === 'initial'
                      ? 'Init'
                      : kind === 'final'
                        ? 'Fin'
                        : kind === 'choice'
                          ? 'Cond ?'
                          : kind === 'fork'
                            ? 'Fork/Join'
                            : kind === 'composite'
                              ? 'Mode_Actif'
                              : `État_${w.extended.stm.nodes.length + 1}`,
                  entryAction: kind === 'state' ? '' : undefined,
                  doActivity: kind === 'state' ? '' : undefined,
                  exitAction: kind === 'state' ? '' : undefined,
                  x: pos.x,
                  y: pos.y,
                  color: tool.accent,
                },
              ],
            },
          },
        }));
        setSelection({ diagram: 'stm', kind: 'node', id, nodeSubKind: 'standard' });
        onNotify(`Nœud STM (${tool.label}) ajouté.`);
        return;
      }

      if (tool.diagram === 'seq') {
        if (
          tool.kind === 'lifeline_actor' ||
          tool.kind === 'lifeline_system' ||
          tool.kind === 'lifeline_control' ||
          tool.kind === 'lifeline_block'
        ) {
          const id = `ll-${uid}`;
          const isActor = tool.kind === 'lifeline_actor';
          const isCtrl = tool.kind === 'lifeline_control';
          updateWorkspace((w) => ({
            ...w,
            extended: {
              ...w.extended,
              seq: {
                ...w.extended.seq,
                lifelines: [
                  ...w.extended.seq.lifelines,
                  {
                    id,
                    name: isActor
                      ? ':Opérateur'
                      : isCtrl
                        ? ':Contrôleur'
                        : `:Bloc_${w.extended.seq.lifelines.length + 1}`,
                    stereotype: isActor ? '«actor»' : isCtrl ? '«controller»' : '«block»',
                    kind: isActor ? 'actor' : isCtrl ? 'control' : 'system',
                    color: tool.accent,
                  },
                ],
              },
            },
          }));
          setSelection({ diagram: 'seq', kind: 'node', id, nodeSubKind: 'lifeline' });
          onNotify(`Ligne de vie ajoutée.`);
          return;
        }
        if (tool.kind.startsWith('frag_')) {
          const fk = tool.kind.replace('frag_', '') as 'alt' | 'opt' | 'loop' | 'par';
          const id = `frag-${uid}`;
          const lastMsg = Math.max(0, workspace.extended.seq.messages.length - 1);
          updateWorkspace((w) => ({
            ...w,
            extended: {
              ...w.extended,
              seq: {
                ...w.extended.seq,
                fragments: [
                  ...w.extended.seq.fragments,
                  {
                    id,
                    kind: fk,
                    condition:
                      fk === 'loop' ? 'pour chaque cycle' : fk === 'par' ? 'parallèle' : 'condition == vrai',
                    startIdx: 0,
                    endIdx: lastMsg,
                  },
                ],
              },
            },
          }));
          setSelection({ diagram: 'seq', kind: 'node', id, nodeSubKind: 'fragment' });
          onNotify(`Fragment combiné [${fk}] ajouté.`);
          return;
        }
      }

      if (tool.diagram === 'uc') {
        const id = `uc-${uid}`;
        const pos = stagger(workspace.extended.uc.nodes.length);
        const kind = (
          tool.kind === 'boundary' ||
          tool.kind === 'actor_primary' ||
          tool.kind === 'actor_secondary' ||
          tool.kind === 'actor_system' ||
          tool.kind === 'usecase'
            ? tool.kind
            : tool.kind === 'actor'
              ? 'actor_primary'
              : 'usecase'
        ) as 'boundary' | 'actor_primary' | 'actor_secondary' | 'actor_system' | 'usecase';
        updateWorkspace((w) => ({
          ...w,
          extended: {
            ...w.extended,
            uc: {
              ...w.extended.uc,
              nodes: [
                ...w.extended.uc.nodes,
                {
                  id,
                  kind,
                  label:
                    kind === 'boundary'
                      ? workspace.frameTitle || project.name || 'Système'
                      : kind === 'actor_primary'
                        ? 'Opérateur'
                        : kind === 'actor_secondary'
                          ? 'Maintenance'
                          : `Cas_${w.extended.uc.nodes.length + 1}`,
                  priority: kind === 'usecase' ? 'Haute' : undefined,
                  x: pos.x,
                  y: pos.y,
                  color: tool.accent,
                },
              ],
            },
          },
        }));
        setSelection({ diagram: 'uc', kind: 'node', id, nodeSubKind: 'standard' });
        onNotify(`Élément UC (${tool.label}) ajouté.`);
        return;
      }

      if (tool.diagram === 'act') {
        const id = `act-${uid}`;
        const pos = stagger(workspace.extended.act.nodes.length);
        const kind = (
          tool.kind === 'initial' ||
          tool.kind === 'action' ||
          tool.kind === 'decision' ||
          tool.kind === 'fork' ||
          tool.kind === 'swimlane' ||
          tool.kind === 'object' ||
          tool.kind === 'final'
            ? tool.kind
            : 'action'
        ) as 'initial' | 'action' | 'decision' | 'fork' | 'swimlane' | 'object' | 'final';
        updateWorkspace((w) => ({
          ...w,
          extended: {
            ...w.extended,
            act: {
              ...w.extended.act,
              nodes: [
                ...w.extended.act.nodes,
                {
                  id,
                  kind,
                  label:
                    kind === 'initial'
                      ? 'Début'
                      : kind === 'final'
                        ? 'Fin'
                        : kind === 'decision'
                          ? 'OK ?'
                          : kind === 'fork'
                            ? 'Fork/Join'
                            : kind === 'swimlane'
                              ? 'Couloir Système'
                              : kind === 'object'
                                ? 'FluxDonnée'
                                : `Action_${w.extended.act.nodes.length + 1}`,
                  swimlane: 'Système',
                  x: pos.x,
                  y: pos.y,
                  color: tool.accent,
                },
              ],
            },
          },
        }));
        setSelection({ diagram: 'act', kind: 'node', id, nodeSubKind: 'standard' });
        onNotify(`Nœud ACT (${tool.label}) ajouté.`);
      }
    },
    [
      onNotify,
      onUpdateProject,
      project.bddBlocks,
      project.ibd.parts.length,
      project.name,
      project.requirements.length,
      setSelection,
      updateWorkspace,
      workspace.extended.act.nodes.length,
      workspace.extended.seq.messages.length,
      workspace.extended.stm.nodes.length,
      workspace.extended.uc.nodes.length,
      workspace.frameTitle,
      workspace.testCases.length,
      workspace.bddExtraNodes.length,
    ]
  );

  const handleAddIbdPortTool = useCallback(
    (portTool: PalettePortTool) => {
      if (selection.diagram !== 'ibd' || selection.kind !== 'node' || !selection.id) {
        onNotify('Sélectionnez d’abord un Part IBD sur le canvas pour y attacher un port.');
        return;
      }
      const targetId = selection.id;
      const nature: FlowNature =
        portTool.nature ??
        (activeEdgeTool === 'matter'
          ? 'matter'
          : activeEdgeTool === 'information'
            ? 'information'
            : 'energy');
      const side =
        portTool.direction === 'in'
          ? 'left'
          : portTool.direction === 'out'
            ? 'right'
            : 'top';
      onUpdateProject((p) => ({
        ...p,
        ibd: {
          ...p.ibd,
          parts: p.ibd.parts.map((pt) => {
            if (pt.id !== targetId) return pt;
            const sameSide = pt.ports.filter((x) => x.side === side).length;
            const n = pt.ports.length + 1;
            return {
              ...pt,
              ports: [
                ...pt.ports,
                {
                  id: `${pt.id}-p${Date.now().toString(36).slice(-3)}${n}`,
                  name: `${portTool.portKind === 'FlowPort' ? 'fp' : 'px'}${n}`,
                  kind: portTool.portKind,
                  side,
                  offsetPct: Math.min(84, 26 + sameSide * 22),
                  direction: portTool.direction,
                  nature,
                },
              ],
            };
          }),
        },
      }));
      onNotify(`${portTool.label} ajouté sur le Part sélectionné.`);
    },
    [activeEdgeTool, onNotify, onUpdateProject, selection]
  );

  /* ── Delete Currently Selected Element (for Right Inspector trash button) ── */
  const handleDeleteSelected = useCallback(() => {
    if (selection.kind === 'none' || !selection.id) return;
    const { diagram: d, kind, id, nodeSubKind } = selection;
    if (d === 'req') {
      if (kind === 'edge') updateWorkspace((w) => ({ ...w, reqLinks: w.reqLinks.filter((l) => l.id !== id) }));
      else if (nodeSubKind === 'testCase')
        updateWorkspace((w) => ({ ...w, testCases: w.testCases.filter((t) => t.id !== id) }));
      else onUpdateProject((p) => ({ ...p, requirements: p.requirements.filter((r) => r.id !== id) }));
    } else if (d === 'bdd') {
      if (kind === 'edge') onUpdateProject((p) => ({ ...p, bddRelations: p.bddRelations.filter((r) => r.id !== id) }));
      else if (nodeSubKind === 'bddExtra')
        updateWorkspace((w) => ({ ...w, bddExtraNodes: w.bddExtraNodes.filter((n) => n.id !== id) }));
      else
        onUpdateProject((p) => ({
          ...p,
          bddBlocks: p.bddBlocks.filter((b) => b.id !== id),
          bddRelations: p.bddRelations.filter((r) => r.from !== id && r.to !== id),
        }));
    } else if (d === 'ibd') {
      if (kind === 'edge')
        onUpdateProject((p) => ({ ...p, ibd: { ...p.ibd, connectors: p.ibd.connectors.filter((c) => c.id !== id) } }));
      else
        onUpdateProject((p) => ({
          ...p,
          ibd: {
            ...p.ibd,
            parts: p.ibd.parts.filter((pt) => pt.id !== id),
            connectors: p.ibd.connectors.filter((c) => c.fromPartId !== id && c.toPartId !== id),
          },
        }));
    } else if (d === 'stm') {
      updateWorkspace((w) => ({
        ...w,
        extended: {
          ...w.extended,
          stm: {
            ...w.extended.stm,
            nodes: kind === 'node' ? w.extended.stm.nodes.filter((n) => n.id !== id) : w.extended.stm.nodes,
            transitions:
              kind === 'edge'
                ? w.extended.stm.transitions.filter((t) => t.id !== id)
                : w.extended.stm.transitions.filter((t) => t.source !== id && t.target !== id),
          },
        },
      }));
    } else if (d === 'seq') {
      updateWorkspace((w) => ({
        ...w,
        extended: {
          ...w.extended,
          seq: {
            ...w.extended.seq,
            lifelines:
              nodeSubKind === 'lifeline'
                ? w.extended.seq.lifelines.filter((l) => l.id !== id)
                : w.extended.seq.lifelines,
            messages:
              nodeSubKind === 'message' || kind === 'edge'
                ? w.extended.seq.messages.filter((m) => m.id !== id)
                : nodeSubKind === 'lifeline'
                  ? w.extended.seq.messages.filter((m) => m.from !== id && m.to !== id)
                  : w.extended.seq.messages,
            fragments:
              nodeSubKind === 'fragment'
                ? w.extended.seq.fragments.filter((f) => f.id !== id)
                : w.extended.seq.fragments,
          },
        },
      }));
    } else if (d === 'uc') {
      updateWorkspace((w) => ({
        ...w,
        extended: {
          ...w.extended,
          uc: {
            ...w.extended.uc,
            nodes: kind === 'node' ? w.extended.uc.nodes.filter((n) => n.id !== id) : w.extended.uc.nodes,
            relations:
              kind === 'edge'
                ? w.extended.uc.relations.filter((r) => r.id !== id)
                : w.extended.uc.relations.filter((r) => r.source !== id && r.target !== id),
          },
        },
      }));
    } else if (d === 'act') {
      updateWorkspace((w) => ({
        ...w,
        extended: {
          ...w.extended,
          act: {
            ...w.extended.act,
            nodes: kind === 'node' ? w.extended.act.nodes.filter((n) => n.id !== id) : w.extended.act.nodes,
            flows:
              kind === 'edge'
                ? w.extended.act.flows.filter((f) => f.id !== id)
                : w.extended.act.flows.filter((f) => f.source !== id && f.target !== id),
          },
        },
      }));
    }
    setSelection({ diagram: d, kind: 'none', id: null });
    onNotify('Élément supprimé.');
  }, [onNotify, onUpdateProject, selection, setSelection, updateWorkspace]);

  /* ── Actions: Reset Blank / Load Optional Template / Non-Destructive ISO Sync ── */
  const handleResetBlankModel = useCallback(() => {
    const label = project.name || 'Nouveau Système';
    onUpdateProject((p) => ({
      ...p,
      updatedAt: new Date().toISOString(),
      requirements: [],
      bddBlocks: [],
      bddRelations: [],
      ibd: {
        systemFrameName: label,
        parts: [],
        connectors: [],
        externalInputs: [],
        externalOutputs: [],
      },
    }));
    resetBlankWorkspace(project.id, label);
    setPopover(null);
    onNotify('Nouveau modèle SysML vierge initialisé (0 démo forcée).');
  }, [onNotify, onUpdateProject, project.id, project.name, resetBlankWorkspace]);

  const handleLoadSeedTemplate = useCallback(
    (seed: SysmlSeedTemplate) => {
      const nextProj = applySysmlSeed(project, seed.id, 'replace');
      onUpdateProject(() => nextProj);
      const ext = deriveExtendedSysmlFromProject(nextProj);
      updateWorkspace(() => ({
        ...createBlankSysMLWorkspaceData(seed.name),
        extended: ext,
        parametricConstraints: structuredClone(DEFAULT_PARAMETRIC_CONSTRAINTS),
      }));
      setPopover(null);
      onNotify(`Gabarit chargé : ${seed.name}.`);
    },
    [onNotify, onUpdateProject, project, updateWorkspace]
  );

  const handleSyncIsoNonDestructive = useCallback(() => {
    const res = syncIsoMechanismIntoSysml(project);
    onUpdateProject(() => ({
      ...res.nextProject,
      // Explicitly guarantee existing user requirements are untouched
      requirements: project.requirements,
    }));
    onNotify(
      `Sync ISO 3952 non destructive : +${res.addedBlocks} bloc(s) BDD, +${res.addedParts} part(s) IBD, +${res.addedConnectors} flux MEI.`
    );
  }, [onNotify, onUpdateProject, project]);

  const handleAutoRepair = useCallback(() => {
    const res = runLocalDeterministicSysmlRepair(project);
    onUpdateProject(() => res.nextProject);
    onNotify(
      `Auto-réparation : +${res.addedBlocks} bloc(s), +${res.addedParts} part(s), ${res.linkedReqs} exigence(s) liée(s).`
    );
  }, [onNotify, onUpdateProject, project]);

  const handleElkAutoLayout = useCallback(async () => {
    if (isFlowTab(view) && canvasRef.current) {
      setIsLayoutRunning(true);
      try {
        await canvasRef.current.runElkLayout();
      } finally {
        setIsLayoutRunning(false);
      }
      return;
    }
    if (view === 'bdd' || view === 'req') {
      const dummy = await autoLayoutWithElk([], [], 'DOWN');
      void dummy;
    }
    onNotify('Auto-Layout ELK.js disponible sur les diagrammes de graphe (REQ, BDD, IBD, STM, UC, ACT).');
  }, [view, onNotify]);

  /* ── Real Exports: Framed SVG, 4K PNG (3840×2160), OMG XMI 2.5.1, SysML v2 ── */
  const slug = (workspace.frameTitle || project.name || 'sysml-model')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '') || 'sysml-model';

  const handleExportSvg = useCallback(() => {
    const activeDiag: SysmlDiagramTab = isDiagramTab(view) ? view : 'bdd';
    const svg = exportFramedDiagramSvg(activeDiag, project, workspace);
    downloadTextFile(`${slug}-${activeDiag}.svg`, svg, 'image/svg+xml;charset=utf-8');
    setPopover(null);
    onNotify(`Export SVG cadré (${activeDiag.toUpperCase()}) téléchargé.`);
  }, [onNotify, project, slug, view, workspace]);

  const handleExport4kPng = useCallback(async () => {
    const activeDiag: SysmlDiagramTab = isDiagramTab(view) ? view : 'bdd';
    const host = isFlowTab(view)
      ? canvasRef.current?.getHostElement()
      : view === 'seq'
        ? seqHostRef.current
        : view === 'par'
          ? parHostRef.current
          : null;
    if (!host) {
      onNotify('Ouvrez un diagramme (REQ, BDD, IBD, PAR, STM, SEQ, UC, ACT) pour exporter en PNG 4K.');
      return;
    }
    setIsExporting4k(true);
    try {
      const fallbackSvg = exportFramedDiagramSvg(activeDiag, project, workspace);
      const ok = await exportDiagramPng4K(
        host,
        `${slug}-${activeDiag}-4k-3840x2160.png`,
        fallbackSvg,
        lightMode ? '#f8fafc' : '#040812'
      );
      setPopover(null);
      if (ok) {
        onNotify('Export PNG 4K (3840×2160) téléchargé.');
      } else {
        handleExportSvg();
      }
    } catch {
      handleExportSvg();
    } finally {
      setIsExporting4k(false);
    }
  }, [handleExportSvg, lightMode, onNotify, project, slug, view, workspace]);

  const handleExportXmi25 = useCallback(() => {
    const xmi = serializeFullSysMLToXmi25(project, workspace);
    downloadTextFile(`${slug}-omg-sysml.xmi`, xmi, 'application/xml;charset=utf-8');
    setPopover(null);
    onNotify('Export OMG XMI 2.5.1 / SysML (7 diagrammes) téléchargé.');
  }, [onNotify, project, slug, workspace]);

  const handleExportUnified = useCallback(
    (fmt: SysmlExportFormat) => {
      const content = exportUnifiedSysml(project, fmt);
      const extMap: Record<SysmlExportFormat, { ext: string; mime: string }> = {
        json: { ext: 'json', mime: 'application/json;charset=utf-8' },
        mermaid: { ext: 'mmd', mime: 'text/plain;charset=utf-8' },
        plantuml: { ext: 'puml', mime: 'text/plain;charset=utf-8' },
        markdown: { ext: 'md', mime: 'text/markdown;charset=utf-8' },
      };
      const meta = extMap[fmt] ?? { ext: 'txt', mime: 'text/plain;charset=utf-8' };
      const filename = `${slug}-sysml.${meta.ext}`;
      downloadTextFile(filename, content, meta.mime);
      setPopover(null);
      onNotify(`Export ${filename} téléchargé.`);
    },
    [onNotify, project, slug]
  );

  const openV2Drawer = useCallback(() => {
    const code = exportProjectToSysMLv2(project, workspace.parametricConstraints);
    setV2Draft(code);
    setShowV2Drawer(true);
    setPopover(null);
  }, [project, workspace.parametricConstraints]);

  const applyV2Draft = useCallback(() => {
    const parsed = parseSysMLv2Text(v2Draft);
    if (parsed.bddBlocks.length === 0 && parsed.requirements.length === 0) {
      onNotify('Aucun bloc ni exigence SysML v2 détecté dans le script.');
      return;
    }
    onUpdateProject((p) => ({
      ...p,
      updatedAt: new Date().toISOString(),
      bddBlocks: parsed.bddBlocks.length > 0 ? parsed.bddBlocks : p.bddBlocks,
      requirements: parsed.requirements.length > 0 ? parsed.requirements : p.requirements,
    }));
    onNotify(
      `SysML v2 importé : ${parsed.bddBlocks.length} bloc(s), ${parsed.requirements.length} exigence(s).`
    );
    setShowV2Drawer(false);
  }, [onNotify, onUpdateProject, v2Draft]);

  const handleQuickCreateFromLab = useCallback(
    (kind: SysmlDiagramTab) => {
      setView(kind);
      const firstTool = PALETTE_NODES[kind]?.[0];
      if (firstTool) handleAddPaletteTool(firstTool);
    },
    [handleAddPaletteTool]
  );

  const handleOpenFromLab = useCallback((target: SysmlStudioView, focusNodeId?: string) => {
    setView(target === 'lab' ? 'home' : target);
    if (focusNodeId) {
      window.setTimeout(() => canvasRef.current?.focusNode(focusNodeId), 120);
    }
  }, []);

  const canUndo = useSysMLStore.temporal.getState().pastStates.length > 0;
  const canRedo = useSysMLStore.temporal.getState().futureStates.length > 0;

  const badgeCount = (tab: SysmlSubView): number | null => {
    switch (tab) {
      case 'req': return project.requirements.length + workspace.testCases.length;
      case 'bdd': return project.bddBlocks.length + workspace.bddExtraNodes.length;
      case 'ibd': return project.ibd.parts.length;
      case 'par': return workspace.parametricConstraints.length;
      case 'stm': return workspace.extended.stm.nodes.length;
      case 'seq': return workspace.extended.seq.lifelines.length;
      case 'uc': return workspace.extended.uc.nodes.length;
      case 'act': return workspace.extended.act.nodes.length;
      default: return null;
    }
  };

  const showThreePane = isDiagramTab(view);

  return (
    <div className="sysml-workbench-shell sysml-lucid-canvas relative flex h-full w-full flex-col overflow-hidden bg-[#040812] text-slate-100" style={pageBackground('/backgrounds/bg-sysml.jpg')}>
      <WorkspaceCommandHeader
        kind="sysml"
        Icon={Shapes}
        index="02"
        eyebrow="FORMAL SYSTEMS MODELING · OMG SYSML v1.6 / v2"
        title={project.name || 'Modèle sans titre'}
        description="Atelier de modélisation · exigences, structure, interfaces et comportements"
        status="ÉDITION ACTIVE"
        metrics={[
          { label: 'Exigences', value: project.requirements.length },
          { label: 'Blocs', value: project.bddBlocks.length },
          { label: 'Parts', value: project.ibd.parts.length },
        ]}
      >
        <button type="button" onClick={handleSyncIsoNonDestructive} className="eng-action eng-action--sysml-secondary">
          <RefreshCw aria-hidden="true" /> Sync ISO 3952
        </button>
        <button type="button" onClick={() => handleQuickCreateFromLab('req')} className="eng-action eng-action--sysml-primary">
          <FilePlus2 aria-hidden="true" /> Exigence
        </button>
        <button type="button" onClick={onOpenQcAudit} className="eng-action eng-action--sysml-quiet">
          <CheckCircle2 aria-hidden="true" /> Audit
        </button>
      </WorkspaceCommandHeader>
      {/* ── Modeling navigation and operation toolbar ────── */}
      <header className="z-30 flex min-h-[44px] flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#060c18]/98 px-2.5 py-1">
        {/* Diagram Tabs */}
        <nav className="flex items-center gap-0.5 overflow-x-auto" aria-label="Diagrammes SysML">
          {NAV_TABS.map((t) => {
            const active = view === t.id;
            const cnt = badgeCount(t.id);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setView(t.id);
                  setPopover(null);
                  if (t.id === 'req') onOpenWorkshop('sysml-req');
                  else if (t.id === 'bdd') onOpenWorkshop('sysml-bdd');
                  else if (t.id === 'ibd') onOpenWorkshop('sysml-ibd');
                }}
                className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 font-mono text-[10.5px] font-bold transition cursor-pointer ${
                  active
                    ? 'bg-white/10 text-white ring-1 ring-inset ring-cyan-400/45'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                }`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: active ? t.accent : 'rgba(148,163,184,0.35)' }}
                />
                {t.label}
                {cnt !== null && cnt > 0 && (
                  <span className="rounded bg-white/10 px-1 text-[8.5px] font-normal tabular-nums text-slate-200">
                    {cnt}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Compact Tool Controls */}
        <div className="flex flex-wrap items-center gap-1">
          {/* Zundo Undo / Redo */}
          <div className="inline-flex items-center rounded-md border border-white/10 bg-black/30">
            <button
              type="button"
              disabled={!canUndo}
              onClick={() => useSysMLStore.temporal.getState().undo()}
              title="Annuler (Ctrl+Z)"
              className="flex h-7 w-7 items-center justify-center text-slate-300 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={() => useSysMLStore.temporal.getState().redo()}
              title="Rétablir (Ctrl+Y)"
              className="flex h-7 w-7 items-center justify-center border-l border-white/10 text-slate-300 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {showThreePane && (
            <>
              <button
                type="button"
                onClick={handleElkAutoLayout}
                disabled={isLayoutRunning}
                title="Auto-Layout hiérarchique ELK.js"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 font-mono text-[10px] font-semibold text-slate-200 hover:border-cyan-400/45 hover:bg-cyan-500/12 cursor-pointer"
              >
                {isLayoutRunning ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <LayoutGrid className="h-3 w-3 text-[#00F5D4]" />
                )}
                <span className="hidden xl:inline">Auto-Layout</span>
              </button>

              <button
                type="button"
                onClick={handleExportSvg}
                title="Exporter ce diagramme en SVG cadré SysML"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 font-mono text-[10px] font-semibold text-slate-200 hover:border-cyan-400/45 hover:bg-white/10 cursor-pointer"
              >
                SVG
              </button>

              <button
                type="button"
                onClick={handleExport4kPng}
                disabled={isExporting4k}
                title="Exporter ce diagramme en PNG 4K (3840×2160)"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 font-mono text-[10px] font-semibold text-slate-200 hover:border-cyan-400/45 hover:bg-white/10 cursor-pointer"
              >
                {isExporting4k ? <Loader2 className="h-3 w-3 animate-spin" /> : <ImageDown className="h-3 w-3 text-cyan-300" />}
                4K
              </button>
            </>
          )}

          {/* Non-destructive ISO 3952 Sync */}
          <button
            type="button"
            onClick={handleSyncIsoNonDestructive}
            title="Synchroniser les solides & liaisons ISO 3952 → BDD/IBD sans écraser vos exigences"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-[#00F5D4]/35 bg-[#00F5D4]/10 px-2 font-mono text-[10px] font-semibold text-[#00F5D4] hover:bg-[#00F5D4]/20 cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            <span className="hidden lg:inline">Sync ISO</span>
          </button>

          {/* Gabarits / Reset (Optional demos live ONLY here — Zero Forced Demo!) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setPopover((p) => (p === 'templates' ? null : 'templates'))}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 font-mono text-[10px] font-semibold text-slate-200 hover:bg-white/10 cursor-pointer"
            >
              <Shapes className="h-3 w-3 text-amber-300" />
              <span className="hidden md:inline">Gabarits / Reset</span>
              <ChevronDown className="h-2.5 w-2.5 opacity-60" />
            </button>
            {popover === 'templates' && (
              <div className="absolute right-0 top-8 z-50 w-72 rounded-xl border border-white/15 bg-[#070f20] p-2 shadow-2xl">
                <button
                  type="button"
                  onClick={handleResetBlankModel}
                  className="flex w-full items-center gap-2 rounded-lg border border-cyan-400/35 bg-cyan-500/12 px-2.5 py-2 text-left text-xs font-bold text-cyan-100 hover:bg-cyan-500/22 cursor-pointer"
                >
                  <FilePlus2 className="h-4 w-4 text-[#00F5D4]" />
                  <div>
                    <div>+ Nouveau Modèle Vierge</div>
                    <div className="text-[9.5px] font-normal opacity-75">Vide tous les diagrammes (zéro démo)</div>
                  </div>
                </button>
                <div className="mt-2 border-t border-white/10 pt-2">
                  <div className="px-1 pb-1 font-mono text-[9px] font-bold uppercase text-slate-400">
                    Modèles industriels optionnels
                  </div>
                  <div className="max-h-52 space-y-1 overflow-y-auto">
                    {SYSML_SEED_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleLoadSeedTemplate(tpl)}
                        className="w-full rounded-lg border border-transparent px-2.5 py-1.5 text-left hover:border-white/10 hover:bg-white/[0.05] cursor-pointer"
                      >
                        <div className="text-[11px] font-semibold text-white">{tpl.name}</div>
                        <div className="truncate text-[9.5px] text-slate-400">
                          {tpl.requirements.length} REQ · {tpl.bddBlocks.length} BDD · {tpl.ibd.parts.length} IBD
                        </div>
                      </button>
                    ))}
                    {SYSML_INDUSTRIAL_TEMPLATES.map((itpl) => (
                      <button
                        key={itpl.id}
                        type="button"
                        onClick={() => {
                          setV2Draft(itpl.sysmlV2Source);
                          setShowV2Drawer(true);
                          setPopover(null);
                          onNotify(`Gabarit SysML v2 « ${itpl.name} » ouvert dans l’éditeur.`);
                        }}
                        className="w-full rounded-lg border border-transparent px-2.5 py-1.5 text-left hover:border-violet-400/25 hover:bg-violet-500/10 cursor-pointer"
                      >
                        <div className="text-[11px] font-semibold text-violet-200">v2 · {itpl.name}</div>
                        <div className="truncate text-[9.5px] text-slate-400">{itpl.domain}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Export Menu (XMI 2.5.1, SysML v2, SVG, 4K PNG, Mermaid, PlantUML, JSON, MD) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setPopover((p) => (p === 'export' ? null : 'export'))}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 font-mono text-[10px] font-semibold text-slate-200 hover:bg-white/10 cursor-pointer"
            >
              <Download className="h-3 w-3 text-emerald-300" />
              <span className="hidden md:inline">Export</span>
              <ChevronDown className="h-2.5 w-2.5 opacity-60" />
            </button>
            {popover === 'export' && (
              <div className="absolute right-0 top-8 z-50 w-60 rounded-xl border border-white/15 bg-[#070f20] p-1.5 text-xs shadow-2xl">
                <button
                  type="button"
                  onClick={handleExportXmi25}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left font-semibold text-[#00F5D4] hover:bg-white/10 cursor-pointer"
                >
                  <span>OMG XMI 2.5.1 / SysML</span>
                  <span className="font-mono text-[9.5px] opacity-75">.xmi</span>
                </button>
                <button
                  type="button"
                  onClick={openV2Drawer}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10 cursor-pointer"
                >
                  <span>Éditeur / Export SysML v2</span>
                  <span className="font-mono text-[9.5px] opacity-60">.sysml</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportSvg}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10 cursor-pointer"
                >
                  <span>Image vectorielle cadrée</span>
                  <span className="font-mono text-[9.5px] opacity-60">.svg</span>
                </button>
                <button
                  type="button"
                  onClick={handleExport4kPng}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10 cursor-pointer"
                >
                  <span>PNG Ultra-HD 4K</span>
                  <span className="font-mono text-[9.5px] opacity-60">3840×2160</span>
                </button>
                <div className="my-1 border-t border-white/10" />
                {(
                  [
                    ['mermaid', 'Mermaid', '.mmd'],
                    ['plantuml', 'PlantUML', '.puml'],
                    ['json', 'Modèle JSON complet', '.json'],
                    ['markdown', 'Dossier Markdown', '.md'],
                  ] as const
                ).map(([fmt, label, ext]) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => handleExportUnified(fmt)}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <span>{label}</span>
                    <span className="font-mono text-[9.5px] opacity-55">{ext}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* SysML v2 drawer shortcut */}
          <button
            type="button"
            onClick={openV2Drawer}
            title="Code SysML v2 textuel bidirectionnel"
            className="hidden h-7 items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 font-mono text-[10px] text-violet-200 hover:bg-violet-500/15 xl:inline-flex cursor-pointer"
          >
            <Code2 className="h-3 w-3" /> v2
          </button>

          {/* QC Coherence Pill */}
          <button
            type="button"
            onClick={onOpenQcAudit}
            title="Cohérence globale SysML (Agent 4)"
            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 font-mono text-[10px] font-bold tabular-nums cursor-pointer ${
              audit.score >= 80
                ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-300'
                : 'border-amber-400/40 bg-amber-500/12 text-amber-300'
            }`}
          >
            <GitBranch className="h-3 w-3" />
            {audit.score}/100
          </button>

          {/* Quick Contextual IA Generation Bar toggle */}
          {showThreePane && (
            <button
              type="button"
              onClick={() => setShowAiQuickBar((v) => !v)}
              title="Barre de génération IA contextuelle sur le diagramme actif"
              className={`inline-flex h-7 items-center gap-1 rounded-md px-2 font-mono text-[10px] font-bold transition cursor-pointer ${
                showAiQuickBar
                  ? 'bg-[#00F5D4] text-slate-950'
                  : 'border border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              IA
            </button>
          )}

          {/* Light / Dark Canvas theme */}
          <button
            type="button"
            onClick={() => setLightMode(!lightMode)}
            title={lightMode ? 'Mode sombre cockpit' : 'Mode clair impression / dossier'}
            className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10 cursor-pointer"
          >
            {lightMode ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>

      {/* ── Contextual Gemini Studio IA Quick Generation Bar ────── */}
      {showAiQuickBar && isDiagramTab(view) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!aiQuickPrompt.trim()) return;
            const meta = SYSML_DIAGRAM_META[view];
            const scoped = `[Diagramme actif uniquement: ${meta.shortLabel} / ${meta.keyword}] ${aiQuickPrompt.trim()}`;
            void handleSendCopilot(scoped);
            setAiQuickPrompt('');
            setCopilotDrawerOpen(true);
          }}
          className="z-20 flex items-center gap-2 border-b border-cyan-400/30 bg-[#061524] px-3 py-1.5"
        >
          <Bot className="h-4 w-4 shrink-0 text-[#00F5D4]" />
          <span className="shrink-0 rounded bg-[#00F5D4]/15 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-[#00F5D4]">
            {SYSML_DIAGRAM_META[view].shortLabel}
          </span>
          <input
            value={aiQuickPrompt}
            onChange={(e) => setAiQuickPrompt(e.target.value)}
            placeholder={`Générer / compléter uniquement ${SYSML_DIAGRAM_META[view].shortLabel} (ex: « ajoute 3 exigences de sécurité » ou « modélise les états veille/actif/défaut »)…`}
            className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-slate-400"
          />
          <button
            type="submit"
            disabled={copilotLoading || !aiQuickPrompt.trim()}
            className="inline-flex h-7 items-center gap-1 rounded-md bg-[#00F5D4] px-2.5 text-[11px] font-bold text-slate-950 hover:brightness-110 disabled:opacity-40 cursor-pointer"
          >
            {copilotLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
            Générer
          </button>
          <button
            type="button"
            onClick={() => setCopilotDrawerOpen(true)}
            className="rounded-md border border-white/15 px-2 py-1 font-mono text-[9.5px] text-slate-300 hover:bg-white/10 cursor-pointer"
          >
            Historique ({turns.length})
          </button>
          <button
            type="button"
            onClick={() => setShowAiQuickBar(false)}
            className="p-1 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </form>
      )}

      {/* ── MAIN WORKSPACE BODY (3-Pane Cockpit or Full View) ───── */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {view === 'home' && (
          <div className="h-full w-full">
            <SysMLLabOverview
              project={project}
              analysis={analysis}
              workspace={workspace}
              onOpenView={handleOpenFromLab}
              onQuickCreate={handleQuickCreateFromLab}
              onSyncIso={handleSyncIsoNonDestructive}
              onResetBlank={handleResetBlankModel}
              onAutoRepair={handleAutoRepair}
            />
          </div>
        )}

        {view === 'matrix' && (
          <div className="h-full w-full">
            <SysMLTraceMatrix
              project={project}
              matrixLinks={workspace.matrixLinks}
              onToggleMatrixCell={toggleMatrixCell}
              onUpdateProject={onUpdateProject}
              onAutoRepair={handleAutoRepair}
              onAddRequirement={() => handleQuickCreateFromLab('req')}
              onNotify={onNotify}
            />
          </div>
        )}

        {view === 'copilot' && (
          <div className="h-full w-full overflow-hidden">
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-xs text-slate-400">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Chargement Studio IA…
                </div>
              }
            >
              <SysMLGuidedStudioPanel
                project={project}
                extended={workspace.extended}
                brief={brief}
                onBriefChange={(next) => {
                  setBrief(next);
                  saveProjectBrief(project.id, next);
                }}
                stage={stage}
                onStageChange={setStage}
                mode={copilotMode}
                onModeChange={setCopilotMode}
                turns={turns}
                loading={copilotLoading}
                versions={versions}
                activity={activity}
                onSend={handleSendCopilot}
                onCancel={() => {
                  abortRef.current?.abort();
                  setCopilotLoading(false);
                }}
                onClearHistory={() => {
                  setTurns([]);
                  saveCopilotHistory(project.id, []);
                }}
                onApproveAndApply={handleApproveOp}
                onRejectOp={handleRejectOp}
                onApplyAllPending={handleApplyAllPending}
                onCreateManualSnapshot={(lbl) => pushManualSnapshot(lbl, 'manual')}
                onRollbackSnapshot={handleRollbackSnapshot}
                onUndoLastApply={() => {
                  if (!lastUndoSnap) return;
                  onUpdateProject((p) => ({
                    ...p,
                    requirements: structuredClone(lastUndoSnap.requirements),
                    bddBlocks: structuredClone(lastUndoSnap.bddBlocks),
                    bddRelations: structuredClone(lastUndoSnap.bddRelations),
                    ibd: structuredClone(lastUndoSnap.ibd),
                  }));
                  updateWorkspace((w) => ({
                    ...w,
                    extended: structuredClone(lastUndoSnap.extended),
                  }));
                  setLastUndoSnap(null);
                  onNotify('Dernière application IA annulée.');
                }}
                onOpenDiagram={(d: SupportedSysmlDiagramId) => setView(d)}
                onOpenQcAudit={onOpenQcAudit}
                onNotify={onNotify}
              />
            </Suspense>
          </div>
        )}

        {/* ── 3-PANE COCKPIT FOR ALL 8 DIAGRAMS (REQ/BDD/IBD/PAR/STM/SEQ/UC/ACT) ── */}
        {isDiagramTab(view) && (
          <>
            {/* Left Panel (260px): Dynamic Contextual SysML Palette */}
            {leftPaletteOpen ? (
              <SysMLLeftPalette
                diagram={view}
                activeEdgeTool={activeEdgeTool}
                hasSelectedIbdPart={
                  view === 'ibd' && selection.diagram === 'ibd' && selection.kind === 'node'
                }
                lightMode={lightMode}
                onSelectEdgeTool={(edgeType) => setActiveEdgeTool(view, edgeType)}
                onAddNode={handleAddPaletteTool}
                onAddIbdPort={handleAddIbdPortTool}
                onCollapse={() => setLeftPaletteOpen(false)}
              />
            ) : (
              <button
                type="button"
                onClick={() => setLeftPaletteOpen(true)}
                title="Ouvrir la palette SysML"
                className="absolute left-3 top-14 z-20 inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#070f20]/95 px-2 py-1.5 font-mono text-[10px] text-slate-200 shadow-lg hover:border-cyan-400/50 cursor-pointer"
              >
                <PanelLeftOpen className="h-3.5 w-3.5 text-[#00F5D4]" /> Palette
              </button>
            )}

            {/* Center Panel (Fluid): Active Interactive Diagram Canvas */}
            <main className="relative min-w-0 flex-1 overflow-hidden">
              {isFlowTab(view) && (
                <SysMLStudioCanvas
                  ref={canvasRef}
                  diagram={view}
                  project={project}
                  analysis={analysis}
                  workspace={workspace}
                  activeEdgeTool={activeEdgeTool}
                  selection={selection}
                  lightMode={lightMode}
                  onUpdateProject={onUpdateProject}
                  onUpdateWorkspace={(fn) => updateWorkspace(fn)}
                  onSelect={setSelection}
                  onAddToolAt={handleAddPaletteTool}
                  onSyncIso={handleSyncIsoNonDestructive}
                  onNotify={onNotify}
                />
              )}

              {view === 'seq' && (
                <div ref={seqHostRef} className="h-full w-full">
                  <SysMLSeqCanvas
                    frameTitle={workspace.frameTitle || project.name || 'Nouveau Système'}
                    seq={workspace.extended.seq}
                    activeMessageKind={
                      (['sync', 'async', 'reply', 'self'].includes(activeEdgeTool)
                        ? activeEdgeTool
                        : 'sync') as SeqMessageKind
                    }
                    selection={selection}
                    lightMode={lightMode}
                    onChangeSeq={(updater) =>
                      updateWorkspace((w) => ({
                        ...w,
                        extended: { ...w.extended, seq: updater(w.extended.seq) },
                      }))
                    }
                    onSelect={setSelection}
                    onDropPaletteTool={(t: PaletteNodeTool) => handleAddPaletteTool(t)}
                    onNotify={onNotify}
                    containerRef={seqHostRef}
                  />
                </div>
              )}

              {view === 'par' && (
                <div ref={parHostRef} className="relative h-full w-full">
                  {workspace.parametricConstraints.length === 0 ? (
                    <div className="flex h-full items-center justify-center bg-[#040812] p-6">
                      <div className="max-w-md rounded-2xl border border-dashed border-white/15 bg-[#070e1d]/85 p-6 text-center">
                        <div className="font-mono text-[10.5px] font-bold uppercase tracking-widest text-violet-300">
                          par [constraintBlock] — Canvas Vierge
                        </div>
                        <p className="mt-1.5 text-xs text-slate-400">
                          Aucune équation chargée par défaut. Ajoutez un bloc de contrainte mathjs ou chargez les 3 équations de référence SI.
                        </p>
                        <div className="mt-4 flex flex-wrap justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleQuickCreateFromLab('par')}
                            className="inline-flex items-center gap-1 rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-400 cursor-pointer"
                          >
                            + Nouvelle équation
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              updateWorkspace((w: SysMLProjectWorkspaceData) => ({
                                ...w,
                                parametricConstraints: structuredClone(DEFAULT_PARAMETRIC_CONSTRAINTS),
                              }));
                              onNotify('3 équations SI de référence chargées.');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10 cursor-pointer"
                          >
                            <Wand2 className="h-3.5 w-3.5 text-[#00F5D4]" /> Gabarit SI (3 éq.)
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <SysMLParametricCanvas
                      project={project}
                      analysis={analysis}
                      constraints={workspace.parametricConstraints}
                      onChangeConstraints={(next) =>
                        updateWorkspace((w) => ({ ...w, parametricConstraints: next }))
                      }
                      lightMode={lightMode}
                    />
                  )}
                </div>
              )}
            </main>

            {/* Right Panel (320px): Universal Inspector & Live Parametric Simulator */}
            {rightInspectorOpen ? (
              <SysMLRightInspector
                diagram={view}
                project={project}
                analysis={analysis}
                workspace={workspace}
                selection={selection}
                lightMode={lightMode}
                onUpdateProject={onUpdateProject}
                onUpdateWorkspace={(fn) => updateWorkspace(fn)}
                onClearSelection={() => setSelection({ diagram: view, kind: 'none', id: null })}
                onDeleteSelected={handleDeleteSelected}
                onCollapse={() => setRightInspectorOpen(false)}
                onNotify={onNotify}
              />
            ) : (
              <button
                type="button"
                onClick={() => setRightInspectorOpen(true)}
                title="Ouvrir l’inspecteur universel"
                className="absolute right-3 top-14 z-20 inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#070f20]/95 px-2 py-1.5 font-mono text-[10px] text-slate-200 shadow-lg hover:border-cyan-400/50 cursor-pointer"
              >
                <PanelRightOpen className="h-3.5 w-3.5 text-[#00F5D4]" /> Inspecteur
              </button>
            )}
          </>
        )}
      </div>
      <footer className="sysml-command-statusbar" aria-live="polite">
        <span><strong>{view.toUpperCase()}</strong> · {selection.kind === 'none' ? 'Aucun élément sélectionné' : `${selection.kind} · ${selection.id ?? 'élément actif'}`}</span>
        <span>{project.requirements.length} exigences · {project.bddBlocks.length} blocs · Ctrl+Z annuler</span>
      </footer>

      {/* ── Bidirectional SysML v2 Textual Notation Drawer ─────── */}
      {showV2Drawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-xl flex-col border-l border-white/15 bg-[#060c18] text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div>
                <div className="font-mono text-xs font-bold text-violet-300">
                  SYSML v2 · Notation textuelle bidirectionnelle (.sysml)
                </div>
                <div className="text-[10.5px] text-slate-400">
                  Éditez, exportez ou ré-importez des part def &amp; requirement def.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowV2Drawer(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              value={v2Draft}
              onChange={(e) => setV2Draft(e.target.value)}
              spellCheck={false}
              className="min-h-0 flex-1 resize-none bg-[#040812] p-4 font-mono text-xs leading-relaxed text-cyan-100 outline-none"
            />
            <div className="flex items-center justify-between border-t border-white/10 px-4 py-3">
              <button
                type="button"
                onClick={() => {
                  downloadTextFile(`${slug}.sysml`, v2Draft, 'text/plain;charset=utf-8');
                  onNotify(`${slug}.sysml téléchargé.`);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold hover:bg-white/10 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Télécharger .sysml
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowV2Drawer(false)}
                  className="rounded-lg px-3 py-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Fermer
                </button>
                <button
                  type="button"
                  onClick={applyV2Draft}
                  className="rounded-lg bg-violet-500 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-violet-400 cursor-pointer"
                >
                  Appliquer au modèle
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Slide-Over Copilot Gemini Approval Drawer ───────────── */}
      <SysMLCopilotDrawer
        open={copilotDrawerOpen}
        onClose={() => setCopilotDrawerOpen(false)}
        activeDiagram={isDiagramTab(view) ? view : 'bdd'}
        stage={stage}
        onStageChange={setStage}
        mode={copilotMode}
        onModeChange={setCopilotMode}
        turns={turns}
        loading={copilotLoading}
        onSend={handleSendCopilot}
        onCancel={() => {
          abortRef.current?.abort();
          setCopilotLoading(false);
        }}
        onClearHistory={() => {
          setTurns([]);
          saveCopilotHistory(project.id, []);
        }}
        onApproveAndApply={handleApproveOp}
        onRejectOp={handleRejectOp}
        onApplyAllPending={handleApplyAllPending}
        onUndoLastApply={() => {
          if (!lastUndoSnap) return;
          onUpdateProject((p) => ({
            ...p,
            requirements: structuredClone(lastUndoSnap.requirements),
            bddBlocks: structuredClone(lastUndoSnap.bddBlocks),
            bddRelations: structuredClone(lastUndoSnap.bddRelations),
            ibd: structuredClone(lastUndoSnap.ibd),
          }));
          updateWorkspace((w) => ({
            ...w,
            extended: structuredClone(lastUndoSnap.extended),
          }));
          setLastUndoSnap(null);
          onNotify('Annulation IA effectuée.');
        }}
        canUndo={Boolean(lastUndoSnap)}
      />
    </div>
  );
};

// Re-export blank helper for external diagnostics/tests if needed
export { createEmptyExtendedSysml };
