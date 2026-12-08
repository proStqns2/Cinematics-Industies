/**
 * ============================================================================
 * SI-STUDIO — SYSML v1.6 STUDIO HUB (CANVAS-FIRST REFORM)
 * Développement de RYAD YAZIDI
 *
 * Single 44px slim toolbar directly above full-bleed interactive diagrams:
 *  - REQ · BDD · IBD : unified `@xyflow/react` v13 canvas with drag-to-connect,
 *    snap-grid, MiniMap, hierarchical Auto-Layout & contextual inspector.
 *  - STM · SEQ · UC · ACT : interactive behavioral editors (`SysMLFullDiagramStudio`).
 *  - Matrice : 1-click clickable REQ × BDD `<<satisfy>>` matrix.
 *  - Menus regroupés : Export (.xmi OMG 2.5.1, .svg, .mmd, .puml, .json, .md),
 *    QC Audit & Auto-réparation 1 clic, Modèles industriels, Copilot Gemini.
 * ========================================================================== */

import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  Code2,
  Copy,
  Database,
  Download,
  GitBranch,
  LayoutGrid,
  Link2,
  Loader2,
  Moon,
  MoreHorizontal,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Shapes,
  Sigma,
  Sparkles,
  Sun,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type { MechaProject, SysMLBddBlock, WorkshopId } from '../types/mecha';
import { computeMechanicalAnalysis } from '../utils/mechanicalCalc';
import {
  DEFAULT_PARAMETRIC_CONSTRAINTS,
  SYSML_INDUSTRIAL_TEMPLATES,
  type SysMLParametricConstraint,
} from '../resources/sysml-templates';
import {
  exportProjectToSysMLv2,
  parseSysMLv2Text,
} from '../engines/sysml/sysmlV2Engine';
import { SysMLParametricCanvas } from '../engines/sysml/SysMLParametricCanvas';
import {
  computeSysmlDashboardMetrics,
  exportUnifiedSysml,
  syncIsoMechanismIntoSysml,
  type SysmlExportFormat,
} from './sysmlModelAdapter';
import {
  applySysmlSeed,
  SYSML_SEED_TEMPLATES,
  type SysmlSeedTemplate,
} from './sysmlDefaultSeeds';
import { loadExtendedSysml, saveExtendedSysml } from './sysmlExtendedTypes';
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
import { serializeProjectToXmi25 } from '../core/store/siProjectSchema';
import {
  SysMLUnifiedCanvas,
  type SysMLUnifiedCanvasHandle,
} from '../engines/sysml/SysMLUnifiedCanvas';
import { SysMLTraceMatrix } from '../engines/sysml/SysMLTraceMatrix';
import {
  autoLayoutBddBlocks,
  autoLayoutIbdParts,
  autoLayoutRequirements,
  autoLayoutWithElk,
  exportSysmlDiagramSvg,
  type CoreSysmlDiagramMode,
} from '../engines/sysml/sysmlLayoutEngine';

