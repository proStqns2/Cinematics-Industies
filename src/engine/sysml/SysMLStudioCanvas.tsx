/**
 * ============================================================================
 * SI-STUDIO V14 — UNIFIED INTERACTIVE `@xyflow/react` v13 MBSE CANVAS
 * Powers `REQ`, `BDD`, `IBD`, `STM`, `UC`, `ACT` in one high-craft engine:
 *  - ZERO FORCED DEMO: crisp empty grid with official OMG pentagon frame tab
 *  - HTML5 Drag & Drop from Left Palette projected onto snapped 16px grid
 *  - Handle-to-handle typed connectors with UML/SysML SVG markers
 *  - Shift + Drag multi-selection, MiniMap, smooth pan/zoom, Fit View
 *  - Keyboard: Ctrl+Z/Y (Zundo undo/redo), Ctrl+C/V (copy/paste), Delete, Esc
 *  - Live Interactive STM State Machine Simulator overlay (highlight + click transitions)
 *  - Imperative Auto-Layout via lazy `elkjs` (`autoLayoutWithElk`)
 * Développement de RYAD YAZIDI
 * ============================================================================
 */

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type OnNodesChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Square,
  Zap,
} from 'lucide-react';
import type {
  BddRelationType,
  FlowNature,
  MechanicalAnalysis,
  MechaProject,
  SysMLBddBlock,
  SysMLIbdPart,
  SysMLRequirement,
} from '../../types/mecha';
import {
  PALETTE_NODES,
  SYSML_DIAGRAM_META,
  SYSML_DRAG_MIME,
  type PaletteNodeTool,
  type SysmlDiagramTab,
} from './sysmlPaletteCatalog';
import {
  SYSML_NODE_TYPES,
  SysMLSvgMarkers,
} from './sysmlCustomNodes';
import {
  computeLiveRequirementStatus,
  evaluateAllSysMLConstraints,
  useSysMLStore,
  type ReqLinkKind,
  type SysMLBddExtraNode,
  type SysMLProjectWorkspaceData,
  type SysMLSelection,
  type SysMLTestCaseNode,
} from './useSysMLStore';
import { autoLayoutWithElk } from './sysmlLayoutEngine';
import type { ActNodeData, StmNodeData, UcNodeData, UcRelationKind } from '../../sysml/sysmlExtendedTypes';

export type FlowDiagramTab = 'req' | 'bdd' | 'ibd' | 'stm' | 'uc' | 'act';

export interface SysMLStudioCanvasHandle {
  runElkLayout: () => Promise<void>;
  fit: () => void;
  focusNode: (nodeId: string) => void;
  getHostElement: () => HTMLDivElement | null;
}

interface SysMLStudioCanvasProps {
  diagram: FlowDiagramTab;
  project: MechaProject;
  analysis: MechanicalAnalysis;
  workspace: SysMLProjectWorkspaceData;
  activeEdgeTool: string;
  selection: SysMLSelection;
  lightMode: boolean;
  onUpdateProject: (updater: (prev: MechaProject) => MechaProject) => void;
  onUpdateWorkspace: (updater: (prev: SysMLProjectWorkspaceData) => SysMLProjectWorkspaceData) => void;
  onSelect: (sel: SysMLSelection) => void;
  onAddToolAt: (tool: PaletteNodeTool, pos?: { x: number; y: number }) => void;
  onSyncIso: () => void;
  onNotify: (msg: string) => void;
}

const snap16 = (v: number) => Math.round(v / 16) * 16;

const REQ_TYPE_ACCENT: Record<SysMLRequirement['type'], string> = {
  Fonctionnelle: '#38BDF8',
  Performance: '#00F5D4',
  Contrainte: '#F59E0B',
  Sécurité: '#FB7185',
};

const BDD_STEREO_ACCENT: Record<SysMLBddBlock['stereotype'], string> = {
  system: '#00F5D4',
  subsystem: '#38BDF8',
  mechanical: '#38BDF8',
  actuator: '#F59E0B',
  sensor: '#22D3EE',
  controller: '#818CF8',
  power: '#FBBF24',
};