const SysMLFullDiagramStudio = lazy(() =>
  import('./SysMLFullDiagramStudio').then((m) => ({ default: m.SysMLFullDiagramStudio }))
);
const SysMLGuidedStudioPanel = lazy(() =>
  import('./copilot/SysMLGuidedStudioPanel').then((m) => ({ default: m.SysMLGuidedStudioPanel }))
);
const SysMLHomeWorkshop = lazy(() =>
  import('./SysMLHomeWorkshop').then((m) => ({ default: m.SysMLHomeWorkshop }))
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

type ActivePopover = 'qc' | 'export' | 'more' | 'share' | null;

interface LucidShapeItem {
  id: string;
  group: 'Standard' | 'SysML / UML';
  label: string;
  glyph: string;
  stereotype?: SysMLBddBlock['stereotype'];
  kind: 'bdd' | 'req' | 'ibd' | 'par';
}

const LUCID_SYSML_SHAPES: LucidShapeItem[] = [
  { id: 'sh-block', group: 'Standard', label: 'Bloc «mechanical»', glyph: '▭', stereotype: 'mechanical', kind: 'bdd' },
  { id: 'sh-sys', group: 'Standard', label: 'Système', glyph: '▣', stereotype: 'system', kind: 'bdd' },
  { id: 'sh-req', group: 'Standard', label: 'Exigence REQ', glyph: '▤', kind: 'req' },
  { id: 'sh-par', group: 'Standard', label: 'Équation PAR', glyph: 'Σ', kind: 'par' },
  { id: 'sh-part', group: 'Standard', label: 'Sous-bloc IBD', glyph: '⊞', kind: 'ibd' },
  { id: 'sh-sub', group: 'SysML / UML', label: '«subsystem»', glyph: '◫', stereotype: 'subsystem', kind: 'bdd' },
  { id: 'sh-act', group: 'SysML / UML', label: '«actuator»', glyph: '⚡', stereotype: 'actuator', kind: 'bdd' },
  { id: 'sh-sen', group: 'SysML / UML', label: '«sensor»', glyph: '◎', stereotype: 'sensor', kind: 'bdd' },
  { id: 'sh-ctl', group: 'SysML / UML', label: '«controller»', glyph: '◈', stereotype: 'controller', kind: 'bdd' },
  { id: 'sh-pwr', group: 'SysML / UML', label: '«power»', glyph: '⬡', stereotype: 'power', kind: 'bdd' },
];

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
 * Deterministic instant local auto-repair (zero network latency):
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

  // Ensure a root system block exists when there are blocks or requirements
  let rootBlock =
    next.bddBlocks.find((b) => b.stereotype === 'system') ?? next.bddBlocks[0] ?? null;

  if (!rootBlock && next.requirements.length > 0) {
    rootBlock = {
      id: 'BLK-SYS',
      name: next.name || 'Système',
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
        // Best keyword match among non-root blocks, otherwise root system block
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

  // Clean dangling relations & connectors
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

export const SysMLWorkspaceHub: React.FC<SysMLWorkspaceHubProps> = ({
  activeWorkshop,
  project,
  selectedSolidId,
  onSelectSolid,
  onUpdateProject,
  onOpenWorkshop,
  onOpenQcAudit,
  onNotify,
}) => {
  const canvasRef = useRef<SysMLUnifiedCanvasHandle>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);

  // Canvas-first: clicking top-level "SysML" lands directly on interactive BDD canvas (not a wall of text)
  const [overlayView, setOverlayView] = useState<'none' | 'matrix' | 'par' | 'copilot' | 'overview'>('none');
  const [lastDiagram, setLastDiagram] = useState<'req' | 'bdd' | 'ibd' | 'stm' | 'seq' | 'uc' | 'act'>('bdd');
  const [openPopover, setOpenPopover] = useState<ActivePopover>(null);
  const [seedApplyMode, setSeedApplyMode] = useState<'replace' | 'merge'>('replace');

  // V13 SysML v2 + Lucidchart Shapes drawer + PAR constraints + Light/Dark canvas toggle
  const [shapesOpen, setShapesOpen] = useState(false);
  const [shapeQuery, setShapeQuery] = useState('');
  const [lightCanvas, setLightCanvas] = useState(false);
  const [v2DrawerOpen, setV2DrawerOpen] = useState(false);
  const [elkBusy, setElkBusy] = useState(false);
  const [parConstraints, setParConstraints] = useState<SysMLParametricConstraint[]>(() =>
    DEFAULT_PARAMETRIC_CONSTRAINTS.map((c) => ({ ...c, parameters: c.parameters.map((p) => ({ ...p })) }))
  );
  const [v2Draft, setV2Draft] = useState<string>(() =>
    exportProjectToSysMLv2(project, DEFAULT_PARAMETRIC_CONSTRAINTS)
  );
  const mechAnalysis = useMemo(() => computeMechanicalAnalysis(project), [project]);

  // Copilot Gemini drawer & history state (preserved 100%)
  const [copilotDrawerOpen, setCopilotDrawerOpen] = useState(false);
  const [copilotStage, setCopilotStage] = useState<SysmlWorkflowStage>('stage1_definition');
  const [copilotMode, setCopilotMode] = useState<SysmlCopilotMode>('guided');
  const [copilotTurns, setCopilotTurns] = useState<CopilotChatTurn[]>(() =>
    loadCopilotHistory(project.id)
  );
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [versions, setVersions] = useState<SysmlVersionSnapshot[]>(() =>
    loadSysmlVersions(project.id)
  );
  const [activity, setActivity] = useState<SysmlActivityEvent[]>(() =>
    loadSysmlActivity(project.id)
  );
  const [brief, setBrief] = useState<StructuredProjectBrief>(() => loadProjectBrief(project));
  const [extRevision, setExtRevision] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setCopilotTurns(loadCopilotHistory(project.id));
    setVersions(loadSysmlVersions(project.id));
    setActivity(loadSysmlActivity(project.id));
    setBrief(loadProjectBrief(project));
  }, [project.id]);

  // Close dropdown popovers on outside click / Escape
  useEffect(() => {
    if (!openPopover) return;
    const onDown = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPopover(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openPopover]);

  // Keep `lastDiagram` synced when navigating via TopNav dropdown
  useEffect(() => {
    const map: Partial<Record<WorkshopId, typeof lastDiagram>> = {
      'sysml-req': 'req',
      'sysml-bdd': 'bdd',
      'sysml-ibd': 'ibd',
      'sysml-stm': 'stm',
      'sysml-seq': 'seq',
      'sysml-uc': 'uc',
      'sysml-act': 'act',
    };
    const d = map[activeWorkshop];
    if (d) {
      setLastDiagram(d);
      setOverlayView('none');
    }
  }, [activeWorkshop]);

  const currentView: SysmlSubView =
    overlayView === 'matrix'
      ? 'matrix'
      : overlayView === 'par'
        ? 'par'
        : overlayView === 'copilot'
          ? 'copilot'
          : overlayView === 'overview'
            ? 'home'
            : activeWorkshop === 'sysml-req'
            ? 'req'
            : activeWorkshop === 'sysml-bdd'
              ? 'bdd'
              : activeWorkshop === 'sysml-ibd'
                ? 'ibd'
                : activeWorkshop === 'sysml-stm'
                  ? 'stm'
                  : activeWorkshop === 'sysml-seq'
                    ? 'seq'
                    : activeWorkshop === 'sysml-uc'
                      ? 'uc'
                      : activeWorkshop === 'sysml-act'
                        ? 'act'
                        : lastDiagram;

  const isCoreCanvas = currentView === 'req' || currentView === 'bdd' || currentView === 'ibd';
  const metrics = useMemo(() => computeSysmlDashboardMetrics(project), [project]);
  const audit = useMemo(() => runSysMLQualityAudit(project, false), [project]);
  const extendedBundle = useMemo(
    () => loadExtendedSysml(project),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project.id, extRevision]
  );

  const pendingCopilotOpsCount = useMemo(
    () =>
      copilotTurns.reduce(
        (sum, t) =>
          sum + (t.operations?.filter((o) => o.status === 'pending' && o.supported).length ?? 0),
        0
      ),
    [copilotTurns]
  );

  const pushActivity = useCallback(
    (kind: SysmlActivityEvent['kind'], message: string) => {
      setActivity((prev) => {
        const next: SysmlActivityEvent[] = [
          ...prev,
          {
            id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            timestamp: new Date().toISOString(),
            kind,
            message,
          },
        ].slice(-60);
        saveSysmlActivity(project.id, next);
        return next;
      });
    },
    [project.id]
  );

  const recordSnapshot = useCallback(
    (label: string, source: SysmlVersionSnapshot['source']) => {
      const snap = createSysmlSnapshot(project, loadExtendedSysml(project), label, source);
      setVersions((prev) => {
        const next = [...prev, snap].slice(-20);
        saveSysmlVersions(project.id, next);
        return next;
      });
    },
    [project]
  );

  const selectDiagram = (id: 'req' | 'bdd' | 'ibd' | 'stm' | 'seq' | 'uc' | 'act') => {
    setOverlayView('none');
    setLastDiagram(id);
    setOpenPopover(null);
    onOpenWorkshop(`sysml-${id}` as WorkshopId);
  };

  /* ── Real Core Engineering Actions ── */
  const handleSyncIso = () => {
    const res = syncIsoMechanismIntoSysml(project);
    if (res.addedBlocks === 0 && res.addedParts === 0 && res.addedConnectors === 0) {
      onNotify('Déjà synchronisé avec les solides & liaisons ISO 3952.');
      return;
    }
    recordSnapshot('Avant sync ISO 3952', 'manual');
    const laidOut: MechaProject = {
      ...res.nextProject,
      bddBlocks: autoLayoutBddBlocks(res.nextProject.bddBlocks, res.nextProject.bddRelations),
      ibd: {
        ...res.nextProject.ibd,
        parts: autoLayoutIbdParts(res.nextProject.ibd.parts),
      },
    };
    onUpdateProject(() => laidOut);
    pushActivity(
      'apply',
      `Sync ISO→SysML : +${res.addedBlocks} bloc(s), +${res.addedParts} part(s), +${res.addedConnectors} flux.`
    );
    onNotify(
      `Sync ISO : +${res.addedBlocks} bloc(s) · +${res.addedParts} part(s) · +${res.addedConnectors} flux`
    );
    window.setTimeout(() => canvasRef.current?.fit(), 60);
  };

  const handleAutoRepair = () => {
    recordSnapshot('Avant auto-réparation QC', 'manual');
    const res = runLocalDeterministicSysmlRepair(project);
    onUpdateProject(() => res.nextProject);
    setOpenPopover(null);
    onNotify(
      `Réparé : ${res.linkedReqs} «satisfy» lié(s), +${res.addedBlocks} bloc(s), layout aligné.`
    );
    window.setTimeout(() => canvasRef.current?.fit(), 60);
  };

  const handleApplySeed = (seedId: SysmlSeedTemplate['id'], mode: 'replace' | 'merge' = seedApplyMode) => {
    const tpl = SYSML_SEED_TEMPLATES.find((s) => s.id === seedId);
    if (!tpl) return;
    recordSnapshot(`Avant modèle ${tpl.name}`, 'manual');
    const applied = applySysmlSeed(project, seedId, mode);
    const laidOut: MechaProject = {
      ...applied,
      requirements: autoLayoutRequirements(applied.requirements),
      bddBlocks: autoLayoutBddBlocks(applied.bddBlocks, applied.bddRelations),
      ibd: { ...applied.ibd, parts: autoLayoutIbdParts(applied.ibd.parts) },
    };
    onUpdateProject(() => laidOut);
    setOpenPopover(null);
    onNotify(`Modèle « ${tpl.name} » chargé (${tpl.requirements.length} REQ · ${tpl.bddBlocks.length} BDD).`);
    window.setTimeout(() => canvasRef.current?.fit(), 80);
  };

  const handleClearSysml = () => {
    recordSnapshot('Avant vidage SysML', 'manual');
    onUpdateProject((p) => ({
      ...p,
      updatedAt: new Date().toISOString(),
      requirements: [],
      bddBlocks: [],
      bddRelations: [],
      ibd: { ...p.ibd, parts: [], connectors: [] },
    }));
    setOpenPopover(null);
    onNotify('Modèle SysML vidé (Annuler disponible).');
  };

  const handleExport = (fmt: SysmlExportFormat | 'xmi' | 'svg' | 'sysmlv2') => {
    setOpenPopover(null);
    const slug = (project.id || 'si-studio').replace(/[^a-zA-Z0-9_-]+/g, '-');
    if (fmt === 'sysmlv2') {
      const code = exportProjectToSysMLv2(project, parConstraints);
      downloadTextFile(`${slug}-model.sysml`, code, 'text/plain;charset=utf-8');
      onNotify(`Export OMG SysML v2 (.sysml) téléchargé (${code.length} car.).`);
      return;
    }
    if (fmt === 'xmi') {
      const xml = serializeProjectToXmi25(project);
      downloadTextFile(`${slug}-sysml-v1.6.xmi`, xml, 'application/xml;charset=utf-8');
      onNotify(`Export OMG XMI 2.5.1 téléchargé (${xml.length} octets).`);
      return;
    }
    if (fmt === 'svg') {
      const svgMode: CoreSysmlDiagramMode = isCoreCanvas ? currentView : 'bdd';
      const svg = exportSysmlDiagramSvg(svgMode, project);
      downloadTextFile(`${slug}-${svgMode}.svg`, svg, 'image/svg+xml;charset=utf-8');
      onNotify(`SVG ${svgMode.toUpperCase()} téléchargé.`);
      return;
    }
    const ext = fmt === 'json' ? 'json' : fmt === 'markdown' ? 'md' : fmt === 'mermaid' ? 'mmd' : 'puml';
    const text = exportUnifiedSysml(project, fmt);
    downloadTextFile(`${slug}-sysml.${ext}`, text);
    onNotify(`Export .${ext} téléchargé.`);
  };

  const handleElkLayout = useCallback(async () => {
    if (!isCoreCanvas) return;
    setElkBusy(true);
    try {
      if (currentView === 'bdd') {
        const nodes = project.bddBlocks.map((b) => ({
          id: b.id,
          width: 248,
          height: 92 + b.values.length * 18 + b.operations.length * 16,
        }));
        const edges = project.bddRelations.map((r) => ({ id: r.id, source: r.from, target: r.to }));
        const res = await autoLayoutWithElk(nodes, edges, 'DOWN');
        onUpdateProject((p) => ({
          ...p,
          bddBlocks: p.bddBlocks.map((b) => ({
            ...b,
            pos: res.positions[b.id] ?? b.pos,
          })),
        }));
        onNotify(`Layout orthogonal ELK.js appliqué (${res.durationMs} ms).`);
      } else if (currentView === 'req') {
        const nodes = project.requirements.map((r) => ({ id: r.id, width: 256, height: 112 }));
        const edges = project.requirements
          .filter((r) => r.parentId)
          .map((r) => ({ id: `e-${r.parentId}-${r.id}`, source: r.parentId!, target: r.id }));
        const res = await autoLayoutWithElk(nodes, edges, 'DOWN');
        onUpdateProject((p) => ({
          ...p,
          requirements: p.requirements.map((r) => ({
            ...r,
            pos: res.positions[r.id] ?? r.pos,
          })),
        }));
        onNotify(`Layout ELK.js REQ appliqué (${res.durationMs} ms).`);
      } else if (currentView === 'ibd') {
        const nodes = project.ibd.parts.map((pt) => ({ id: pt.id, width: pt.width || 190, height: pt.height || 92 }));
        const edges = project.ibd.connectors.map((c) => ({ id: c.id, source: c.fromPartId, target: c.toPartId }));
        const res = await autoLayoutWithElk(nodes, edges, 'RIGHT');
        onUpdateProject((p) => ({
          ...p,
          ibd: {
            ...p.ibd,
            parts: p.ibd.parts.map((pt) => {
              const pos = res.positions[pt.id];
              return pos ? { ...pt, x: pos.x, y: pos.y } : pt;
            }),
          },
        }));
        onNotify(`Layout orthogonal ELK.js IBD appliqué (${res.durationMs} ms).`);
      }
      window.setTimeout(() => canvasRef.current?.fit(), 80);
    } finally {
      setElkBusy(false);
    }
  }, [currentView, isCoreCanvas, onNotify, onUpdateProject, project.bddBlocks, project.bddRelations, project.ibd.connectors, project.ibd.parts, project.requirements]);

  const handleInsertShape = (item: LucidShapeItem) => {
    const idx = Date.now().toString(36).slice(-3).toUpperCase();
    if (item.kind === 'req') {
      const id = `REQ-${String(project.requirements.length + 1).padStart(2, '0')}`;
      onUpdateProject((p) => ({
        ...p,
        requirements: [
          ...p.requirements,
          {
            id,
            title: `Exigence ${id}`,
            text: 'Spécifier la performance attendue et son critère mesurable.',
            type: 'Fonctionnelle',
            criterion: 'critere',
            targetValue: 100,
            unit: '%',
            status: 'À vérifier',
            satisfiedBy: [],
            verifiedBy: 'Simulation',
            pos: { x: 80 + (p.requirements.length % 3) * 288, y: 80 + Math.floor(p.requirements.length / 3) * 144 },
          },
        ],
      }));
      setOverlayView('none');
      setLastDiagram('req');
      onOpenWorkshop('sysml-req');
      onNotify(`${id} ajoutée depuis la palette Shapes.`);
      return;
    }
    if (item.kind === 'par') {
      const id = `PAR-${String(parConstraints.length + 1).padStart(2, '0')}`;
      setParConstraints((prev) => [
        ...prev,
        {
          id,
          name: `Contrainte ${id}`,
          outputSymbol: 'y_out',
          expression: 'k * x',
          unit: 'N',
          comparator: '<=',
          targetValue: 500,
          parameters: [
            { symbol: 'k', label: 'Raideur', defaultValue: 18, unit: 'N/mm' },
            { symbol: 'x', label: 'Course', defaultValue: 15, unit: 'mm' },
          ],
        },
      ]);
      setOverlayView('par');
      onNotify(`Équation ${id} ajoutée dans le diagramme PAR.`);
      return;
    }
    if (item.kind === 'ibd') {
      const pid = `P-${idx}`;
      onUpdateProject((p) => ({
        ...p,
        ibd: {
          ...p.ibd,
          parts: [
            ...p.ibd.parts,
            {
              id: pid,
              name: `part_${p.ibd.parts.length + 1}`,
              typeName: 'SousBloc',
              blockId: p.bddBlocks[0]?.id ?? '',
              solidIds: [],
              chain: 'energie',
              chainRole: 'transmettre',
              x: 112 + (p.ibd.parts.length % 3) * 240,
              y: 192,
              width: 184,
              height: 84,
              ports: [
                { id: `${pid}-in`, name: 'in', kind: 'FlowPort', side: 'left', offsetPct: 50, direction: 'in', nature: 'energy' },
                { id: `${pid}-out`, name: 'out', kind: 'FlowPort', side: 'right', offsetPct: 50, direction: 'out', nature: 'energy' },
              ],
            },
          ],
        },
      }));
      setOverlayView('none');
      setLastDiagram('ibd');
      onOpenWorkshop('sysml-ibd');
      onNotify(`Sous-bloc IBD ajouté.`);
      return;
    }
    const stereo = item.stereotype ?? 'mechanical';
    const bid = `BLK-${idx}`;
    onUpdateProject((p) => ({
      ...p,
      bddBlocks: [
        ...p.bddBlocks,
        {
          id: bid,
          name: `${stereo.charAt(0).toUpperCase() + stereo.slice(1)}_${p.bddBlocks.length + 1}`,
          stereotype: stereo,
          solidIds: [],
          values: [{ name: 'param', value: '1', unit: '-' }],
          operations: ['executer()'],
          parts: [],
          pos: { x: 96 + (p.bddBlocks.length % 3) * 288, y: 96 + Math.floor(p.bddBlocks.length / 3) * 176 },
        },
      ],
    }));
    setOverlayView('none');
    setLastDiagram('bdd');
    onOpenWorkshop('sysml-bdd');
    onNotify(`Bloc «${stereo}» ajouté depuis Shapes.`);
  };

  const handleApplyIndustrialTemplate = (tplId: string) => {
    const tpl = SYSML_INDUSTRIAL_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    onUpdateProject((p) => ({
      ...p,
      requirements: autoLayoutRequirements(tpl.requirements.map((r) => ({ ...r, satisfiedBy: [...r.satisfiedBy] }))),
      bddBlocks: autoLayoutBddBlocks(
        tpl.bddBlocks.map((b) => ({ ...b, values: [...b.values], operations: [...b.operations], parts: [...b.parts] })),
        tpl.bddRelations
      ),
      bddRelations: tpl.bddRelations.map((r) => ({ ...r })),
      ibd: {
        ...tpl.ibd,
        parts: autoLayoutIbdParts(tpl.ibd.parts),
        connectors: tpl.ibd.connectors.map((c) => ({ ...c })),
      },
    }));
    setParConstraints(tpl.parametricConstraints.map((c) => ({ ...c, parameters: c.parameters.map((x) => ({ ...x })) })));
    setV2Draft(tpl.sysmlV2Source);
    setOpenPopover(null);
    onNotify(`Gabarit industriel « ${tpl.name} » chargé (REQ + BDD + IBD + PAR + SysML v2).`);
  };

  const v2ParsePreview = useMemo(() => (v2DrawerOpen ? parseSysMLv2Text(v2Draft) : null), [v2DrawerOpen, v2Draft]);

  const handleApplySysmlV2Draft = () => {
    const parsed = parseSysMLv2Text(v2Draft);
    const hasErr = parsed.diagnostics.some((d) => d.severity === 'error');
    if (hasErr) {
      onNotify('Corrigez les erreurs syntaxiques SysML v2 avant d’appliquer.');
      return;
    }
    onUpdateProject((p) => ({
      ...p,
      requirements: parsed.requirements.length > 0 ? autoLayoutRequirements(parsed.requirements) : p.requirements,
      bddBlocks: parsed.bddBlocks.length > 0 ? autoLayoutBddBlocks(parsed.bddBlocks, parsed.bddRelations) : p.bddBlocks,
      bddRelations: parsed.bddBlocks.length > 0 ? parsed.bddRelations : p.bddRelations,
    }));
    if (parsed.parametricConstraints.length > 0) {
      setParConstraints(parsed.parametricConstraints);
    }
    onNotify(
      `SysML v2 appliqué : ${parsed.stats.reqs} REQ, ${parsed.stats.parts} BDD, ${parsed.stats.constraints} PAR.`
    );
  };

  /* ── Copilot Gemini Handlers (real Express / Gemini API preserved) ── */
  const handleSendCopilot = async (
    message: string,
    overrideStage?: SysmlWorkflowStage,
    overrideMode?: SysmlCopilotMode
  ) => {
    const useStage = overrideStage ?? copilotStage;
    const useMode = overrideMode ?? copilotMode;
    const userTurn: CopilotChatTurn = {
      id: `u-${Date.now()}`,
      timestamp: new Date().toISOString(),
      role: 'user',
      stage: useStage,
      mode: useMode,
      text: message,
    };
    const nextHistory = [...copilotTurns, userTurn];
    setCopilotTurns(nextHistory);
    saveCopilotHistory(project.id, nextHistory);
    setCopilotLoading(true);

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const res = await sendSysmlCopilotRequest({
        stage: useStage,
        mode: useMode,
        message,
        activeDiagram: currentView,
        project,
        extended: loadExtendedSysml(project),
        brief,
        history: nextHistory,
        signal: ctrl.signal,
      });

      const replyTurn: CopilotChatTurn =
        res.ok && res.output
          ? {
              id: `a-${Date.now()}`,
              timestamp: new Date().toISOString(),
              role: 'assistant',
              stage: useStage,
              mode: useMode,
              text: res.output.summary,
              output: res.output,
              operations: res.operations || [],
              meta: res.meta,
            }
          : {
              id: `e-${Date.now()}`,
              timestamp: new Date().toISOString(),
              role: 'error',
              stage: useStage,
              mode: useMode,
              text: res.error || 'Erreur SysML Copilot.',
            };

      setCopilotTurns((prev) => {
        const updated = [...prev, replyTurn];
        saveCopilotHistory(project.id, updated);
        return updated;
      });
    } finally {
      setCopilotLoading(false);
    }
  };

  const handleApproveAndApplyOp = (
    turnId: string,
    opId: string,
    editedPayload?: Record<string, unknown>
  ) => {
    const targetOp = copilotTurns
      .find((t) => t.id === turnId)
      ?.operations?.find((o) => o.opId === opId);
    if (!targetOp) return;

    const opToApply = editedPayload
      ? { ...targetOp, payload: { ...targetOp.payload, ...editedPayload } }
      : targetOp;

    recordSnapshot(`Copilot: ${targetOp.title}`, 'copilot-apply');
    const curExt = loadExtendedSysml(project);
    const outcome = applyApprovedSysmlOperation(opToApply, project, curExt);

    if (outcome.ok) {
      onUpdateProject(() => outcome.nextProject);
      if (outcome.extendedChanged) {
        saveExtendedSysml(project.id, outcome.nextExtended);
        setExtRevision((v) => v + 1);
      }
      onNotify(`✓ ${outcome.message}`);
    } else {
      onNotify(`⚠ ${outcome.message}`);
    }

    setCopilotTurns((prev) => {
      const updated = prev.map((t) =>
        t.id === turnId && t.operations
          ? {
              ...t,
              operations: t.operations.map((o) =>
                o.opId === opId
                  ? {
                      ...o,
                      payload: opToApply.payload,
                      status: outcome.ok ? ('applied' as const) : ('failed' as const),
                      appliedMessage: outcome.message,
                    }
                  : o
              ),
            }
          : t
      );
      saveCopilotHistory(project.id, updated);
      return updated;
    });
  };

  const handleRejectOp = (turnId: string, opId: string) => {
    setCopilotTurns((prev) => {
      const updated = prev.map((t) =>
        t.id === turnId && t.operations
          ? {
              ...t,
              operations: t.operations.map((o) =>
                o.opId === opId ? { ...o, status: 'rejected' as const } : o
              ),
            }
          : t
      );
      saveCopilotHistory(project.id, updated);
      return updated;
    });
  };

  const handleApplyAllPending = (turnId: string) => {
    const pending =
      copilotTurns
        .find((t) => t.id === turnId)
        ?.operations?.filter(
          (o) =>
            o.status === 'pending' &&
            o.supported &&
            o.kind !== 'unsupported_extension' &&
            o.kind !== 'validation_finding'
        ) ?? [];
    if (pending.length === 0) return;

    recordSnapshot(`Batch IA (${pending.length})`, 'copilot-apply');
    let curProj = project;
    let curExt = loadExtendedSysml(project);
    let extDirty = false;
    let applied = 0;
    const resMap = new Map<string, { ok: boolean; msg: string }>();

    for (const op of pending) {
      const out = applyApprovedSysmlOperation(op, curProj, curExt);
      resMap.set(op.opId, { ok: out.ok, msg: out.message });
      if (out.ok) {
        curProj = out.nextProject;
        curExt = out.nextExtended;
        if (out.extendedChanged) extDirty = true;
        applied += 1;
      }
    }
    onUpdateProject(() => curProj);
    if (extDirty) {
      saveExtendedSysml(project.id, curExt);
      setExtRevision((v) => v + 1);
    }
    setCopilotTurns((prev) => {
      const updated = prev.map((t) =>
        t.id === turnId && t.operations
          ? {
              ...t,
              operations: t.operations.map((o) => {
                const r = resMap.get(o.opId);
                return r
                  ? { ...o, status: r.ok ? ('applied' as const) : ('failed' as const), appliedMessage: r.msg }
                  : o;
              }),
            }
          : t
      );
      saveCopilotHistory(project.id, updated);
      return updated;
    });
    onNotify(`✓ ${applied}/${pending.length} opération(s) appliquée(s).`);
  };

  const handleRollbackSnapshot = (snapId: string) => {
    const snap = versions.find((v) => v.id === snapId);
    if (!snap) return;
    onUpdateProject((p) => ({
      ...p,
      updatedAt: new Date().toISOString(),
      requirements: snap.requirements,
      bddBlocks: snap.bddBlocks,
      bddRelations: snap.bddRelations,
      ibd: snap.ibd,
    }));
    saveExtendedSysml(project.id, snap.extended);
    setExtRevision((v) => v + 1);
    onNotify(`Version restaurée : ${snap.label}`);
  };

  const handleUndoLastApply = () => {
    const last = versions[versions.length - 1];
    if (!last) return;
    handleRollbackSnapshot(last.id);
    setVersions((prev) => {
      const next = prev.slice(0, -1);
      saveSysmlVersions(project.id, next);
      return next;
    });
  };

  const addButtonLabel =
    currentView === 'req' ? 'Exigence' : currentView === 'bdd' ? 'Bloc' : 'Sous-bloc';

  const qcTone =
    audit.score >= 85
      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
      : audit.score >= 60
        ? 'border-amber-500/40 bg-amber-500/12 text-amber-300'
        : 'border-rose-500/40 bg-rose-500/12 text-rose-300';

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#030508]">
      {/* ── SINGLE SLIM 44px TOOLBAR (Zero duplicate chrome, zero noise) ── */}
      <div
        ref={toolbarRef}
        className="relative z-30 flex h-11 shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#070a10]/95 px-3 backdrop-blur-md"
      >
        {/* Left: Compact 7-diagram segmented switcher + Matrice */}
        <div className="no-scrollbar flex min-w-0 items-center gap-0.5 overflow-x-auto">
          {(
            [
              { id: 'req', label: 'REQ', count: metrics.reqCount },
              { id: 'bdd', label: 'BDD', count: metrics.blockCount },
              { id: 'ibd', label: 'IBD', count: metrics.connectorCount },
              { id: 'stm', label: 'STM', count: extendedBundle.stm.nodes.length },
              { id: 'seq', label: 'SEQ', count: extendedBundle.seq.messages.length },
              { id: 'uc', label: 'UC', count: extendedBundle.uc.nodes.length },
              { id: 'act', label: 'ACT', count: extendedBundle.act.nodes.length },
            ] as const
          ).map(({ id, label, count }) => {
            const active = currentView === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => selectDiagram(id)}
                className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 font-mono text-[11px] font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-[#00F5D4]/15 text-[#00F5D4] ring-1 ring-inset ring-[#00F5D4]/45'
                    : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100'
                }`}
              >
                {label}
                {count > 0 && (
                  <span
                    className={`text-[9.5px] ${
                      active ? 'text-cyan-200/90' : 'text-slate-600'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              setOverlayView((v) => (v === 'par' ? 'none' : 'par'));
              setOpenPopover(null);
            }}
            title="Diagramme Paramétrique (PAR) — Solveur mathjs temps réel"
            className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 font-mono text-[11px] font-semibold transition cursor-pointer ${
              currentView === 'par'
                ? 'bg-violet-500/20 text-violet-200 ring-1 ring-inset ring-violet-400/50'
                : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100'
            }`}
          >
            <Sigma className="h-3 w-3" />
            PAR
            <span className="text-[9.5px] opacity-75">{parConstraints.length}</span>
          </button>

          <span className="mx-1 h-4 w-px shrink-0 bg-white/10" />

          <button
            type="button"
            onClick={() => {
              setOverlayView((v) => (v === 'matrix' ? 'none' : 'matrix'));
              setOpenPopover(null);
            }}
            className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-medium transition cursor-pointer ${
              currentView === 'matrix'
                ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-inset ring-emerald-400/45'
                : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100'
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" />
            Matrice
          </button>
        </div>

        {/* Right: Focused high-leverage actions ONLY (Lucidchart-clean + SysML v2 + ELK) */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShapesOpen((v) => !v)}
            title="Palette flottante Shapes (Standard & SysML / UML)"
            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition cursor-pointer ${
              shapesOpen
                ? 'border-indigo-400/60 bg-indigo-500/20 text-indigo-200'
                : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Shapes className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Shapes</span>
          </button>

          {isCoreCanvas && (
            <>
              <button
                type="button"
                onClick={() => canvasRef.current?.addElement()}
                className="inline-flex h-7 items-center gap-1 rounded-md bg-[#00F5D4] px-2.5 text-[11px] font-bold text-slate-950 transition hover:brightness-110 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{addButtonLabel}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleElkLayout()}
                disabled={elkBusy}
                title="Auto-layout orthogonal ELK.js (Kieler)"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 text-[11px] text-slate-200 transition hover:bg-white/10 disabled:opacity-50 cursor-pointer"
              >
                {elkBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-300" />
                ) : (
                  <LayoutGrid className="h-3.5 w-3.5 text-slate-400" />
                )}
                <span className="hidden lg:inline">ELK</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              if (!v2DrawerOpen) setV2Draft(exportProjectToSysMLv2(project, parConstraints));
              setV2DrawerOpen((v) => !v);
            }}
            title="Éditeur textuel OMG SysML v2 (.sysml) bidirectionnel"
            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 font-mono text-[10.5px] font-semibold transition cursor-pointer ${
              v2DrawerOpen
                ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-cyan-400/40 hover:text-cyan-200'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            <span className="hidden md:inline">v2</span>
          </button>

          <button
            type="button"
            onClick={() => setLightCanvas((v) => !v)}
            title={lightCanvas ? 'Passer en fond Sombre HUD' : 'Passer en fond Clair Lucidchart'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-white/[0.03] text-slate-300 transition hover:bg-white/10 hover:text-white cursor-pointer"
          >
            {lightCanvas ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleSyncIso}
            title="Synchroniser les solides & liaisons ISO 3952 vers BDD / IBD"
            className="relative inline-flex h-7 items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 text-[11px] text-slate-200 transition hover:border-cyan-400/40 hover:text-cyan-200 cursor-pointer"
          >
            <RefreshCw className="h-3 w-3 text-cyan-300" />
            <span className="hidden md:inline">Sync ISO</span>
            {metrics.unlinkedSolidIds.length > 0 && (
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            )}
          </button>

          {/* Compact QC Score Popover Trigger */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenPopover((p) => (p === 'qc' ? null : 'qc'))}
              title="Score qualité SysML & réparation 1 clic"
              className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 font-mono text-[10.5px] font-semibold transition cursor-pointer ${qcTone}`}
            >
              {audit.score >= 85 ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <AlertTriangle className="h-3 w-3" />
              )}
              {audit.score}%
            </button>

            {openPopover === 'qc' && (
              <div className="absolute right-0 top-9 z-40 w-80 rounded-xl border border-white/12 bg-[#0a0f1a] p-3 shadow-2xl">
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                  <span className="font-mono text-[11px] font-bold text-white">
                    Qualité SysML · {audit.score}/100
                  </span>
                  <button
                    type="button"
                    onClick={handleAutoRepair}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 px-2 py-1 font-mono text-[10px] font-semibold text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30 cursor-pointer"
                  >
                    <Wand2 className="h-3 w-3" />
                    Auto-réparer
                  </button>
                </div>
                <div className="mt-2 max-h-56 space-y-1.5 overflow-y-auto text-[11px]">
                  {audit.issues.length === 0 ? (
                    <div className="py-3 text-center text-emerald-300">
                      Aucune anomalie détectée.
                    </div>
                  ) : (
                    audit.issues.slice(0, 8).map((iss) => (
                      <div
                        key={iss.id}
                        className="rounded-md border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5"
                      >
                        <div className="flex items-center gap-1.5 font-medium text-slate-100">
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              iss.severity === 'error'
                                ? 'bg-rose-400'
                                : iss.severity === 'warning'
                                  ? 'bg-amber-400'
                                  : 'bg-sky-400'
                            }`}
                          />
                          <span className="truncate">{iss.title}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Compact Export Dropdown (.xmi, .svg, .mmd, .puml, .json, .md) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenPopover((p) => (p === 'export' ? null : 'export'))}
              title="Exporter le modèle SysML"
              className="inline-flex h-7 items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 text-[11px] text-slate-200 transition hover:bg-white/10 cursor-pointer"
            >
              <Download className="h-3 w-3" />
              <ChevronDown className="h-2.5 w-2.5 text-slate-500" />
            </button>

            {openPopover === 'export' && (
              <div className="absolute right-0 top-9 z-40 w-52 rounded-xl border border-white/12 bg-[#0a0f1a] p-1.5 shadow-2xl text-xs">
                {(
                  [
                    { id: 'sysmlv2', label: 'OMG SysML v2 (2026)', ext: '.sysml', hi: true },
                    { id: 'xmi', label: 'OMG XMI 2.5', ext: '.xmi', hi: true },
                    { id: 'svg', label: 'Image vectorielle', ext: '.svg' },
                    { id: 'mermaid', label: 'Mermaid', ext: '.mmd' },
                    { id: 'plantuml', label: 'PlantUML', ext: '.puml' },
                    { id: 'json', label: 'Package Zod v4', ext: '.json' },
                    { id: 'markdown', label: 'Dossier Markdown', ext: '.md' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleExport(item.id)}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/[0.07] cursor-pointer"
                  >
                    <span className={'hi' in item ? 'font-semibold text-[#00F5D4]' : ''}>
                      {item.label}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">{item.ext}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Lucidchart-style Compact Share Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenPopover((p) => (p === 'share' ? null : 'share'))}
              title="Partager / Collaboration Multi-Work"
              className="hidden h-7 items-center gap-1 rounded-md bg-indigo-600 px-2.5 text-[11px] font-semibold text-white shadow-sm transition hover:bg-indigo-500 xl:inline-flex cursor-pointer"
            >
              <Share2 className="h-3 w-3" />
              <span>Share</span>
            </button>
            {openPopover === 'share' && (
              <div className="absolute right-0 top-9 z-40 w-56 rounded-xl border border-white/12 bg-[#0a0f1a] p-2 shadow-2xl text-xs">
                <div className="px-2 py-1 font-mono text-[9.5px] uppercase tracking-wider text-slate-400">
                  Partager · {project.name}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const url = typeof window !== 'undefined' ? window.location.href : '';
                    if (navigator.clipboard && url) void navigator.clipboard.writeText(url);
                    setOpenPopover(null);
                    onNotify('Lien du studio SysML copié dans le presse-papiers.');
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-slate-200 hover:bg-indigo-500/20 cursor-pointer"
                >
                  <Link2 className="h-3.5 w-3.5 text-indigo-300" />
                  Copier le lien
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const code = exportProjectToSysMLv2(project, parConstraints);
                    if (navigator.clipboard) void navigator.clipboard.writeText(code);
                    setOpenPopover(null);
                    onNotify('Code SysML v2 (.sysml) copié dans le presse-papiers.');
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/[0.07] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5 text-cyan-300" />
                  Copier SysML v2 (.sysml)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover(null);
                    onOpenWorkshop('workspace');
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-emerald-300 hover:bg-emerald-500/15 cursor-pointer"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Ouvrir Room Multi-Work Live
                </button>
              </div>
            )}
          </div>

          {/* IA Copilot Drawer Toggle */}
          <button
            type="button"
            onClick={() => {
              setCopilotDrawerOpen((v) => !v);
              setOpenPopover(null);
            }}
            title="Assistant IA SysML Copilot"
            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 font-mono text-[10.5px] font-semibold transition cursor-pointer ${
              copilotDrawerOpen
                ? 'border-[#20B879] bg-[#087A50] text-white'
                : 'border-[#20B879]/45 bg-[#063C2C]/60 text-[#7BF0BE] hover:bg-[#087A50]/50'
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            <span>IA</span>
            {pendingCopilotOpsCount > 0 && (
              <span className="rounded bg-black/40 px-1 text-[9px] text-amber-300">
                {pendingCopilotOpsCount}
              </span>
            )}
          </button>

          {/* Compact More / Templates / Modes Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenPopover((p) => (p === 'more' ? null : 'more'))}
              title="Modèles & options"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10 cursor-pointer"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>

            {openPopover === 'more' && (
              <div className="absolute right-0 top-9 z-40 w-64 rounded-xl border border-white/12 bg-[#0a0f1a] p-2 shadow-2xl text-xs">
                <div className="mb-1 flex items-center justify-between px-2 py-0.5">
                  <span className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
                    Modèles prêts
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSeedApplyMode((m) => (m === 'replace' ? 'merge' : 'replace'))
                    }
                    className="font-mono text-[9.5px] text-cyan-300 hover:underline cursor-pointer"
                  >
                    {seedApplyMode === 'replace' ? 'Remplacer' : 'Fusionner'}
                  </button>
                </div>
                {SYSML_SEED_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleApplySeed(tpl.id)}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-slate-200 hover:bg-white/[0.07] cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Database className="h-3 w-3 shrink-0 text-violet-300" />
                      <span className="truncate">{tpl.name}</span>
                    </span>
                    <span className="ml-2 shrink-0 font-mono text-[9.5px] text-slate-500">
                      {tpl.bddBlocks.length}B
                    </span>
                  </button>
                ))}

                <div className="my-1.5 h-px bg-white/[0.08]" />
                <div className="px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-wider text-emerald-400">
                  Gabarits SysML v2 + PAR
                </div>
                {SYSML_INDUSTRIAL_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleApplyIndustrialTemplate(tpl.id)}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-slate-200 hover:bg-emerald-500/15 cursor-pointer"
                  >
                    <span className="truncate">{tpl.name}</span>
                    <span className="ml-2 shrink-0 font-mono text-[9px] text-emerald-300">v2</span>
                  </button>
                ))}

                <div className="my-1.5 h-px bg-white/[0.08]" />

                <button
                  type="button"
                  onClick={() => {
                    setOverlayView((v) => (v === 'copilot' ? 'none' : 'copilot'));
                    setOpenPopover(null);
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-slate-200 hover:bg-white/[0.07] cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
                  Studio IA guidé (8 étapes)
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setOverlayView((v) => (v === 'overview' ? 'none' : 'overview'));
                    setOpenPopover(null);
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-slate-200 hover:bg-white/[0.07] cursor-pointer"
                >
                  <LayoutGrid className="h-3.5 w-3.5 text-slate-400" />
                  Vue synthèse classique
                </button>

                {versions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      handleUndoLastApply();
                      setOpenPopover(null);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-slate-200 hover:bg-white/[0.07] cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-amber-300" />
                    Revenir au snapshot ({versions.length})
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleClearSysml}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Vider REQ / BDD / IBD
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── MAIN VIEWPORT (100% full height below 44px bar) ── */}
      <div className={`relative flex min-h-0 flex-1 overflow-hidden ${lightCanvas ? 'sysml-lucid-canvas' : ''}`}>
        {/* Floating Lucidchart-inspired Shapes Drawer (toggleable from toolbar) */}
        {shapesOpen && (
          <aside
            className={`z-30 flex w-60 shrink-0 flex-col border-r p-3 shadow-2xl ${
              lightCanvas
                ? 'border-slate-200 bg-white/96 text-slate-900'
                : 'border-white/10 bg-[#070d18]/96 text-slate-100'
            }`}
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold tracking-tight">Shapes</span>
              <button
                type="button"
                onClick={() => setShapesOpen(false)}
                className="rounded p-1 opacity-65 hover:bg-white/10 hover:opacity-100 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div
              className={`mb-3 flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] ${
                lightCanvas ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-black/40'
              }`}
            >
              <Search className="h-3 w-3 opacity-55" />
              <input
                value={shapeQuery}
                onChange={(e) => setShapeQuery(e.target.value)}
                placeholder="Filtrer une forme…"
                className="w-full bg-transparent text-[11px] outline-none"
              />
            </div>
            <div className="space-y-3 overflow-y-auto text-[11px]">
              {(['Standard', 'SysML / UML'] as const).map((grp) => {
                const items = LUCID_SYSML_SHAPES.filter(
                  (it) =>
                    it.group === grp &&
                    (!shapeQuery.trim() ||
                      it.label.toLowerCase().includes(shapeQuery.trim().toLowerCase()))
                );
                if (items.length === 0) return null;
                return (
                  <div key={grp}>
                    <div className="mb-1.5 font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-60">
                      {grp}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {items.map((it) => (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => handleInsertShape(it)}
                          title={`Insérer ${it.label}`}
                          className={`flex flex-col items-center gap-1 rounded-lg border px-2 py-2 text-center transition cursor-pointer ${
                            lightCanvas
                              ? 'border-slate-200 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/70'
                              : 'border-white/10 bg-white/[0.03] hover:border-cyan-400/55 hover:bg-cyan-500/10'
                          }`}
                        >
                          <span className="text-base leading-none">{it.glyph}</span>
                          <span className="line-clamp-1 text-[9.5px] font-medium">{it.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-auto border-t border-white/10 pt-2 font-mono text-[9px] opacity-60">
              Clic = insère directement sur le canevas actif · ELK disponible
            </div>
          </aside>
        )}

        {/* Active Diagram Area */}
        <div className={`relative min-w-0 flex-1 overflow-hidden ${lightCanvas && isCoreCanvas ? 'brightness-[1.02]' : ''}`}>
          {isCoreCanvas && (
            <SysMLUnifiedCanvas
              ref={canvasRef}
              mode={currentView}
              project={project}
              selectedSolidId={selectedSolidId}
              onSelectSolid={onSelectSolid}
              onUpdateProject={onUpdateProject}
              onSyncIso={handleSyncIso}
              onLoadDefaultSeed={() => handleApplySeed('eps-steering', 'replace')}
              onNotify={onNotify}
            />
          )}

          {currentView === 'par' && (
            <SysMLParametricCanvas
              project={project}
              analysis={mechAnalysis}
              constraints={parConstraints}
              onChangeConstraints={setParConstraints}
              lightMode={lightCanvas}
            />
          )}

          {(currentView === 'stm' ||
            currentView === 'seq' ||
            currentView === 'uc' ||
            currentView === 'act') && (
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center gap-2 text-xs text-cyan-300">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Chargement {currentView.toUpperCase()}…
                </div>
              }
            >
              <SysMLFullDiagramStudio
                key={`${project.id}-${extRevision}`}
                mode={currentView}
                project={project}
                onNotify={onNotify}
                onOpenSpark={() => onOpenWorkshop('spark')}
              />
            </Suspense>
          )}

          {currentView === 'matrix' && (
            <SysMLTraceMatrix
              project={project}
              onUpdateProject={onUpdateProject}
              onAutoRepair={handleAutoRepair}
              onNotify={onNotify}
            />
          )}

        {currentView === 'copilot' && (
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center gap-2 text-xs text-emerald-300">
                <Loader2 className="h-4 w-4 animate-spin" />
                Chargement Studio IA…
              </div>
            }
          >
            <div className="relative h-full overflow-y-auto p-3 lg:p-5">
              <button
                type="button"
                onClick={() => setOverlayView('none')}
                className="mb-3 inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" /> Retour au canevas
              </button>
              <SysMLGuidedStudioPanel
                project={project}
                extended={extendedBundle}
                brief={brief}
                onBriefChange={(next) => {
                  setBrief(next);
                  saveProjectBrief(project.id, next);
                }}
                stage={copilotStage}
                onStageChange={setCopilotStage}
                mode={copilotMode}
                onModeChange={setCopilotMode}
                turns={copilotTurns}
                loading={copilotLoading}
                versions={versions}
                activity={activity}
                onSend={(msg, st, md) => void handleSendCopilot(msg, st, md)}
                onCancel={() => {
                  abortRef.current?.abort();
                  setCopilotLoading(false);
                }}
                onClearHistory={() => {
                  setCopilotTurns([]);
                  saveCopilotHistory(project.id, []);
                  onNotify('Historique Copilot effacé.');
                }}
                onApproveAndApply={handleApproveAndApplyOp}
                onRejectOp={handleRejectOp}
                onApplyAllPending={handleApplyAllPending}
                onCreateManualSnapshot={(lbl) => {
                  recordSnapshot(lbl, 'manual');
                  onNotify(`Snapshot « ${lbl} » enregistré.`);
                }}
                onRollbackSnapshot={handleRollbackSnapshot}
                onUndoLastApply={handleUndoLastApply}
                onOpenDiagram={(d: SupportedSysmlDiagramId) => selectDiagram(d)}
                onOpenQcAudit={onOpenQcAudit}
                onNotify={onNotify}
              />
            </div>
          </Suspense>
        )}

        {currentView === 'home' && (
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                Chargement synthèse…
              </div>
            }
          >
            <div className="h-full overflow-y-auto">
              <SysMLHomeWorkshop
                project={project}
                onUpdateProject={onUpdateProject}
                onOpenWorkshop={(id) => {
                  setOverlayView('none');
                  onOpenWorkshop(id);
                }}
                onNotify={onNotify}
              />
            </div>
          </Suspense>
        )}
        </div>

        {/* Bidirectional OMG SysML v2 (.sysml) Textual Editor Split Drawer */}
        {v2DrawerOpen && (
          <aside className="z-30 flex w-[380px] shrink-0 flex-col border-l border-cyan-400/25 bg-[#050b14]/98 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
              <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-bold text-cyan-300">
                <Code2 className="h-3.5 w-3.5" />
                <span>OMG SysML v2 (.sysml)</span>
                <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[8.5px] text-cyan-200">
                  2026-09.1
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setV2Draft(exportProjectToSysMLv2(project, parConstraints))}
                  title="Régénérer depuis le graphe actif"
                  className="rounded px-2 py-0.5 font-mono text-[9.5px] text-slate-300 hover:bg-white/10 cursor-pointer"
                >
                  Sync ↻
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('sysmlv2')}
                  title="Télécharger .sysml"
                  className="rounded p-1 text-slate-300 hover:bg-white/10 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setV2DrawerOpen(false)}
                  className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <textarea
              spellCheck={false}
              value={v2Draft}
              onChange={(e) => setV2Draft(e.target.value)}
              className="min-h-0 flex-1 resize-none bg-[#03070e] p-3 font-mono text-[11px] leading-relaxed text-emerald-200 outline-none"
            />

            {v2ParsePreview && (
              <div className="max-h-28 space-y-1 overflow-y-auto border-t border-white/10 bg-[#060d18] px-3 py-2 font-mono text-[10px]">
                {v2ParsePreview.diagnostics.map((d, idx) => (
                  <div
                    key={idx}
                    className={
                      d.severity === 'error'
                        ? 'text-rose-300'
                        : d.severity === 'warning'
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                    }
                  >
                    L{d.line}: {d.message}
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 border-t border-white/10 px-3 py-2">
              <span className="font-mono text-[9.5px] text-slate-400 tabular-nums">
                {v2ParsePreview
                  ? `${v2ParsePreview.stats.reqs} REQ · ${v2ParsePreview.stats.parts} BDD · ${v2ParsePreview.stats.constraints} PAR`
                  : ''}
              </span>
              <button
                type="button"
                onClick={handleApplySysmlV2Draft}
                className="inline-flex items-center gap-1 rounded-lg bg-[#00F5D4] px-3 py-1.5 font-mono text-[10.5px] font-bold text-slate-950 transition hover:brightness-110 cursor-pointer"
              >
                Appliquer au graphe
              </button>
            </div>
          </aside>
        )}
      </div>

      {/* On-demand slide-over Gemini Copilot drawer */}
      {currentView !== 'copilot' && (
        <SysMLCopilotDrawer
          open={copilotDrawerOpen}
          onClose={() => setCopilotDrawerOpen(false)}
          activeDiagram={currentView === 'par' ? 'bdd' : currentView}
          stage={copilotStage}
          onStageChange={setCopilotStage}
          mode={copilotMode}
          onModeChange={setCopilotMode}
          turns={copilotTurns}
          loading={copilotLoading}
          onSend={(msg, st, md) => void handleSendCopilot(msg, st, md)}
          onCancel={() => {
            abortRef.current?.abort();
            setCopilotLoading(false);
          }}
          onClearHistory={() => {
            setCopilotTurns([]);
            saveCopilotHistory(project.id, []);
            onNotify('Historique Copilot effacé.');
          }}
          onApproveAndApply={handleApproveAndApplyOp}
          onRejectOp={handleRejectOp}
          onApplyAllPending={handleApplyAllPending}
          onUndoLastApply={handleUndoLastApply}
          canUndo={versions.length > 0}
        />
      )}
    </div>
  );
};