const SysMLStudioCanvasInner = forwardRef<SysMLStudioCanvasHandle, SysMLStudioCanvasProps>(
  (
    {
      diagram,
      project,
      analysis,
      workspace,
      activeEdgeTool,
      selection,
      lightMode,
      onUpdateProject,
      onUpdateWorkspace,
      onSelect,
      onAddToolAt,
      onSyncIso,
      onNotify,
    },
    ref
  ) => {
    const rf = useReactFlow();
    const hostRef = useRef<HTMLDivElement>(null);
    const liveDragPosRef = useRef<Map<string, { x: number; y: number }>>(new Map());
    const [dragTick, setDragTick] = React.useState(0);

    const stmSimActive = useSysMLStore((s) => s.stmSimActive);
    const stmCurrentStateId = useSysMLStore((s) => s.stmCurrentStateId);
    const stmHistory = useSysMLStore((s) => s.stmHistory);
    const startStmSimulation = useSysMLStore((s) => s.startStmSimulation);
    const fireStmTransition = useSysMLStore((s) => s.fireStmTransition);
    const stopStmSimulation = useSysMLStore((s) => s.stopStmSimulation);
    const clipboard = useSysMLStore((s) => s.clipboard);
    const setClipboard = useSysMLStore((s) => s.setClipboard);

    // Clear ephemeral drag offsets when diagram changes
    useEffect(() => {
      liveDragPosRef.current.clear();
    }, [diagram, project.id]);

    const evalResults = useMemo(
      () => evaluateAllSysMLConstraints(project, analysis, workspace),
      [project, analysis, workspace]
    );

    /* ── Inline Patch Helpers passed into custom React Flow nodes ── */
    const handlePatchReq = useCallback(
      (reqId: string, patch: Partial<SysMLRequirement>) => {
        onUpdateProject((p) => ({
          ...p,
          updatedAt: new Date().toISOString(),
          requirements: p.requirements.map((r) => (r.id === reqId ? { ...r, ...patch } : r)),
        }));
      },
      [onUpdateProject]
    );

    const handlePatchTc = useCallback(
      (id: string, patch: Partial<SysMLTestCaseNode>) => {
        onUpdateWorkspace((w) => ({
          ...w,
          testCases: w.testCases.map((tc) => (tc.id === id ? { ...tc, ...patch } : tc)),
        }));
      },
      [onUpdateWorkspace]
    );

    const handlePatchBlock = useCallback(
      (blockId: string, patch: Partial<SysMLBddBlock>) => {
        onUpdateProject((p) => ({
          ...p,
          updatedAt: new Date().toISOString(),
          bddBlocks: p.bddBlocks.map((b) => (b.id === blockId ? { ...b, ...patch } : b)),
        }));
      },
      [onUpdateProject]
    );

    const handleAddBlockValue = useCallback(
      (blockId: string) => {
        onUpdateProject((p) => ({
          ...p,
          bddBlocks: p.bddBlocks.map((b) => {
            if (b.id !== blockId) return b;
            const n = b.values.length + 1;
            return {
              ...b,
              values: [...b.values, { name: `param_${n}`, value: 10, unit: 'mm' }],
            };
          }),
        }));
        onSelect({ diagram: 'bdd', kind: 'node', id: blockId, nodeSubKind: 'standard' });
        onNotify('Variable paramétrique ajoutée (curseur disponible dans l’Inspecteur).');
      },
      [onUpdateProject, onSelect, onNotify]
    );

    const handleAddBlockOp = useCallback(
      (blockId: string) => {
        onUpdateProject((p) => ({
          ...p,
          bddBlocks: p.bddBlocks.map((b) => {
            if (b.id !== blockId) return b;
            const n = b.operations.length + 1;
            return { ...b, operations: [...b.operations, `action_${n}()`] };
          }),
        }));
        onSelect({ diagram: 'bdd', kind: 'node', id: blockId, nodeSubKind: 'standard' });
      },
      [onUpdateProject, onSelect]
    );

    const handlePatchExtra = useCallback(
      (id: string, patch: Partial<SysMLBddExtraNode>) => {
        onUpdateWorkspace((w) => ({
          ...w,
          bddExtraNodes: w.bddExtraNodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
        }));
      },
      [onUpdateWorkspace]
    );

    const handlePatchPart = useCallback(
      (partId: string, patch: Partial<SysMLIbdPart>) => {
        onUpdateProject((p) => ({
          ...p,
          ibd: {
            ...p.ibd,
            parts: p.ibd.parts.map((pt) => (pt.id === partId ? { ...pt, ...patch } : pt)),
          },
        }));
      },
      [onUpdateProject]
    );

    const handleQuickAddPort = useCallback(
      (partId: string, side: 'left' | 'right' | 'top' | 'bottom') => {
        const nature: FlowNature =
          activeEdgeTool === 'matter'
            ? 'matter'
            : activeEdgeTool === 'information'
              ? 'information'
              : 'energy';
        const direction = side === 'left' || side === 'top' ? 'in' : 'out';
        onUpdateProject((p) => ({
          ...p,
          ibd: {
            ...p.ibd,
            parts: p.ibd.parts.map((pt) => {
              if (pt.id !== partId) return pt;
              const sameSide = pt.ports.filter((x) => x.side === side).length;
              const nextNum = pt.ports.length + 1;
              return {
                ...pt,
                ports: [
                  ...pt.ports,
                  {
                    id: `${partId}-p${Date.now().toString(36).slice(-3)}${nextNum}`,
                    name: `${nature === 'matter' ? 'm' : nature === 'energy' ? 'e' : 'i'}${nextNum}`,
                    kind: 'FlowPort',
                    side,
                    offsetPct: Math.min(82, 26 + sameSide * 24),
                    direction,
                    nature,
                  },
                ],
              };
            }),
          },
        }));
        onNotify(`FlowPort ${direction.toUpperCase()} (${nature}) ajouté sur le bord ${side}.`);
      },
      [activeEdgeTool, onUpdateProject, onNotify]
    );

    const handlePatchStm = useCallback(
      (id: string, patch: Partial<StmNodeData>) => {
        onUpdateWorkspace((w) => ({
          ...w,
          extended: {
            ...w.extended,
            stm: {
              ...w.extended.stm,
              nodes: w.extended.stm.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
            },
          },
        }));
      },
      [onUpdateWorkspace]
    );

    const handlePatchUc = useCallback(
      (id: string, patch: Partial<UcNodeData>) => {
        onUpdateWorkspace((w) => ({
          ...w,
          extended: {
            ...w.extended,
            uc: {
              ...w.extended.uc,
              nodes: w.extended.uc.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
            },
          },
        }));
      },
      [onUpdateWorkspace]
    );

    const handlePatchAct = useCallback(
      (id: string, patch: Partial<ActNodeData>) => {
        onUpdateWorkspace((w) => ({
          ...w,
          extended: {
            ...w.extended,
            act: {
              ...w.extended.act,
              nodes: w.extended.act.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
            },
          },
        }));
      },
      [onUpdateWorkspace]
    );

    /* ── Build React Flow Nodes & Typed Normalized Edges ────────── */
    const posOf = (id: string, baseX: number, baseY: number) =>
      liveDragPosRef.current.get(id) ?? { x: baseX, y: baseY };

    const { nodes, edges } = useMemo<{ nodes: Node[]; edges: Edge[] }>(() => {
      void dragTick;
      const outNodes: Node[] = [];
      const outEdges: Edge[] = [];
      const labelBg = lightMode ? '#ffffff' : '#060c18';
      const labelTxt = lightMode ? '#0f172a' : '#e2e8f0';

      if (diagram === 'req') {
        project.requirements.forEach((req, idx) => {
          const live = computeLiveRequirementStatus(req, project, analysis, workspace, evalResults);
          const bx = req.pos?.x ?? 80 + (idx % 3) * 320;
          const by = req.pos?.y ?? 96 + Math.floor(idx / 3) * 192;
          outNodes.push({
            id: req.id,
            type: 'sysmlReq',
            position: posOf(req.id, bx, by),
            selected: selection.diagram === 'req' && selection.id === req.id,
            data: {
              req,
              priority: workspace.reqPriorities[req.id] ?? 'Haute',
              liveStatus: live.status,
              liveReason: live.reason,
              accent: workspace.reqColors[req.id] ?? REQ_TYPE_ACCENT[req.type] ?? '#38BDF8',
              lightMode,
              onPatchReq: handlePatchReq,
            },
          });
          if (req.parentId && project.requirements.some((x) => x.id === req.parentId)) {
            const eid = `parent-${req.parentId}-${req.id}`;
            outEdges.push({
              id: eid,
              source: req.parentId,
              target: req.id,
              type: 'smoothstep',
              label: '«deriveReqt»',
              style: { stroke: '#38BDF8', strokeWidth: 1.8, strokeDasharray: '6 4' },
              markerEnd: 'url(#sysml-open-cyan)',
              labelStyle: { fill: '#7dd3fc', fontSize: 10, fontFamily: 'monospace' },
              labelBgStyle: { fill: labelBg, fillOpacity: 0.92 },
              labelBgPadding: [4, 2],
              labelBgBorderRadius: 4,
            });
          }
        });

        workspace.testCases.forEach((tc) => {
          outNodes.push({
            id: tc.id,
            type: 'sysmlTestCase',
            position: posOf(tc.id, tc.pos.x, tc.pos.y),
            selected: selection.diagram === 'req' && selection.id === tc.id,
            data: { tc, lightMode, onPatchTc: handlePatchTc },
          });
        });

        workspace.reqLinks.forEach((lnk) => {
          const stroke =
            lnk.kind === 'satisfy'
              ? '#10B981'
              : lnk.kind === 'verify'
                ? '#A78BFA'
                : lnk.kind === 'refine'
                  ? '#F59E0B'
                  : lnk.kind === 'containment'
                    ? '#94A3B8'
                    : '#38BDF8';
          const markerKey =
            lnk.kind === 'satisfy'
              ? 'emerald'
              : lnk.kind === 'verify'
                ? 'violet'
                : lnk.kind === 'refine'
                  ? 'amber'
                  : 'cyan';
          outEdges.push({
            id: lnk.id,
            source: lnk.source,
            target: lnk.target,
            type: 'smoothstep',
            selected: selection.diagram === 'req' && selection.id === lnk.id,
            label: lnk.label || (lnk.kind === 'containment' ? '' : `«${lnk.kind}»`),
            style: {
              stroke,
              strokeWidth: selection.id === lnk.id ? 2.6 : 1.8,
              strokeDasharray: lnk.kind === 'containment' ? undefined : '6 4',
            },
            markerStart: lnk.kind === 'containment' ? 'url(#sysml-contain-plus)' : undefined,
            markerEnd: lnk.kind === 'containment' ? undefined : `url(#sysml-open-${markerKey})`,
            labelStyle: { fill: stroke, fontSize: 10, fontFamily: 'monospace', fontWeight: 600 },
            labelBgStyle: { fill: labelBg, fillOpacity: 0.94 },
            labelBgPadding: [5, 2],
            labelBgBorderRadius: 4,
          });
        });
      } else if (diagram === 'bdd') {
        project.bddBlocks.forEach((blk, idx) => {
          const bx = blk.pos?.x ?? 96 + (idx % 3) * 320;
          const by = blk.pos?.y ?? 96 + Math.floor(idx / 3) * 224;
          outNodes.push({
            id: blk.id,
            type: 'sysmlBdd',
            position: posOf(blk.id, bx, by),
            selected: selection.diagram === 'bdd' && selection.id === blk.id,
            data: {
              block: blk,
              accent: workspace.blockColors[blk.id] ?? BDD_STEREO_ACCENT[blk.stereotype] ?? '#00F5D4',
              lightMode,
              onPatchBlock: handlePatchBlock,
              onAddValue: handleAddBlockValue,
              onAddOperation: handleAddBlockOp,
            },
          });
        });

        workspace.bddExtraNodes.forEach((ex) => {
          const ev = ex.kind === 'constraintBlock' ? evalResults.find((r) => r.id === ex.id) : undefined;
          outNodes.push({
            id: ex.id,
            type: 'sysmlBddExtra',
            position: posOf(ex.id, ex.pos.x, ex.pos.y),
            selected: selection.diagram === 'bdd' && selection.id === ex.id,
            data: {
              extra: ex,
              computedText: ev
                ? ev.computedValue !== null
                  ? `= ${ev.formattedValue} ${ev.unit}`.trim()
                  : 'ERR'
                : undefined,
              computedStatus: ev?.status,
              lightMode,
              onPatchExtra: handlePatchExtra,
            },
          });
        });

        project.bddRelations.forEach((rel) => {
          const card = workspace.bddCardinalities[rel.id];
          const stroke =
            rel.type === 'composition'
              ? '#00F5D4'
              : rel.type === 'aggregation'
                ? '#38BDF8'
                : rel.type === 'generalization'
                  ? '#A78BFA'
                  : '#F59E0B';
          const lbl = [
            card?.sourceMult ? `[${card.sourceMult}]` : '',
            rel.label || '',
            card?.targetMult || rel.multiplicity || '',
          ]
            .filter(Boolean)
            .join(' ');
          outEdges.push({
            id: rel.id,
            source: rel.from,
            target: rel.to,
            type: 'smoothstep',
            selected: selection.diagram === 'bdd' && selection.id === rel.id,
            label: lbl || undefined,
            style: {
              stroke,
              strokeWidth: selection.id === rel.id ? 2.7 : 1.9,
            },
            markerStart:
              rel.type === 'composition'
                ? 'url(#sysml-comp-diamond)'
                : rel.type === 'aggregation'
                  ? 'url(#sysml-aggr-diamond)'
                  : undefined,
            markerEnd:
              rel.type === 'generalization'
                ? 'url(#sysml-gen-triangle)'
                : rel.type === 'association'
                  ? 'url(#sysml-open-amber)'
                  : undefined,
            labelStyle: { fill: labelTxt, fontSize: 10, fontFamily: 'monospace', fontWeight: 600 },
            labelBgStyle: { fill: labelBg, fillOpacity: 0.94 },
            labelBgPadding: [4, 2],
            labelBgBorderRadius: 4,
          });
        });
      } else if (diagram === 'ibd') {
        project.ibd.parts.forEach((pt) => {
          const isRef = workspace.referencePartIds.includes(pt.id);
          const defaultColor = isRef
            ? '#94A3B8'
            : pt.chain === 'information'
              ? '#00F0FF'
              : '#F59E0B';
          outNodes.push({
            id: pt.id,
            type: 'sysmlIbd',
            position: posOf(pt.id, pt.x, pt.y),
            selected: selection.diagram === 'ibd' && selection.id === pt.id,
            data: {
              part: pt,
              isReference: isRef,
              accent: workspace.partColors[pt.id] ?? defaultColor,
              lightMode,
              onPatchPart: handlePatchPart,
              onQuickAddPort: handleQuickAddPort,
            },
          });
        });

        project.ibd.connectors.forEach((c) => {
          const stroke =
            c.nature === 'matter'
              ? '#10B981'
              : c.nature === 'energy'
                ? '#F59E0B'
                : '#00F0FF';
          const tag = c.nature === 'matter' ? 'M' : c.nature === 'energy' ? 'E' : 'I';
          const markerKey =
            c.nature === 'matter' ? 'emerald' : c.nature === 'energy' ? 'amber' : 'info';
          const rate = workspace.connectorRates[c.id];
          outEdges.push({
            id: c.id,
            source: c.fromPartId,
            sourceHandle: c.fromPortId || undefined,
            target: c.toPartId,
            targetHandle: c.toPortId || undefined,
            type: 'smoothstep',
            animated: true,
            selected: selection.diagram === 'ibd' && selection.id === c.id,
            label: `[${tag}] ${c.label || c.nature}${rate ? ` · ${rate}` : ''}`,
            style: {
              stroke,
              strokeWidth: selection.id === c.id ? 3 : 2.2,
              strokeDasharray: c.nature === 'information' ? '6 4' : undefined,
            },
            markerEnd: `url(#sysml-open-${markerKey})`,
            labelStyle: { fill: stroke, fontSize: 10, fontFamily: 'monospace', fontWeight: 700 },
            labelBgStyle: { fill: labelBg, fillOpacity: 0.94 },
            labelBgPadding: [5, 2],
            labelBgBorderRadius: 4,
          });
        });
      } else if (diagram === 'stm') {
        const stm = workspace.extended.stm;
        stm.nodes.forEach((n) => {
          outNodes.push({
            id: n.id,
            type: 'sysmlStm',
            position: posOf(n.id, n.x, n.y),
            zIndex: n.kind === 'composite' ? -1 : 2,
            selected: selection.diagram === 'stm' && selection.id === n.id,
            data: {
              node: n,
              isSimActiveState: stmSimActive && stmCurrentStateId === n.id,
              lightMode,
              onPatchStm: handlePatchStm,
            },
          });
        });
        stm.transitions.forEach((tr) => {
          const isFireable = stmSimActive && stmCurrentStateId === tr.source;
          const lbl = [
            tr.event || '',
            tr.guard ? `[${tr.guard}]` : '',
            tr.action ? `/ ${tr.action}` : '',
          ]
            .filter(Boolean)
            .join(' ');
          outEdges.push({
            id: tr.id,
            source: tr.source,
            target: tr.target,
            type: 'smoothstep',
            animated: isFireable,
            selected: selection.diagram === 'stm' && selection.id === tr.id,
            label: lbl || undefined,
            style: {
              stroke: isFireable ? '#00F5D4' : '#34D399',
              strokeWidth: isFireable ? 3 : selection.id === tr.id ? 2.6 : 1.8,
            },
            markerEnd: isFireable ? 'url(#sysml-open-teal)' : 'url(#sysml-open-mint)',
            labelStyle: {
              fill: isFireable ? '#00F5D4' : '#6ee7b7',
              fontSize: 10,
              fontFamily: 'monospace',
              fontWeight: isFireable ? 700 : 500,
            },
            labelBgStyle: { fill: labelBg, fillOpacity: 0.94 },
            labelBgPadding: [5, 2],
            labelBgBorderRadius: 4,
          });
        });
      } else if (diagram === 'uc') {
        const uc = workspace.extended.uc;
        uc.nodes.forEach((n) => {
          outNodes.push({
            id: n.id,
            type: 'sysmlUc',
            position: posOf(n.id, n.x, n.y),
            zIndex: n.kind === 'boundary' ? -1 : 2,
            selected: selection.diagram === 'uc' && selection.id === n.id,
            data: { node: n, lightMode, onPatchUc: handlePatchUc },
          });
        });
        uc.relations.forEach((r) => {
          const stroke =
            r.kind === 'include'
              ? '#00F5D4'
              : r.kind === 'extend'
                ? '#F59E0B'
                : r.kind === 'generalize'
                  ? '#A78BFA'
                  : '#94A3B8';
          outEdges.push({
            id: r.id,
            source: r.source,
            target: r.target,
            type: 'straight',
            selected: selection.diagram === 'uc' && selection.id === r.id,
            label:
              r.label ||
              (r.kind === 'include'
                ? '«include»'
                : r.kind === 'extend'
                  ? '«extend»'
                  : undefined),
            style: {
              stroke,
              strokeWidth: selection.id === r.id ? 2.5 : 1.7,
              strokeDasharray: r.kind === 'include' || r.kind === 'extend' ? '6 4' : undefined,
            },
            markerEnd:
              r.kind === 'generalize'
                ? 'url(#sysml-gen-triangle)'
                : r.kind === 'include'
                  ? 'url(#sysml-open-teal)'
                  : r.kind === 'extend'
                    ? 'url(#sysml-open-amber)'
                    : undefined,
            labelStyle: { fill: stroke, fontSize: 10, fontFamily: 'monospace', fontWeight: 600 },
            labelBgStyle: { fill: labelBg, fillOpacity: 0.94 },
            labelBgPadding: [4, 2],
            labelBgBorderRadius: 4,
          });
        });
      } else if (diagram === 'act') {
        const act = workspace.extended.act;
        act.nodes.forEach((n) => {
          outNodes.push({
            id: n.id,
            type: 'sysmlAct',
            position: posOf(n.id, n.x, n.y),
            zIndex: n.kind === 'swimlane' ? -2 : 2,
            selected: selection.diagram === 'act' && selection.id === n.id,
            data: { node: n, lightMode, onPatchAct: handlePatchAct },
          });
        });
        act.flows.forEach((f) => {
          const stroke = f.isObjectFlow ? '#10B981' : '#22D3EE';
          outEdges.push({
            id: f.id,
            source: f.source,
            target: f.target,
            type: 'smoothstep',
            selected: selection.diagram === 'act' && selection.id === f.id,
            label: f.guard ? `[${f.guard}]` : f.isObjectFlow ? '«objectFlow»' : undefined,
            style: {
              stroke,
              strokeWidth: selection.id === f.id ? 2.6 : 1.8,
              strokeDasharray: f.isObjectFlow ? '6 4' : undefined,
            },
            markerEnd: f.isObjectFlow ? 'url(#sysml-open-emerald)' : 'url(#sysml-open-sky)',
            labelStyle: { fill: stroke, fontSize: 10, fontFamily: 'monospace', fontWeight: 600 },
            labelBgStyle: { fill: labelBg, fillOpacity: 0.94 },
            labelBgPadding: [4, 2],
            labelBgBorderRadius: 4,
          });
        });
      }

      return { nodes: outNodes, edges: outEdges };
    }, [
      dragTick,
      diagram,
      project,
      analysis,
      workspace,
      evalResults,
      selection,
      lightMode,
      stmSimActive,
      stmCurrentStateId,
      handlePatchReq,
      handlePatchTc,
      handlePatchBlock,
      handleAddBlockValue,
      handleAddBlockOp,
      handlePatchExtra,
      handlePatchPart,
      handleQuickAddPort,
      handlePatchStm,
      handlePatchUc,
      handlePatchAct,
    ]);

    /* ── Smooth dragging (`@xyflow/react` v13 NodeChangeset safe!) ── */
    const onNodesChange: OnNodesChange = useCallback((changeset) => {
      const changes: NodeChange[] = Array.isArray(changeset)
        ? changeset
        : (changeset as unknown as { toArray: () => NodeChange[] }).toArray();
      let moved = false;
      for (const ch of changes) {
        if (ch.type === 'position' && ch.position) {
          liveDragPosRef.current.set(ch.id, {
            x: snap16(ch.position.x),
            y: snap16(ch.position.y),
          });
          moved = true;
        }
      }
      if (moved) setDragTick((t) => (t + 1) % 100000);
    }, []);

    const commitPositions = useCallback(
      (updates: Array<{ id: string; x: number; y: number }>) => {
        if (updates.length === 0) return;
        const map = new Map(updates.map((u) => [u.id, { x: snap16(u.x), y: snap16(u.y) }]));
        updates.forEach((u) => liveDragPosRef.current.delete(u.id));

        if (diagram === 'req') {
          onUpdateProject((p) => ({
            ...p,
            requirements: p.requirements.map((r) => (map.has(r.id) ? { ...r, pos: map.get(r.id)! } : r)),
          }));
          if (workspace.testCases.some((tc) => map.has(tc.id))) {
            onUpdateWorkspace((w) => ({
              ...w,
              testCases: w.testCases.map((tc) => (map.has(tc.id) ? { ...tc, pos: map.get(tc.id)! } : tc)),
            }));
          }
        } else if (diagram === 'bdd') {
          onUpdateProject((p) => ({
            ...p,
            bddBlocks: p.bddBlocks.map((b) => (map.has(b.id) ? { ...b, pos: map.get(b.id)! } : b)),
          }));
          if (workspace.bddExtraNodes.some((n) => map.has(n.id))) {
            onUpdateWorkspace((w) => ({
              ...w,
              bddExtraNodes: w.bddExtraNodes.map((n) => (map.has(n.id) ? { ...n, pos: map.get(n.id)! } : n)),
            }));
          }
        } else if (diagram === 'ibd') {
          onUpdateProject((p) => ({
            ...p,
            ibd: {
              ...p.ibd,
              parts: p.ibd.parts.map((pt) => {
                const pos = map.get(pt.id);
                return pos ? { ...pt, x: pos.x, y: pos.y } : pt;
              }),
            },
          }));
        } else if (diagram === 'stm') {
          onUpdateWorkspace((w) => ({
            ...w,
            extended: {
              ...w.extended,
              stm: {
                ...w.extended.stm,
                nodes: w.extended.stm.nodes.map((n) => {
                  const pos = map.get(n.id);
                  return pos ? { ...n, x: pos.x, y: pos.y } : n;
                }),
              },
            },
          }));
        } else if (diagram === 'uc') {
          onUpdateWorkspace((w) => ({
            ...w,
            extended: {
              ...w.extended,
              uc: {
                ...w.extended.uc,
                nodes: w.extended.uc.nodes.map((n) => {
                  const pos = map.get(n.id);
                  return pos ? { ...n, x: pos.x, y: pos.y } : n;
                }),
              },
            },
          }));
        } else if (diagram === 'act') {
          onUpdateWorkspace((w) => ({
            ...w,
            extended: {
              ...w.extended,
              act: {
                ...w.extended.act,
                nodes: w.extended.act.nodes.map((n) => {
                  const pos = map.get(n.id);
                  return pos ? { ...n, x: pos.x, y: pos.y } : n;
                }),
              },
            },
          }));
        }
      },
      [diagram, onUpdateProject, onUpdateWorkspace, workspace.bddExtraNodes, workspace.testCases]
    );

    const onNodeDragStop = useCallback(
      (_evt: unknown, node: Node, draggedNodes?: Node[]) => {
        const list = draggedNodes && draggedNodes.length > 0 ? draggedNodes : [node];
        commitPositions(list.map((n) => ({ id: n.id, x: n.position.x, y: n.position.y })));
      },
      [commitPositions]
    );

    /* ── Handle-to-Handle Typed Connection Creation ──────────────── */
    const onConnect = useCallback(
      (conn: Connection) => {
        if (!conn.source || !conn.target) return;
        const uid = `${Date.now().toString(36).slice(-4)}-${Math.random().toString(36).slice(2, 5)}`;

        if (diagram === 'req') {
          const kind = (['deriveReqt', 'satisfy', 'verify', 'refine', 'containment'].includes(activeEdgeTool)
            ? activeEdgeTool
            : 'deriveReqt') as ReqLinkKind;
          const id = `rlnk-${uid}`;
          onUpdateWorkspace((w) => ({
            ...w,
            reqLinks: [...w.reqLinks, { id, source: conn.source!, target: conn.target!, kind }],
          }));
          onSelect({ diagram: 'req', kind: 'edge', id });
          onNotify(`Lien «${kind}» créé.`);
        } else if (diagram === 'bdd') {
          const relType = (['composition', 'aggregation', 'generalization', 'association'].includes(activeEdgeTool)
            ? activeEdgeTool
            : 'composition') as BddRelationType;
          const id = `rel-${uid}`;
          onUpdateProject((p) => ({
            ...p,
            bddRelations: [
              ...p.bddRelations,
              {
                id,
                from: conn.source!,
                to: conn.target!,
                type: relType,
                multiplicity: relType === 'composition' ? '1' : undefined,
              },
            ],
          }));
          onSelect({ diagram: 'bdd', kind: 'edge', id });
          onNotify(`Relation BDD (${relType}) créée.`);
        } else if (diagram === 'ibd') {
          const cleanPort = (h?: string | null) => (h ? h.replace(/__alt$/, '') : '');
          const nature = (['matter', 'energy', 'information'].includes(activeEdgeTool)
            ? activeEdgeTool
            : 'energy') as FlowNature;
          const id = `c-${uid}`;
          const fromPt = project.ibd.parts.find((pt) => pt.id === conn.source);
          const toPt = project.ibd.parts.find((pt) => pt.id === conn.target);
          onUpdateProject((p) => ({
            ...p,
            ibd: {
              ...p.ibd,
              connectors: [
                ...p.ibd.connectors,
                {
                  id,
                  fromPartId: conn.source!,
                  fromPortId: cleanPort(conn.sourceHandle) || fromPt?.ports[0]?.id || '',
                  toPartId: conn.target!,
                  toPortId: cleanPort(conn.targetHandle) || toPt?.ports[0]?.id || '',
                  nature,
                  label:
                    nature === 'matter'
                      ? 'Matière'
                      : nature === 'energy'
                        ? 'Puissance P=C·ω'
                        : 'Signal / consigne',
                  subType: nature === 'energy' ? 'Mécanique' : nature === 'matter' ? 'Solide' : 'Numérique',
                },
              ],
            },
          }));
          onSelect({ diagram: 'ibd', kind: 'edge', id });
          onNotify(`Flux MEI (${nature}) câblé.`);
        } else if (diagram === 'stm') {
          const id = `tr-${uid}`;
          onUpdateWorkspace((w) => ({
            ...w,
            extended: {
              ...w.extended,
              stm: {
                ...w.extended.stm,
                transitions: [
                  ...w.extended.stm.transitions,
                  { id, source: conn.source!, target: conn.target!, event: 'evt', guard: '', action: '' },
                ],
              },
            },
          }));
          onSelect({ diagram: 'stm', kind: 'edge', id });
          onNotify('Transition STM ajoutée.');
        } else if (diagram === 'uc') {
          const kind = (['assoc', 'include', 'extend', 'generalize'].includes(activeEdgeTool)
            ? activeEdgeTool
            : 'assoc') as UcRelationKind;
          const id = `ucr-${uid}`;
          onUpdateWorkspace((w) => ({
            ...w,
            extended: {
              ...w.extended,
              uc: {
                ...w.extended.uc,
                relations: [...w.extended.uc.relations, { id, source: conn.source!, target: conn.target!, kind }],
              },
            },
          }));
          onSelect({ diagram: 'uc', kind: 'edge', id });
          onNotify(`Lien UC (${kind}) ajouté.`);
        } else if (diagram === 'act') {
          const id = `af-${uid}`;
          const isObjectFlow = activeEdgeTool === 'object';
          onUpdateWorkspace((w) => ({
            ...w,
            extended: {
              ...w.extended,
              act: {
                ...w.extended.act,
                flows: [
                  ...w.extended.act.flows,
                  { id, source: conn.source!, target: conn.target!, guard: '', isObjectFlow },
                ],
              },
            },
          }));
          onSelect({ diagram: 'act', kind: 'edge', id });
          onNotify(isObjectFlow ? 'Flux d’objet ajouté.' : 'Flux de contrôle ajouté.');
        }
      },
      [diagram, activeEdgeTool, onUpdateProject, onUpdateWorkspace, onSelect, onNotify, project.ibd.parts]
    );

    /* ── Delete / Copy / Paste / Undo / Redo Keyboard Shortcuts ──── */
    const deleteSelection = useCallback(() => {
      if (selection.diagram !== diagram || selection.kind === 'none' || !selection.id) return;
      const id = selection.id;
      if (diagram === 'req') {
        if (selection.kind === 'edge') {
          onUpdateWorkspace((w) => ({ ...w, reqLinks: w.reqLinks.filter((l) => l.id !== id) }));
        } else if (selection.nodeSubKind === 'testCase') {
          onUpdateWorkspace((w) => ({
            ...w,
            testCases: w.testCases.filter((t) => t.id !== id),
            reqLinks: w.reqLinks.filter((l) => l.source !== id && l.target !== id),
          }));
        } else {
          onUpdateProject((p) => ({
            ...p,
            requirements: p.requirements
              .filter((r) => r.id !== id)
              .map((r) => (r.parentId === id ? { ...r, parentId: undefined } : r)),
          }));
          onUpdateWorkspace((w) => ({
            ...w,
            reqLinks: w.reqLinks.filter((l) => l.source !== id && l.target !== id),
          }));
        }
      } else if (diagram === 'bdd') {
        if (selection.kind === 'edge') {
          onUpdateProject((p) => ({ ...p, bddRelations: p.bddRelations.filter((r) => r.id !== id) }));
        } else if (selection.nodeSubKind === 'bddExtra') {
          onUpdateWorkspace((w) => ({ ...w, bddExtraNodes: w.bddExtraNodes.filter((n) => n.id !== id) }));
          onUpdateProject((p) => ({
            ...p,
            bddRelations: p.bddRelations.filter((r) => r.from !== id && r.to !== id),
          }));
        } else {
          onUpdateProject((p) => ({
            ...p,
            bddBlocks: p.bddBlocks.filter((b) => b.id !== id),
            bddRelations: p.bddRelations.filter((r) => r.from !== id && r.to !== id),
            requirements: p.requirements.map((r) => ({
              ...r,
              satisfiedBy: r.satisfiedBy.filter((sid) => sid !== id),
            })),
          }));
        }
      } else if (diagram === 'ibd') {
        if (selection.kind === 'edge') {
          onUpdateProject((p) => ({
            ...p,
            ibd: { ...p.ibd, connectors: p.ibd.connectors.filter((c) => c.id !== id) },
          }));
        } else {
          onUpdateProject((p) => ({
            ...p,
            ibd: {
              ...p.ibd,
              parts: p.ibd.parts.filter((pt) => pt.id !== id),
              connectors: p.ibd.connectors.filter((c) => c.fromPartId !== id && c.toPartId !== id),
            },
          }));
        }
      } else if (diagram === 'stm') {
        onUpdateWorkspace((w) => ({
          ...w,
          extended: {
            ...w.extended,
            stm: {
              ...w.extended.stm,
              nodes:
                selection.kind === 'node'
                  ? w.extended.stm.nodes.filter((n) => n.id !== id)
                  : w.extended.stm.nodes,
              transitions:
                selection.kind === 'edge'
                  ? w.extended.stm.transitions.filter((t) => t.id !== id)
                  : w.extended.stm.transitions.filter((t) => t.source !== id && t.target !== id),
            },
          },
        }));
      } else if (diagram === 'uc') {
        onUpdateWorkspace((w) => ({
          ...w,
          extended: {
            ...w.extended,
            uc: {
              ...w.extended.uc,
              nodes:
                selection.kind === 'node'
                  ? w.extended.uc.nodes.filter((n) => n.id !== id)
                  : w.extended.uc.nodes,
              relations:
                selection.kind === 'edge'
                  ? w.extended.uc.relations.filter((r) => r.id !== id)
                  : w.extended.uc.relations.filter((r) => r.source !== id && r.target !== id),
            },
          },
        }));
      } else if (diagram === 'act') {
        onUpdateWorkspace((w) => ({
          ...w,
          extended: {
            ...w.extended,
            act: {
              ...w.extended.act,
              nodes:
                selection.kind === 'node'
                  ? w.extended.act.nodes.filter((n) => n.id !== id)
                  : w.extended.act.nodes,
              flows:
                selection.kind === 'edge'
                  ? w.extended.act.flows.filter((f) => f.id !== id)
                  : w.extended.act.flows.filter((f) => f.source !== id && f.target !== id),
            },
          },
        }));
      }
      onSelect({ diagram, kind: 'none', id: null });
      onNotify('Élément supprimé.');
    }, [diagram, onNotify, onSelect, onUpdateProject, onUpdateWorkspace, selection]);

    useEffect(() => {
      const onKey = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        const mod = e.ctrlKey || e.metaKey;

        if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
          const hist = useSysMLStore.temporal.getState();
          if (hist.pastStates.length > 0) {
            e.preventDefault();
            hist.undo();
            onNotify('Annulation (Ctrl+Z).');
          }
          return;
        }
        if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
          const hist = useSysMLStore.temporal.getState();
          if (hist.futureStates.length > 0) {
            e.preventDefault();
            hist.redo();
            onNotify('Rétablissement (Ctrl+Y).');
          }
          return;
        }
        if (mod && e.key.toLowerCase() === 'c' && selection.kind === 'node' && selection.id) {
          let payload: unknown = null;
          if (diagram === 'req') {
            payload =
              selection.nodeSubKind === 'testCase'
                ? { sub: 'tc', item: workspace.testCases.find((t) => t.id === selection.id) }
                : { sub: 'req', item: project.requirements.find((r) => r.id === selection.id) };
          } else if (diagram === 'bdd') {
            payload =
              selection.nodeSubKind === 'bddExtra'
                ? { sub: 'ex', item: workspace.bddExtraNodes.find((n) => n.id === selection.id) }
                : { sub: 'blk', item: project.bddBlocks.find((b) => b.id === selection.id) };
          } else if (diagram === 'ibd') {
            payload = project.ibd.parts.find((pt) => pt.id === selection.id);
          } else if (diagram === 'stm') {
            payload = workspace.extended.stm.nodes.find((n) => n.id === selection.id);
          } else if (diagram === 'uc') {
            payload = workspace.extended.uc.nodes.find((n) => n.id === selection.id);
          } else if (diagram === 'act') {
            payload = workspace.extended.act.nodes.find((n) => n.id === selection.id);
          }
          if (payload) {
            setClipboard({ diagram, payload });
            onNotify('Élément copié (Ctrl+V pour coller).');
          }
          return;
        }
        if (mod && e.key.toLowerCase() === 'v' && clipboard && clipboard.diagram === diagram) {
          e.preventDefault();
          const uid = Date.now().toString(36).slice(-4).toUpperCase();
          if (diagram === 'req') {
            const p = clipboard.payload as { sub: string; item?: SysMLRequirement | SysMLTestCaseNode };
            if (p.sub === 'req' && p.item) {
              const r = p.item as SysMLRequirement;
              const newId = `REQ-${project.requirements.length + 1}.0`;
              onUpdateProject((pr) => ({
                ...pr,
                requirements: [
                  ...pr.requirements,
                  { ...r, id: newId, title: `${r.title} (copie)`, pos: { x: (r.pos?.x ?? 100) + 32, y: (r.pos?.y ?? 100) + 32 } },
                ],
              }));
              onSelect({ diagram: 'req', kind: 'node', id: newId, nodeSubKind: 'standard' });
            } else if (p.sub === 'tc' && p.item) {
              const tc = p.item as SysMLTestCaseNode;
              const newId = `TC-${uid}`;
              onUpdateWorkspace((w) => ({
                ...w,
                testCases: [...w.testCases, { ...tc, id: newId, name: `${tc.name} (copie)`, pos: { x: tc.pos.x + 32, y: tc.pos.y + 32 } }],
              }));
            }
          } else if (diagram === 'bdd') {
            const p = clipboard.payload as { sub: string; item?: SysMLBddBlock | SysMLBddExtraNode };
            if (p.sub === 'blk' && p.item) {
              const b = p.item as SysMLBddBlock;
              const newId = `BLK-${uid}`;
              onUpdateProject((pr) => ({
                ...pr,
                bddBlocks: [
                  ...pr.bddBlocks,
                  {
                    ...b,
                    id: newId,
                    name: `${b.name}_2`,
                    values: b.values.map((v) => ({ ...v })),
                    operations: [...b.operations],
                    parts: [...b.parts],
                    pos: { x: (b.pos?.x ?? 100) + 32, y: (b.pos?.y ?? 100) + 32 },
                  },
                ],
              }));
            } else if (p.sub === 'ex' && p.item) {
              const ex = p.item as SysMLBddExtraNode;
              const newId = `EX-${uid}`;
              onUpdateWorkspace((w) => ({
                ...w,
                bddExtraNodes: [...w.bddExtraNodes, { ...ex, id: newId, name: `${ex.name}_2`, pos: { x: ex.pos.x + 32, y: ex.pos.y + 32 } }],
              }));
            }
          } else if (diagram === 'ibd') {
            const pt = clipboard.payload as SysMLIbdPart;
            const newId = `P-${uid}`;
            onUpdateProject((pr) => ({
              ...pr,
              ibd: {
                ...pr.ibd,
                parts: [
                  ...pr.ibd.parts,
                  {
                    ...pt,
                    id: newId,
                    name: `${pt.name}_2`,
                    x: pt.x + 32,
                    y: pt.y + 32,
                    ports: pt.ports.map((po, i) => ({ ...po, id: `${newId}-p${i + 1}` })),
                  },
                ],
              },
            }));
          } else if (diagram === 'stm') {
            const n = clipboard.payload as StmNodeData;
            onUpdateWorkspace((w) => ({
              ...w,
              extended: {
                ...w.extended,
                stm: { ...w.extended.stm, nodes: [...w.extended.stm.nodes, { ...n, id: `stm-${uid}`, label: `${n.label} 2`, x: n.x + 32, y: n.y + 32 }] },
              },
            }));
          } else if (diagram === 'uc') {
            const n = clipboard.payload as UcNodeData;
            onUpdateWorkspace((w) => ({
              ...w,
              extended: {
                ...w.extended,
                uc: { ...w.extended.uc, nodes: [...w.extended.uc.nodes, { ...n, id: `uc-${uid}`, label: `${n.label} 2`, x: n.x + 32, y: n.y + 32 }] },
              },
            }));
          } else if (diagram === 'act') {
            const n = clipboard.payload as ActNodeData;
            onUpdateWorkspace((w) => ({
              ...w,
              extended: {
                ...w.extended,
                act: { ...w.extended.act, nodes: [...w.extended.act.nodes, { ...n, id: `act-${uid}`, label: `${n.label} 2`, x: n.x + 32, y: n.y + 32 }] },
              },
            }));
          }
          onNotify('Élément collé.');
          return;
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          if (selection.kind !== 'none' && selection.id) {
            e.preventDefault();
            deleteSelection();
          }
        } else if (e.key === 'Escape') {
          onSelect({ diagram, kind: 'none', id: null });
        }
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, [clipboard, deleteSelection, diagram, onNotify, onSelect, onUpdateProject, onUpdateWorkspace, project, selection, setClipboard, workspace]);

    /* ── Imperative ELK Auto-Layout & Focus ──────────────────────── */
    useImperativeHandle(
      ref,
      () => ({
        runElkLayout: async () => {
          const layoutNodes = nodes
            .filter((n) => n.zIndex === undefined || n.zIndex >= 0)
            .map((n) => ({
              id: n.id,
              width: diagram === 'req' ? 276 : diagram === 'bdd' ? 268 : diagram === 'ibd' ? 236 : 208,
              height: diagram === 'bdd' ? 148 : 112,
            }));
          if (layoutNodes.length === 0) return;
          const layoutEdges = edges.map((e) => ({ id: e.id, source: e.source, target: e.target }));
          const dir = diagram === 'ibd' || diagram === 'stm' || diagram === 'uc' ? 'RIGHT' : 'DOWN';
          const res = await autoLayoutWithElk(layoutNodes, layoutEdges, dir);
          const updates = Object.entries(res.positions).map(([id, p]) => ({ id, x: p.x + 24, y: p.y + 44 }));
          commitPositions(updates);
          window.setTimeout(() => void rf.fitView({ padding: 0.2, duration: 280 }), 60);
          onNotify(`Auto-Layout ELK.js (${res.engine === 'elkjs-layered-orthogonal' ? 'orthogonal' : 'grille'}) · ${res.durationMs} ms.`);
        },
        fit: () => void rf.fitView({ padding: 0.2, duration: 240 }),
        focusNode: (nodeId: string) => {
          const target = nodes.find((n) => n.id === nodeId);
          if (!target) return;
          void rf.setCenter(target.position.x + 120, target.position.y + 60, { zoom: 1.05, duration: 320 });
          onSelect({ diagram, kind: 'node', id: nodeId, nodeSubKind: 'standard' });
        },
        getHostElement: () => hostRef.current,
      }),
      [nodes, edges, diagram, commitPositions, rf, onNotify, onSelect]
    );

    /* ── Drag & Drop from Left Contextual Palette ────────────────── */
    const onDragOver = useCallback((e: React.DragEvent) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }, []);

    const onDrop = useCallback(
      (e: React.DragEvent) => {
        e.preventDefault();
        const raw = e.dataTransfer.getData(SYSML_DRAG_MIME);
        if (!raw) return;
        try {
          const tool = JSON.parse(raw) as PaletteNodeTool;
          const flowPos = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
          onAddToolAt(tool, { x: snap16(flowPos.x - 110), y: snap16(flowPos.y - 44) });
        } catch {
          // ignore malformed drag payload
        }
      },
      [rf, onAddToolAt]
    );

    const meta = SYSML_DIAGRAM_META[diagram as SysmlDiagramTab];
    const quickTools = (PALETTE_NODES[diagram] ?? []).slice(0, 3);
    const outgoingSimTransitions = useMemo(() => {
      if (diagram !== 'stm' || !stmSimActive || !stmCurrentStateId) return [];
      return workspace.extended.stm.transitions.filter((t) => t.source === stmCurrentStateId);
    }, [diagram, stmSimActive, stmCurrentStateId, workspace.extended.stm.transitions]);

    return (
      <div
        ref={hostRef}
        onDragOver={onDragOver}
        onDrop={onDrop}
        className={`relative h-full w-full overflow-hidden ${
          lightMode ? 'bg-[#f8fafc]' : 'bg-[#040812]'
        }`}
      >
        {/* Official OMG SysML Normalized Frame Border & Pentagon Header Tab */}
        <div
          className={`pointer-events-none absolute inset-2 z-10 rounded-[3px] border ${
            lightMode ? 'border-slate-300/90' : 'border-white/[0.09]'
          }`}
        >
          <div
            className={`inline-flex items-center gap-1.5 border-b border-r px-3 py-1 font-mono text-[11px] font-bold shadow ${
              lightMode
                ? 'border-slate-300 bg-white/95 text-slate-900'
                : 'border-cyan-400/40 bg-[#081224]/95 text-slate-100'
            }`}
            style={{ clipPath: 'polygon(0 0, 100% 0, 100% 66%, calc(100% - 12px) 100%, 0 100%)' }}
          >
            <span style={{ color: meta.accent }}>{meta.keyword}</span>
            <span className="font-normal opacity-60">[{meta.modelElementType}]</span>
            <span className="max-w-[300px] truncate">{workspace.frameTitle || project.name || 'Nouveau Système'}</span>
          </div>
        </div>

        {/* STM Interactive State Machine Simulation Controls */}
        {diagram === 'stm' && (
          <div
            data-sysml-export-ignore="true"
            className="absolute right-4 top-4 z-20 flex flex-col items-end gap-2"
          >
            <div className="flex items-center gap-1.5">
              {!stmSimActive ? (
                <button
                  type="button"
                  disabled={workspace.extended.stm.nodes.length === 0}
                  onClick={() => {
                    const start = startStmSimulation();
                    if (start) onNotify('Simulation STM démarrée — cliquez sur une transition active.');
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-slate-950 shadow-lg transition hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Simuler Machine à États
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => startStmSimulation()}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-400/40 bg-[#062018]/95 px-2.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" /> Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => stopStmSimulation()}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-rose-500/90 px-3 text-[11px] font-bold text-white hover:bg-rose-400 cursor-pointer"
                  >
                    <Square className="h-3 w-3 fill-current" /> Arrêter
                  </button>
                </>
              )}
            </div>

            {stmSimActive && (
              <div className="w-72 rounded-xl border border-emerald-400/40 bg-[#051410]/96 p-2.5 text-[11px] text-slate-100 shadow-2xl backdrop-blur-md">
                <div className="flex items-center justify-between border-b border-white/10 pb-1.5 font-mono text-[10px]">
                  <span className="font-bold text-emerald-300">● ÉTAT ACTIF</span>
                  <span className="truncate font-bold text-white">
                    {workspace.extended.stm.nodes.find((n) => n.id === stmCurrentStateId)?.label ?? '—'}
                  </span>
                </div>
                <div className="mt-2 space-y-1">
                  <div className="font-mono text-[9px] uppercase opacity-60">
                    Transitions valides ({outgoingSimTransitions.length})
                  </div>
                  {outgoingSimTransitions.length === 0 ? (
                    <div className="rounded bg-white/5 px-2 py-1 text-[10px] italic opacity-65">
                      Aucune transition sortante (état terminal).
                    </div>
                  ) : (
                    outgoingSimTransitions.map((tr) => {
                      const dest = workspace.extended.stm.nodes.find((n) => n.id === tr.target)?.label ?? tr.target;
                      return (
                        <button
                          key={tr.id}
                          type="button"
                          onClick={() => fireStmTransition(tr.id)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2 py-1.5 text-left font-mono text-[10px] text-emerald-100 transition hover:bg-emerald-500/30 cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-1 truncate">
                            <Zap className="h-3 w-3 shrink-0 text-[#00F5D4]" />
                            {tr.event || 'trigger'} {tr.guard ? `[${tr.guard}]` : ''}
                          </span>
                          <span className="shrink-0 text-[9px] text-cyan-200">→ {dest}</span>
                        </button>
                      );
                    })
                  )}
                </div>
                {stmHistory.length > 0 && (
                  <div className="mt-2 max-h-20 space-y-0.5 overflow-y-auto border-t border-white/10 pt-1.5 font-mono text-[9px] opacity-70">
                    {stmHistory.slice(0, 5).map((h) => (
                      <div key={h.id} className="truncate">
                        {h.ts} · {h.fromLabel} → {h.toLabel} ({h.eventLabel})
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={SYSML_NODE_TYPES}
          onNodesChange={onNodesChange}
          onNodeDragStop={onNodeDragStop}
          onConnect={onConnect}
          onNodeClick={(_e, n) => {
            const sub =
              n.type === 'sysmlTestCase'
                ? 'testCase'
                : n.type === 'sysmlBddExtra'
                  ? 'bddExtra'
                  : 'standard';
            onSelect({ diagram, kind: 'node', id: n.id, nodeSubKind: sub });
          }}
          onEdgeClick={(_e, ed) => {
            if (diagram === 'stm' && stmSimActive && ed.source === stmCurrentStateId) {
              fireStmTransition(ed.id);
              return;
            }
            onSelect({ diagram, kind: 'edge', id: ed.id });
          }}
          onPaneClick={() => onSelect({ diagram, kind: 'none', id: null })}
          snapToGrid
          snapGrid={[16, 16]}
          selectionOnDrag
          multiSelectionKeyCode="Shift"
          deleteKeyCode={null}
          defaultViewport={{ x: 0, y: 0, zoom: 0.96 }}
          minZoom={0.25}
          maxZoom={2.2}
          proOptions={{ hideAttribution: true }}
        >
          <SysMLSvgMarkers />
          <Background
            variant={BackgroundVariant.Dots}
            gap={16}
            size={1.2}
            color={lightMode ? '#cbd5e1' : 'rgba(148,163,184,0.22)'}
          />
          <Controls
            position="bottom-left"
            className={lightMode ? '' : '!border-white/10 !bg-[#08101f] !text-slate-200'}
          />
          <MiniMap
            position="bottom-right"
            pannable
            zoomable
            nodeStrokeWidth={2}
            maskColor={lightMode ? 'rgba(241,245,249,0.72)' : 'rgba(4,8,18,0.75)'}
            style={{
              backgroundColor: lightMode ? '#ffffff' : '#070e1b',
              border: lightMode ? '1px solid #cbd5e1' : '1px solid rgba(255,255,255,0.1)',
              borderRadius: 8,
            }}
            nodeColor={meta.accent}
          />
        </ReactFlow>

        {/* Clean Empty-Canvas Guide (disappears the instant 1 element exists — ZERO FORCED DEMO) */}
        {nodes.length === 0 && (
          <div
            data-sysml-export-ignore="true"
            className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6"
          >
            <div
              className={`pointer-events-auto max-w-lg rounded-2xl border border-dashed px-6 py-5 text-center backdrop-blur-sm ${
                lightMode
                  ? 'border-slate-300 bg-white/85 text-slate-800'
                  : 'border-white/15 bg-[#070e1d]/80 text-slate-200'
              }`}
            >
              <div
                className="font-mono text-[10.5px] font-bold uppercase tracking-widest"
                style={{ color: meta.accent }}
              >
                {meta.keyword} [{meta.modelElementType}] — Canvas Vierge
              </div>
              <p className="mt-1.5 text-xs opacity-75">{meta.emptyHint}</p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {quickTools.map((tool) => (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => onAddToolAt(tool, { x: 144, y: 128 })}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      lightMode
                        ? 'border-slate-300 bg-slate-50 hover:border-cyan-500'
                        : 'border-white/12 bg-white/[0.04] hover:border-cyan-400/55 hover:bg-cyan-500/12'
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" style={{ color: tool.accent }} />
                    {tool.label}
                  </button>
                ))}
                {(diagram === 'bdd' || diagram === 'ibd') && project.solids.length > 0 && (
                  <button
                    type="button"
                    onClick={onSyncIso}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#00F5D4]/15 px-3 py-1.5 text-xs font-semibold text-[#00F5D4] ring-1 ring-inset ring-[#00F5D4]/45 hover:bg-[#00F5D4]/25 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Sync ISO 3952 ({project.solids.length} S)
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);

export const SysMLStudioCanvas = forwardRef<SysMLStudioCanvasHandle, SysMLStudioCanvasProps>(
  (props, ref) => (
    <ReactFlowProvider>
      <SysMLStudioCanvasInner ref={ref} {...props} />
    </ReactFlowProvider>
  )
);
