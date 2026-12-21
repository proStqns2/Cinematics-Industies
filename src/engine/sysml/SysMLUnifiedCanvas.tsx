/**
 * ============================================================================
 * SI-STUDIO — UNIFIED INTERACTIVE SYSML v1.6 CANVAS (REQ · BDD · IBD)
 * Powered by `@xyflow/react` v13 · Développement de RYAD YAZIDI
 *
 * Canvas-first design:
 *  - Full-bleed infinite pan / zoom / snap-grid / MiniMap / fitView
 *  - Real handle-to-handle wiring:
 *      REQ : <<deriveReqt>>
 *      BDD : composition (◆) / aggregation (◇) / association (→) / generalization (▷)
 *      IBD : animated MEI flows (energy ⚡ / matter ● / information 〰)
 *  - Contextual slide-in inspector ONLY when a node or edge is selected
 *  - Keyboard productivity: Delete/Backspace removes selected element, Esc closes
 * ========================================================================== */

import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type NodeProps,
  type OnNodesChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Copy,
  Database,
  Droplets,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type {
  BddRelationType,
  BlockStereotype,
  ChainRole,
  FlowNature,
  MechaProject,
  ReqStatus,
  ReqType,
  SysMLBddBlock,
  SysMLBddRelation,
  SysMLIbdConnector,
  SysMLIbdPart,
  SysMLRequirement,
} from '../../types/mecha';
import {
  autoLayoutBddBlocks,
  autoLayoutIbdParts,
  autoLayoutRequirements,
  BDD_CARD_W,
  IBD_CARD_W,
  REQ_CARD_W,
  type CoreSysmlDiagramMode,
} from './sysmlLayoutEngine';

/* ── Public Imperative Handle (for slim top toolbar `+` and `Layout`) ──── */

export interface SysMLUnifiedCanvasHandle {
  addElement: () => void;
  runAutoLayout: () => void;
  fit: () => void;
}

interface SysMLUnifiedCanvasProps {
  mode: CoreSysmlDiagramMode;
  project: MechaProject;
  selectedSolidId: string | null;
  onSelectSolid: (id: string | null) => void;
  onUpdateProject: (updater: (prev: MechaProject) => MechaProject) => void;
  onSyncIso: () => void;
  onLoadDefaultSeed: () => void;
  onNotify: (msg: string) => void;
}

/* ── Visual Style Maps (Obsidian Dark HUD + Emerald/Cyan Accents) ───────── */

const REQ_TYPE_COLOR: Record<ReqType, string> = {
  Fonctionnelle: '#00F5D4',
  Performance: '#38bdf8',
  Contrainte: '#a78bfa',
  Sécurité: '#f43f5e',
};

const REQ_STATUS_DOT: Record<ReqStatus, string> = {
  Vérifié: '#10b981',
  Partiel: '#f59e0b',
  'À vérifier': '#38bdf8',
  'Non conforme': '#f43f5e',
};

const STEREOTYPE_ACCENT: Record<BlockStereotype, string> = {
  system: '#00F5D4',
  subsystem: '#38bdf8',
  actuator: '#f59e0b',
  sensor: '#a78bfa',
  mechanical: '#94a3b8',
  controller: '#10b981',
  power: '#fb7185',
};

const REL_META: Record<BddRelationType, { symbol: string; label: string; color: string; dash?: string }> = {
  composition: { symbol: '◆', label: 'Composition', color: '#00F5D4' },
  aggregation: { symbol: '◇', label: 'Agrégation', color: '#38bdf8' },
  association: { symbol: '→', label: 'Association', color: '#94a3b8', dash: '5 4' },
  generalization: { symbol: '▷', label: 'Héritage', color: '#a78bfa' },
};

const FLOW_META: Record<FlowNature, { label: string; color: string; strokeWidth: number; dash?: string }> = {
  energy: { label: 'Énergie', color: '#f59e0b', strokeWidth: 2.6 },
  matter: { label: 'Matière', color: '#38bdf8', strokeWidth: 2.2 },
  information: { label: 'Info', color: '#10b981', strokeWidth: 1.8, dash: '6 4' },
};

const CHAIN_ROLES: ChainRole[] = [
  'alimenter',
  'distribuer',
  'convertir',
  'transmettre',
  'agir',
  'acquerir',
  'traiter',
  'communiquer',
];

const HANDLE_CLASS =
  '!h-2.5 !w-2.5 !border !border-[#030508] !bg-[#00F5D4] opacity-30 transition-opacity group-hover:opacity-100';

/* ── Custom SysML v1.6 React Flow Nodes ─────────────────────────────────── */

interface ReqNodeData extends Record<string, unknown> {
  req: SysMLRequirement;
  blockNames: Map<string, string>;
  highlighted: boolean;
}

const ReqFlowNode: React.FC<NodeProps<Node<ReqNodeData>>> = ({ data, selected }) => {
  const { req, blockNames, highlighted } = data;
  const accent = REQ_TYPE_COLOR[req.type] ?? '#38bdf8';
  const dot = REQ_STATUS_DOT[req.status] ?? '#38bdf8';

  return (
    <div
      style={{ width: REQ_CARD_W, borderLeftColor: accent }}
      className={`group relative rounded-lg border border-l-[3px] bg-[#090e18]/96 px-3 py-2.5 shadow-lg transition ${
        selected
          ? 'border-[#00F5D4] ring-1 ring-[#00F5D4]/50 shadow-[0_0_24px_-6px_rgba(0,245,212,0.55)]'
          : highlighted
            ? 'border-emerald-400/80'
            : 'border-white/12 hover:border-white/25'
      }`}
    >
      <Handle id="top" type="target" position={Position.Top} className={HANDLE_CLASS} />
      <Handle id="left" type="target" position={Position.Left} className={HANDLE_CLASS} />

      <div className="flex items-center justify-between gap-2 font-mono text-[9.5px]">
        <span className="text-slate-400">
          «req» <strong style={{ color: accent }}>{req.id}</strong>
        </span>
        <span className="inline-flex items-center gap-1 text-[9px] text-slate-300">
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: dot }} />
          {req.status}
        </span>
      </div>

      <div className="mt-1 line-clamp-1 text-[12.5px] font-semibold text-white">
        {req.title}
      </div>

      <p className="mt-1 line-clamp-2 text-[10.5px] leading-snug text-slate-400">
        {req.text || req.criterion || '—'}
      </p>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-white/[0.06] pt-1.5 font-mono text-[9px]">
        {req.targetValue !== undefined ? (
          <span className="rounded bg-white/[0.05] px-1.5 py-0.5 text-slate-200">
            {req.comparator ?? ''} {req.targetValue} {req.unit ?? ''}
          </span>
        ) : (
          <span className="text-slate-600">{req.type}</span>
        )}
        <div className="flex flex-wrap items-center gap-1">
          {req.satisfiedBy.length === 0 ? (
            <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-rose-300">0 satisfy</span>
          ) : (
            req.satisfiedBy.slice(0, 2).map((bid) => (
              <span
                key={bid}
                className="max-w-[76px] truncate rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300"
              >
                {blockNames.get(bid) ?? bid}
              </span>
            ))
          )}
          {req.satisfiedBy.length > 2 && (
            <span className="text-emerald-400">+{req.satisfiedBy.length - 2}</span>
          )}
        </div>
      </div>

      <Handle id="bottom" type="source" position={Position.Bottom} className={HANDLE_CLASS} />
      <Handle id="right" type="source" position={Position.Right} className={HANDLE_CLASS} />
    </div>
  );
};

interface BddNodeData extends Record<string, unknown> {
  block: SysMLBddBlock;
  highlighted: boolean;
  reqCount: number;
}

const BddFlowNode: React.FC<NodeProps<Node<BddNodeData>>> = ({ data, selected }) => {
  const { block, highlighted, reqCount } = data;
  const accent = STEREOTYPE_ACCENT[block.stereotype] ?? '#38bdf8';

  return (
    <div
      style={{ width: BDD_CARD_W }}
      className={`group relative overflow-hidden rounded-lg border bg-[#090e18]/96 shadow-lg transition ${
        selected
          ? 'border-[#00F5D4] ring-1 ring-[#00F5D4]/50 shadow-[0_0_24px_-6px_rgba(0,245,212,0.55)]'
          : highlighted
            ? 'border-amber-400/80'
            : 'border-white/14 hover:border-white/28'
      }`}
    >
      <div className="h-[2.5px] w-full" style={{ backgroundColor: accent }} />
      <Handle id="top" type="target" position={Position.Top} className={HANDLE_CLASS} />
      <Handle id="left" type="target" position={Position.Left} className={HANDLE_CLASS} />

      {/* Header compartment */}
      <div className="px-3 py-2 text-center">
        <div className="font-mono text-[9px] tracking-wide" style={{ color: accent }}>
          «{block.stereotype}»
        </div>
        <div className="truncate text-[12.5px] font-bold text-white">{block.name}</div>
      </div>

      {/* Values compartment */}
      {block.values.length > 0 && (
        <div className="border-t border-white/[0.08] bg-black/20 px-2.5 py-1.5 font-mono text-[9.5px]">
          <div className="mb-0.5 text-[8px] uppercase tracking-widest text-slate-500">values</div>
          {block.values.slice(0, 6).map((v, i) => (
            <div key={`${v.name}-${i}`} className="flex items-center justify-between gap-2 text-slate-200">
              <span className="truncate text-slate-400">{v.name}</span>
              <span className="shrink-0 font-semibold text-slate-100">
                {v.value}
                {v.unit ? <span className="ml-0.5 text-slate-500">{v.unit}</span> : null}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Operations compartment */}
      {block.operations.length > 0 && (
        <div className="border-t border-white/[0.08] px-2.5 py-1.5 font-mono text-[9.5px] text-slate-300">
          <div className="mb-0.5 text-[8px] uppercase tracking-widest text-slate-500">
            operations
          </div>
          {block.operations.slice(0, 5).map((op, i) => (
            <div key={`${op}-${i}`} className="truncate">
              + {op.endsWith(')') ? op : `${op}()`}
            </div>
          ))}
        </div>
      )}

      {/* ISO solid & REQ footer badges */}
      {(block.solidIds.length > 0 || reqCount > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-1 border-t border-white/[0.06] bg-white/[0.015] px-2.5 py-1 font-mono text-[8.5px]">
          <div className="flex flex-wrap gap-1">
            {block.solidIds.map((sid) => (
              <span
                key={sid}
                className="rounded bg-cyan-500/15 px-1 py-0.2 text-cyan-300"
              >
                {sid}
              </span>
            ))}
          </div>
          {reqCount > 0 && (
            <span className="text-emerald-300">{reqCount} req</span>
          )}
        </div>
      )}

      <Handle id="bottom" type="source" position={Position.Bottom} className={HANDLE_CLASS} />
      <Handle id="right" type="source" position={Position.Right} className={HANDLE_CLASS} />
    </div>
  );
};

interface IbdNodeData extends Record<string, unknown> {
  part: SysMLIbdPart;
  highlighted: boolean;
}

const IbdFlowNode: React.FC<NodeProps<Node<IbdNodeData>>> = ({ data, selected }) => {
  const { part, highlighted } = data;
  const accent =
    part.chain === 'energie'
      ? '#f59e0b'
      : part.chain === 'information'
        ? '#10b981'
        : '#64748b';
  const chainLabel =
    part.chain === 'energie' ? 'ÉNERGIE' : part.chain === 'information' ? 'INFO' : 'EXT';

  return (
    <div
      style={{ width: IBD_CARD_W, borderColor: selected ? '#00F5D4' : highlighted ? '#38bdf8' : undefined }}
      className={`group relative rounded-lg border bg-[#090e18]/96 shadow-lg transition ${
        selected
          ? 'ring-1 ring-[#00F5D4]/50 shadow-[0_0_24px_-6px_rgba(0,245,212,0.5)]'
          : 'border-white/14 hover:border-white/28'
      }`}
    >
      {/* Left/Right directional FlowPorts */}
      <Handle
        id="in"
        type="target"
        position={Position.Left}
        style={{ backgroundColor: accent }}
        className="!h-3 !w-3 !rounded-xs !border !border-[#030508]"
      />
      <Handle
        id="top"
        type="target"
        position={Position.Top}
        className={HANDLE_CLASS}
      />

      <div
        className="flex items-center justify-between rounded-t-[7px] px-2.5 py-1 font-mono text-[8.5px] font-semibold uppercase tracking-wider"
        style={{ backgroundColor: `${accent}18`, color: accent }}
      >
        <span>{part.chainRole}</span>
        <span className="opacity-75">{chainLabel}</span>
      </div>

      <div className="px-3 py-2.5">
        <div className="truncate text-[12px] font-bold text-white">{part.name}</div>
        <div className="mt-0.5 truncate font-mono text-[9.5px] text-slate-400">
          : {part.typeName}
        </div>
        {part.solidIds.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1 font-mono text-[8.5px]">
            {part.solidIds.map((sid) => (
              <span key={sid} className="rounded bg-white/[0.06] px-1 text-cyan-300">
                {sid}
              </span>
            ))}
          </div>
        )}
      </div>

      <Handle
        id="out"
        type="source"
        position={Position.Right}
        style={{ backgroundColor: accent }}
        className="!h-3 !w-3 !rounded-xs !border !border-[#030508]"
      />
      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        className={HANDLE_CLASS}
      />
    </div>
  );
};

const NODE_TYPES = {
  reqNode: ReqFlowNode,
  bddNode: BddFlowNode,
  ibdNode: IbdFlowNode,
};

/* ── Inner Canvas Component (uses `useReactFlow`) ───────────────────────── */

const SysMLUnifiedCanvasInner = React.forwardRef<
  SysMLUnifiedCanvasHandle,
  SysMLUnifiedCanvasProps
>(
  (
    {
      mode,
      project,
      selectedSolidId,
      onSelectSolid,
      onUpdateProject,
      onSyncIso,
      onLoadDefaultSeed,
      onNotify,
    },
    ref
  ) => {
    const rf = useReactFlow();
    const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
    const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
    const [reqStatusFilter, setReqStatusFilter] = useState<'all' | ReqStatus>('all');
    const [bddNewRelType, setBddNewRelType] = useState<BddRelationType>('composition');
    const [ibdNewFlowNature, setIbdNewFlowNature] = useState<FlowNature>('energy');
    const [ibdFlowFilter, setIbdFlowFilter] = useState<'all' | FlowNature>('all');
    const [animateFlows, setAnimateFlows] = useState(true);

    // Local draft positions while dragging smoothly (committed on drag stop)
    const [dragPositions, setDragPositions] = useState<Record<string, { x: number; y: number }>>({});
    const titleInputRef = useRef<HTMLInputElement>(null);

    // Clear selection when switching diagram mode or project
    useEffect(() => {
      setSelectedNodeId(null);
      setSelectedEdgeId(null);
      setDragPositions({});
      const t = window.setTimeout(() => {
        rf.fitView({ padding: 0.16, duration: 220 });
      }, 40);
      return () => window.clearTimeout(t);
    }, [mode, project.id, rf]);

    const blockNames = useMemo(
      () => new Map(project.bddBlocks.map((b) => [b.id, b.name])),
      [project.bddBlocks]
    );

    const reqCountByBlock = useMemo(() => {
      const m = new Map<string, number>();
      for (const r of project.requirements) {
        for (const bid of r.satisfiedBy) m.set(bid, (m.get(bid) ?? 0) + 1);
      }
      return m;
    }, [project.requirements]);

    const highlightedBlockIds = useMemo(() => {
      if (!selectedSolidId) return new Set<string>();
      return new Set(
        project.bddBlocks
          .filter((b) => b.solidIds.includes(selectedSolidId))
          .map((b) => b.id)
      );
    }, [project.bddBlocks, selectedSolidId]);

    /* ── Build React Flow Nodes & Edges directly from `project` ── */
    const nodes: Node[] = useMemo(() => {
      if (mode === 'req') {
        const list =
          reqStatusFilter === 'all'
            ? project.requirements
            : project.requirements.filter((r) => r.status === reqStatusFilter);
        return list.map((r, idx) => ({
          id: r.id,
          type: 'reqNode',
          position: dragPositions[r.id] ??
            r.pos ?? {
              x: 48 + (idx % 3) * (REQ_CARD_W + 52),
              y: 48 + Math.floor(idx / 3) * 196,
            },
          selected: r.id === selectedNodeId,
          data: {
            req: r,
            blockNames,
            highlighted: r.satisfiedBy.some((bid) => highlightedBlockIds.has(bid)),
          } satisfies ReqNodeData,
        }));
      }

      if (mode === 'bdd') {
        return project.bddBlocks.map((b, idx) => ({
          id: b.id,
          type: 'bddNode',
          position: dragPositions[b.id] ??
            b.pos ?? {
              x: 48 + (idx % 4) * (BDD_CARD_W + 44),
              y: 48 + Math.floor(idx / 4) * 204,
            },
          selected: b.id === selectedNodeId,
          data: {
            block: b,
            highlighted: highlightedBlockIds.has(b.id),
            reqCount: reqCountByBlock.get(b.id) ?? 0,
          } satisfies BddNodeData,
        }));
      }

      return project.ibd.parts.map((p, idx) => ({
        id: p.id,
        type: 'ibdNode',
        position: dragPositions[p.id] ?? {
          x: Number.isFinite(p.x) ? p.x : 64 + (idx % 4) * (IBD_CARD_W + 52),
          y: Number.isFinite(p.y) ? p.y : 80 + Math.floor(idx / 4) * 180,
        },
        selected: p.id === selectedNodeId,
        data: {
          part: p,
          highlighted: Boolean(selectedSolidId && p.solidIds.includes(selectedSolidId)),
        } satisfies IbdNodeData,
      }));
    }, [
      mode,
      project.requirements,
      project.bddBlocks,
      project.ibd.parts,
      reqStatusFilter,
      dragPositions,
      selectedNodeId,
      blockNames,
      highlightedBlockIds,
      reqCountByBlock,
      selectedSolidId,
    ]);

    const edges: Edge[] = useMemo(() => {
      if (mode === 'req') {
        const visible = new Set(nodes.map((n) => n.id));
        return project.requirements
          .filter((r) => r.parentId && visible.has(r.id) && visible.has(r.parentId))
          .map((r) => {
            const eid = `drv:${r.parentId}->${r.id}`;
            return {
              id: eid,
              source: r.parentId!,
              target: r.id,
              label: '«deriveReqt»',
              selected: eid === selectedEdgeId,
              type: 'smoothstep',
              style: {
                stroke: eid === selectedEdgeId ? '#00F5D4' : '#38bdf8',
                strokeWidth: eid === selectedEdgeId ? 2.4 : 1.5,
                strokeDasharray: '5 4',
              },
              labelStyle: { fill: '#7dd3fc', fontSize: 9.5, fontFamily: 'monospace' },
              labelBgStyle: { fill: '#030508', fillOpacity: 0.9 },
              labelBgPadding: [4, 2] as [number, number],
              markerEnd: { type: MarkerType.Arrow, color: '#38bdf8', width: 16, height: 16 },
            };
          });
      }

      if (mode === 'bdd') {
        return project.bddRelations.map((rel) => {
          const meta = REL_META[rel.type] ?? REL_META.composition;
          const isSel = rel.id === selectedEdgeId;
          const lbl = [meta.symbol, rel.label, rel.multiplicity].filter(Boolean).join(' ');
          return {
            id: rel.id,
            source: rel.from,
            target: rel.to,
            label: lbl,
            selected: isSel,
            type: 'smoothstep',
            style: {
              stroke: isSel ? '#ffffff' : meta.color,
              strokeWidth: isSel ? 2.5 : 1.7,
              strokeDasharray: meta.dash,
            },
            labelStyle: { fill: meta.color, fontSize: 9.5, fontFamily: 'monospace' },
            labelBgStyle: { fill: '#030508', fillOpacity: 0.92 },
            labelBgPadding: [5, 2] as [number, number],
            markerEnd: {
              type: rel.type === 'generalization' ? MarkerType.Arrow : MarkerType.ArrowClosed,
              color: isSel ? '#ffffff' : meta.color,
              width: 15,
              height: 15,
            },
          };
        });
      }

      return project.ibd.connectors
        .filter((c) => ibdFlowFilter === 'all' || c.nature === ibdFlowFilter)
        .map((c) => {
          const meta = FLOW_META[c.nature] ?? FLOW_META.energy;
          const isSel = c.id === selectedEdgeId;
          return {
            id: c.id,
            source: c.fromPartId,
            target: c.toPartId,
            sourceHandle: 'out',
            targetHandle: 'in',
            label: c.label,
            selected: isSel,
            animated: animateFlows,
            type: 'smoothstep',
            style: {
              stroke: isSel ? '#ffffff' : meta.color,
              strokeWidth: isSel ? 3.2 : meta.strokeWidth,
              strokeDasharray: animateFlows ? undefined : meta.dash,
            },
            labelStyle: { fill: meta.color, fontSize: 9.5, fontFamily: 'monospace' },
            labelBgStyle: { fill: '#030508', fillOpacity: 0.92 },
            labelBgPadding: [5, 2] as [number, number],
            markerEnd: {
              type: MarkerType.ArrowClosed,
              color: isSel ? '#ffffff' : meta.color,
              width: 15,
              height: 15,
            },
          };
        });
    }, [
      mode,
      nodes,
      project.requirements,
      project.bddRelations,
      project.ibd.connectors,
      selectedEdgeId,
      ibdFlowFilter,
      animateFlows,
    ]);

    /* ── Dragging & Position Commit (`@xyflow/react` v13 NodeChangeset safe) ── */
    const onNodesChange: OnNodesChange = useCallback(
      (changeset) => {
        const list: NodeChange[] = Array.isArray(changeset)
          ? changeset
          : typeof (changeset as { toArray?: () => NodeChange[] }).toArray === 'function'
            ? (changeset as { toArray: () => NodeChange[] }).toArray()
            : [];
        const nextDraft: Record<string, { x: number; y: number }> = {};
        const committed: Record<string, { x: number; y: number }> = {};
        let hasDraft = false;
        let hasCommit = false;

        for (const ch of list) {
          if (ch.type === 'position' && ch.position) {
            if (ch.dragging) {
              nextDraft[ch.id] = ch.position;
              hasDraft = true;
            } else {
              committed[ch.id] = {
                x: Math.round(ch.position.x),
                y: Math.round(ch.position.y),
              };
              hasCommit = true;
            }
          }
        }

        if (hasDraft) {
          setDragPositions((prev) => ({ ...prev, ...nextDraft }));
        }
        if (hasCommit) {
          setDragPositions((prev) => {
            const copy = { ...prev };
            for (const id of Object.keys(committed)) delete copy[id];
            return copy;
          });
          onUpdateProject((p) => {
            if (mode === 'req') {
              return {
                ...p,
                requirements: p.requirements.map((r) =>
                  committed[r.id] ? { ...r, pos: committed[r.id] } : r
                ),
              };
            }
            if (mode === 'bdd') {
              return {
                ...p,
                bddBlocks: p.bddBlocks.map((b) =>
                  committed[b.id] ? { ...b, pos: committed[b.id] } : b
                ),
              };
            }
            return {
              ...p,
              ibd: {
                ...p.ibd,
                parts: p.ibd.parts.map((pt) =>
                  committed[pt.id]
                    ? { ...pt, x: committed[pt.id].x, y: committed[pt.id].y }
                    : pt
                ),
              },
            };
          });
        }
      },
      [mode, onUpdateProject]
    );

    /* ── Handle-to-Handle Real Connection Creation ── */
    const onConnect = useCallback(
      (conn: Connection) => {
        if (!conn.source || !conn.target || conn.source === conn.target) return;
        const src = conn.source;
        const tgt = conn.target;

        if (mode === 'req') {
          onUpdateProject((p) => ({
            ...p,
            updatedAt: new Date().toISOString(),
            requirements: p.requirements.map((r) =>
              r.id === tgt ? { ...r, parentId: src } : r
            ),
          }));
          onNotify(`«deriveReqt» créé : ${src} → ${tgt}`);
          return;
        }

        if (mode === 'bdd') {
          const exists = project.bddRelations.some(
            (r) => r.from === src && r.to === tgt && r.type === bddNewRelType
          );
          if (exists) return;
          const newId = `REL-${Date.now().toString(36).slice(-4).toUpperCase()}`;
          onUpdateProject((p) => ({
            ...p,
            updatedAt: new Date().toISOString(),
            bddRelations: [
              ...p.bddRelations,
              { id: newId, from: src, to: tgt, type: bddNewRelType, multiplicity: '1' },
            ],
          }));
          setSelectedNodeId(null);
          setSelectedEdgeId(newId);
          onNotify(`${REL_META[bddNewRelType].label} créée.`);
          return;
        }

        const newId = `CON-${Date.now().toString(36).slice(-4).toUpperCase()}`;
        const defaultLabel =
          ibdNewFlowNature === 'energy'
            ? 'Énergie (C, ω)'
            : ibdNewFlowNature === 'matter'
              ? 'Flux matière'
              : 'Signal commande';
        onUpdateProject((p) => ({
          ...p,
          updatedAt: new Date().toISOString(),
          ibd: {
            ...p.ibd,
            connectors: [
              ...p.ibd.connectors,
              {
                id: newId,
                fromPartId: src,
                fromPortId: 'out',
                toPartId: tgt,
                toPortId: 'in',
                nature: ibdNewFlowNature,
                label: defaultLabel,
                subType: FLOW_META[ibdNewFlowNature].label,
              },
            ],
          },
        }));
        setSelectedNodeId(null);
        setSelectedEdgeId(newId);
        onNotify(`Flux ${FLOW_META[ibdNewFlowNature].label} connecté.`);
      },
      [mode, project.bddRelations, bddNewRelType, ibdNewFlowNature, onUpdateProject, onNotify]
    );

    /* ── Add Element & Auto-Layout (exposed to top toolbar via ref) ── */
    const addElement = useCallback(() => {
      const offset = ((nodes.length % 5) * 32) + 80;
      if (mode === 'req') {
        const nextNum = project.requirements.length + 1;
        const id = `REQ-${nextNum}.0`;
        const created: SysMLRequirement = {
          id,
          title: `Nouvelle exigence ${nextNum}`,
          text: 'Décrire la fonction ou contrainte attendue.',
          type: 'Fonctionnelle',
          criterion: 'Critère mesurable',
          status: 'À vérifier',
          satisfiedBy: [],
          verifiedBy: 'Simulation',
          pos: { x: offset + 120, y: offset + 40 },
        };
        onUpdateProject((p) => ({
          ...p,
          updatedAt: new Date().toISOString(),
          requirements: [...p.requirements, created],
        }));
        setSelectedEdgeId(null);
        setSelectedNodeId(id);
        window.setTimeout(() => titleInputRef.current?.select(), 60);
        return;
      }

      if (mode === 'bdd') {
        const nextNum = project.bddBlocks.length + 1;
        const id = `BLK-${Date.now().toString(36).slice(-4).toUpperCase()}`;
        const created: SysMLBddBlock = {
          id,
          name: `Bloc ${nextNum}`,
          stereotype: project.bddBlocks.length === 0 ? 'system' : 'subsystem',
          solidIds: [],
          values: [{ name: 'masse', value: 1.0, unit: 'kg', editable: true }],
          operations: [],
          parts: [],
          pos: { x: offset + 120, y: offset + 40 },
        };
        onUpdateProject((p) => ({
          ...p,
          updatedAt: new Date().toISOString(),
          bddBlocks: [...p.bddBlocks, created],
        }));
        setSelectedEdgeId(null);
        setSelectedNodeId(id);
        window.setTimeout(() => titleInputRef.current?.select(), 60);
        return;
      }

      const nextNum = project.ibd.parts.length + 1;
      const id = `PART-${Date.now().toString(36).slice(-4).toUpperCase()}`;
      const linkedBlk = project.bddBlocks[0];
      const created: SysMLIbdPart = {
        id,
        name: `Sous-système ${nextNum}`,
        typeName: linkedBlk?.name ?? 'Bloc',
        blockId: linkedBlk?.id ?? 'BLK-1',
        solidIds: [],
        chain: 'energie',
        chainRole: 'transmettre',
        x: offset + 100,
        y: offset + 80,
        width: IBD_CARD_W,
        height: 96,
        ports: [
          { id: 'in', name: 'in', kind: 'FlowPort', side: 'left', offsetPct: 50, direction: 'in', nature: 'energy' },
          { id: 'out', name: 'out', kind: 'FlowPort', side: 'right', offsetPct: 50, direction: 'out', nature: 'energy' },
        ],
      };
      onUpdateProject((p) => ({
        ...p,
        updatedAt: new Date().toISOString(),
        ibd: { ...p.ibd, parts: [...p.ibd.parts, created] },
      }));
      setSelectedEdgeId(null);
      setSelectedNodeId(id);
      window.setTimeout(() => titleInputRef.current?.select(), 60);
    }, [mode, nodes.length, project.requirements.length, project.bddBlocks, project.ibd.parts.length, onUpdateProject]);

    const runAutoLayout = useCallback(() => {
      setDragPositions({});
      onUpdateProject((p) => {
        if (mode === 'req') {
          return { ...p, requirements: autoLayoutRequirements(p.requirements) };
        }
        if (mode === 'bdd') {
          return { ...p, bddBlocks: autoLayoutBddBlocks(p.bddBlocks, p.bddRelations) };
        }
        return { ...p, ibd: { ...p.ibd, parts: autoLayoutIbdParts(p.ibd.parts) } };
      });
      window.setTimeout(() => rf.fitView({ padding: 0.16, duration: 280 }), 40);
      onNotify(`Auto-layout ${mode.toUpperCase()} appliqué.`);
    }, [mode, onUpdateProject, rf, onNotify]);

    useImperativeHandle(
      ref,
      () => ({
        addElement,
        runAutoLayout,
        fit: () => rf.fitView({ padding: 0.16, duration: 240 }),
      }),
      [addElement, runAutoLayout, rf]
    );

    /* ── Delete Selected Node or Edge (button + Delete/Backspace key) ── */
    const deleteSelected = useCallback(() => {
      if (selectedNodeId) {
        const id = selectedNodeId;
        setSelectedNodeId(null);
        onUpdateProject((p) => {
          if (mode === 'req') {
            return {
              ...p,
              requirements: p.requirements
                .filter((r) => r.id !== id)
                .map((r) => (r.parentId === id ? { ...r, parentId: undefined } : r)),
            };
          }
          if (mode === 'bdd') {
            return {
              ...p,
              bddBlocks: p.bddBlocks.filter((b) => b.id !== id),
              bddRelations: p.bddRelations.filter((rel) => rel.from !== id && rel.to !== id),
              requirements: p.requirements.map((r) => ({
                ...r,
                satisfiedBy: r.satisfiedBy.filter((bid) => bid !== id),
              })),
            };
          }
          return {
            ...p,
            ibd: {
              ...p.ibd,
              parts: p.ibd.parts.filter((pt) => pt.id !== id),
              connectors: p.ibd.connectors.filter(
                (c) => c.fromPartId !== id && c.toPartId !== id
              ),
            },
          };
        });
        onNotify(`Élément ${id} supprimé.`);
        return;
      }

      if (selectedEdgeId) {
        const eid = selectedEdgeId;
        setSelectedEdgeId(null);
        onUpdateProject((p) => {
          if (mode === 'req' && eid.startsWith('drv:')) {
            const targetId = eid.split('->')[1];
            return {
              ...p,
              requirements: p.requirements.map((r) =>
                r.id === targetId ? { ...r, parentId: undefined } : r
              ),
            };
          }
          if (mode === 'bdd') {
            return {
              ...p,
              bddRelations: p.bddRelations.filter((rel) => rel.id !== eid),
            };
          }
          return {
            ...p,
            ibd: {
              ...p.ibd,
              connectors: p.ibd.connectors.filter((c) => c.id !== eid),
            },
          };
        });
        onNotify('Connexion supprimée.');
      }
    }, [mode, selectedNodeId, selectedEdgeId, onUpdateProject, onNotify]);

    const duplicateSelectedNode = useCallback(() => {
      if (!selectedNodeId) return;
      if (mode === 'req') {
        const orig = project.requirements.find((r) => r.id === selectedNodeId);
        if (!orig) return;
        const id = `REQ-${project.requirements.length + 1}.0`;
        const copy: SysMLRequirement = {
          ...orig,
          id,
          title: `${orig.title} (copie)`,
          pos: { x: (orig.pos?.x ?? 80) + 36, y: (orig.pos?.y ?? 80) + 36 },
        };
        onUpdateProject((p) => ({ ...p, requirements: [...p.requirements, copy] }));
        setSelectedNodeId(id);
      } else if (mode === 'bdd') {
        const orig = project.bddBlocks.find((b) => b.id === selectedNodeId);
        if (!orig) return;
        const id = `BLK-${Date.now().toString(36).slice(-4).toUpperCase()}`;
        const copy: SysMLBddBlock = {
          ...orig,
          id,
          name: `${orig.name} (2)`,
          values: orig.values.map((v) => ({ ...v })),
          operations: [...orig.operations],
          solidIds: [...orig.solidIds],
          pos: { x: (orig.pos?.x ?? 80) + 36, y: (orig.pos?.y ?? 80) + 36 },
        };
        onUpdateProject((p) => ({ ...p, bddBlocks: [...p.bddBlocks, copy] }));
        setSelectedNodeId(id);
      } else {
        const orig = project.ibd.parts.find((pt) => pt.id === selectedNodeId);
        if (!orig) return;
        const id = `PART-${Date.now().toString(36).slice(-4).toUpperCase()}`;
        const copy: SysMLIbdPart = {
          ...orig,
          id,
          name: `${orig.name} (2)`,
          x: orig.x + 36,
          y: orig.y + 36,
        };
        onUpdateProject((p) => ({
          ...p,
          ibd: { ...p.ibd, parts: [...p.ibd.parts, copy] },
        }));
        setSelectedNodeId(id);
      }
    }, [mode, selectedNodeId, project.requirements, project.bddBlocks, project.ibd.parts, onUpdateProject]);

    useEffect(() => {
      const onKey = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (e.key === 'Escape') {
          setSelectedNodeId(null);
          setSelectedEdgeId(null);
        } else if (
          (e.key === 'Delete' || e.key === 'Backspace') &&
          (selectedNodeId || selectedEdgeId)
        ) {
          e.preventDefault();
          deleteSelected();
        }
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, [selectedNodeId, selectedEdgeId, deleteSelected]);

    /* ── Selected Entities for Contextual Inspector ── */
    const selReq =
      mode === 'req' && selectedNodeId
        ? project.requirements.find((r) => r.id === selectedNodeId) ?? null
        : null;
    const selBlock =
      mode === 'bdd' && selectedNodeId
        ? project.bddBlocks.find((b) => b.id === selectedNodeId) ?? null
        : null;
    const selPart =
      mode === 'ibd' && selectedNodeId
        ? project.ibd.parts.find((pt) => pt.id === selectedNodeId) ?? null
        : null;
    const selBddRel: SysMLBddRelation | null =
      mode === 'bdd' && selectedEdgeId
        ? project.bddRelations.find((r) => r.id === selectedEdgeId) ?? null
        : null;
    const selIbdConn: SysMLIbdConnector | null =
      mode === 'ibd' && selectedEdgeId
        ? project.ibd.connectors.find((c) => c.id === selectedEdgeId) ?? null
        : null;
    const selReqEdge = mode === 'req' && selectedEdgeId?.startsWith('drv:') ? selectedEdgeId : null;

    const inspectorOpen = Boolean(
      selReq || selBlock || selPart || selBddRel || selIbdConn || selReqEdge
    );

    const isEmpty =
      (mode === 'req' && project.requirements.length === 0) ||
      (mode === 'bdd' && project.bddBlocks.length === 0) ||
      (mode === 'ibd' && project.ibd.parts.length === 0);

    return (
      <div className="relative flex h-full w-full overflow-hidden bg-[#030508]">
        {/* Full-bleed React Flow Canvas */}
        <div className="relative min-w-0 flex-1">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            onNodesChange={onNodesChange}
            onNodeDragStop={(_, node) => {
              const x = Math.round(node.position.x);
              const y = Math.round(node.position.y);
              setDragPositions((prev) => {
                if (!(node.id in prev)) return prev;
                const copy = { ...prev };
                delete copy[node.id];
                return copy;
              });
              onUpdateProject((p) => {
                if (mode === 'req') {
                  return {
                    ...p,
                    requirements: p.requirements.map((r) =>
                      r.id === node.id ? { ...r, pos: { x, y } } : r
                    ),
                  };
                }
                if (mode === 'bdd') {
                  return {
                    ...p,
                    bddBlocks: p.bddBlocks.map((b) =>
                      b.id === node.id ? { ...b, pos: { x, y } } : b
                    ),
                  };
                }
                return {
                  ...p,
                  ibd: {
                    ...p.ibd,
                    parts: p.ibd.parts.map((pt) =>
                      pt.id === node.id ? { ...pt, x, y } : pt
                    ),
                  },
                };
              });
            }}
            onConnect={onConnect}
            onNodeClick={(_, node) => {
              setSelectedEdgeId(null);
              setSelectedNodeId(node.id);
              if (mode === 'bdd') {
                const blk = project.bddBlocks.find((b) => b.id === node.id);
                if (blk?.solidIds[0]) onSelectSolid(blk.solidIds[0]);
              }
            }}
            onNodeDoubleClick={(_, node) => {
              setSelectedEdgeId(null);
              setSelectedNodeId(node.id);
              window.setTimeout(() => titleInputRef.current?.select(), 50);
            }}
            onEdgeClick={(_, edge) => {
              setSelectedNodeId(null);
              setSelectedEdgeId(edge.id);
            }}
            onPaneClick={() => {
              setSelectedNodeId(null);
              setSelectedEdgeId(null);
            }}
            snapToGrid
            snapGrid={[16, 16]}
            fitView
            fitViewOptions={{ padding: 0.16 }}
            minZoom={0.22}
            maxZoom={2.2}
            proOptions={{ hideAttribution: true }}
            deleteKeyCode={null}
            className="bg-[#030508]"
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={20}
              size={1}
              color="rgba(148, 163, 184, 0.18)"
            />
            <Controls
              showInteractive={false}
              className="!border !border-white/10 !bg-[#090e18]/92 !shadow-xl [&>button]:!border-white/10 [&>button]:!bg-transparent [&>button]:!text-slate-300 [&>button:hover]:!bg-white/10"
            />
            {!isEmpty && (
              <MiniMap
                pannable
                zoomable
                maskColor="rgba(3,5,8,0.72)"
                nodeColor={(n) => {
                  if (mode === 'req') return '#38bdf8';
                  if (mode === 'bdd') return '#00F5D4';
                  const pt = (n.data as IbdNodeData | undefined)?.part;
                  return pt?.chain === 'energie' ? '#f59e0b' : '#10b981';
                }}
                className="!hidden !rounded-lg !border !border-white/10 !bg-[#070b12]/90 md:!block"
              />
            )}
          </ReactFlow>

          {/* Compact floating context pill (top-left, single line, zero clutter) */}
          {!isEmpty && (
            <div className="pointer-events-auto absolute left-3 top-3 z-10 flex items-center gap-1 rounded-lg border border-white/10 bg-[#080c14]/90 p-1 backdrop-blur-md font-mono text-[10px]">
              {mode === 'req' &&
                (['all', 'Vérifié', 'À vérifier', 'Non conforme'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setReqStatusFilter(st)}
                    className={`rounded px-2 py-0.5 transition cursor-pointer ${
                      reqStatusFilter === st
                        ? 'bg-[#00F5D4]/18 text-[#00F5D4]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {st === 'all' ? `Tous (${project.requirements.length})` : st}
                  </button>
                ))}

              {mode === 'bdd' && (
                <>
                  <span className="px-1.5 text-slate-500">Lien :</span>
                  {(['composition', 'aggregation', 'association', 'generalization'] as BddRelationType[]).map(
                    (rt) => (
                      <button
                        key={rt}
                        type="button"
                        onClick={() => setBddNewRelType(rt)}
                        title={`Relier 2 blocs en ${REL_META[rt].label}`}
                        className={`rounded px-1.5 py-0.5 transition cursor-pointer ${
                          bddNewRelType === rt
                            ? 'bg-white/12 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <span style={{ color: REL_META[rt].color }}>{REL_META[rt].symbol}</span>{' '}
                        {REL_META[rt].label.slice(0, 5)}
                      </button>
                    )
                  )}
                </>
              )}

              {mode === 'ibd' && (
                <>
                  <button
                    type="button"
                    onClick={() => setAnimateFlows((v) => !v)}
                    title={animateFlows ? 'Pause flux' : 'Animer flux'}
                    className="inline-flex h-5 w-5 items-center justify-center rounded bg-white/[0.06] text-slate-200 hover:bg-white/15 cursor-pointer"
                  >
                    {animateFlows ? <Pause className="h-2.5 w-2.5" /> : <Play className="h-2.5 w-2.5" />}
                  </button>
                  {(
                    [
                      { id: 'all', lbl: 'Tous', Icon: null, cls: 'text-slate-200' },
                      { id: 'energy', lbl: 'Énergie', Icon: Zap, cls: 'text-amber-300' },
                      { id: 'matter', lbl: 'Matière', Icon: Droplets, cls: 'text-sky-300' },
                      { id: 'information', lbl: 'Info', Icon: Radio, cls: 'text-emerald-300' },
                    ] as const
                  ).map(({ id, lbl, Icon, cls }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setIbdFlowFilter(id);
                        if (id !== 'all') setIbdNewFlowNature(id);
                      }}
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition cursor-pointer ${
                        ibdFlowFilter === id ? `bg-white/12 ${cls}` : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {Icon && <Icon className="h-2.5 w-2.5" />}
                      {lbl}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}

          {/* Subtle bottom-center micro hint */}
          {!isEmpty && !inspectorOpen && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 hidden -translate-x-1/2 rounded-full border border-white/[0.06] bg-[#070b12]/80 px-3 py-1 font-mono text-[9.5px] text-slate-500 sm:block">
              Glisser un point ● vers un autre pour relier · Cliquer pour éditer · Suppr pour effacer
            </div>
          )}

          {/* Clean floating empty-canvas quick-start (3 buttons, zero wall of text) */}
          {isEmpty && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4">
              <div className="pointer-events-auto flex flex-col items-center gap-3 rounded-2xl border border-white/12 bg-[#080c15]/94 px-6 py-5 shadow-2xl backdrop-blur-md">
                <div className="font-mono text-xs font-semibold text-white">
                  Diagramme {mode.toUpperCase()} vide
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={addElement}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#00F5D4] px-3 py-1.5 text-xs font-bold text-slate-950 hover:brightness-110 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {mode === 'req' ? 'Exigence' : mode === 'bdd' ? 'Bloc' : 'Sous-bloc'}
                  </button>
                  <button
                    type="button"
                    onClick={onSyncIso}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/12 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Sync ISO 3952
                  </button>
                  <button
                    type="button"
                    onClick={onLoadDefaultSeed}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
                  >
                    <Database className="h-3.5 w-3.5" />
                    Exemple EPS
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── Contextual Slide-In Inspector (ONLY mounted when selected) ── */}
        {inspectorOpen && (
          <aside className="z-20 flex h-full w-[292px] shrink-0 flex-col border-l border-white/10 bg-[#070b13] text-xs">
            <div className="flex h-10 shrink-0 items-center justify-between border-b border-white/[0.08] px-3">
              <span className="truncate font-mono text-[10.5px] font-semibold text-[#00F5D4]">
                {selReq
                  ? selReq.id
                  : selBlock
                    ? `«${selBlock.stereotype}»`
                    : selPart
                      ? selPart.id
                      : selBddRel
                        ? 'Relation BDD'
                        : selIbdConn
                          ? 'Flux MEI'
                          : '«deriveReqt»'}
              </span>
              <div className="flex items-center gap-1">
                {selectedNodeId && (
                  <button
                    type="button"
                    onClick={duplicateSelectedNode}
                    title="Dupliquer"
                    className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={deleteSelected}
                  title="Supprimer (Suppr)"
                  className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedNodeId(null);
                    setSelectedEdgeId(null);
                  }}
                  title="Fermer (Échap)"
                  className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
              {/* REQ Inspector */}
              {selReq && (
                <>
                  <Field label="Titre">
                    <input
                      ref={titleInputRef}
                      type="text"
                      value={selReq.title}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          requirements: p.requirements.map((r) =>
                            r.id === selReq.id ? { ...r, title: e.target.value } : r
                          ),
                        }))
                      }
                      className={INPUT_CLS}
                    />
                  </Field>

                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Type">
                      <select
                        value={selReq.type}
                        onChange={(e) =>
                          onUpdateProject((p) => ({
                            ...p,
                            requirements: p.requirements.map((r) =>
                              r.id === selReq.id ? { ...r, type: e.target.value as ReqType } : r
                            ),
                          }))
                        }
                        className={INPUT_CLS}
                      >
                        {(['Fonctionnelle', 'Performance', 'Contrainte', 'Sécurité'] as ReqType[]).map(
                          (t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          )
                        )}
                      </select>
                    </Field>
                    <Field label="Statut">
                      <select
                        value={selReq.status}
                        onChange={(e) =>
                          onUpdateProject((p) => ({
                            ...p,
                            requirements: p.requirements.map((r) =>
                              r.id === selReq.id ? { ...r, status: e.target.value as ReqStatus } : r
                            ),
                          }))
                        }
                        className={INPUT_CLS}
                      >
                        {(['Vérifié', 'Partiel', 'À vérifier', 'Non conforme'] as ReqStatus[]).map(
                          (s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          )
                        )}
                      </select>
                    </Field>
                  </div>

                  <Field label="Spécification">
                    <textarea
                      rows={3}
                      value={selReq.text}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          requirements: p.requirements.map((r) =>
                            r.id === selReq.id ? { ...r, text: e.target.value } : r
                          ),
                        }))
                      }
                      className={`${INPUT_CLS} h-auto py-1.5`}
                    />
                  </Field>

                  <div className="grid grid-cols-3 gap-1.5">
                    <Field label="Cible">
                      <input
                        type="number"
                        step="any"
                        value={selReq.targetValue ?? ''}
                        onChange={(e) => {
                          const v = e.target.value === '' ? undefined : Number(e.target.value);
                          onUpdateProject((p) => ({
                            ...p,
                            requirements: p.requirements.map((r) =>
                              r.id === selReq.id ? { ...r, targetValue: v } : r
                            ),
                          }));
                        }}
                        className={INPUT_CLS}
                      />
                    </Field>
                    <Field label="Unité">
                      <input
                        type="text"
                        value={selReq.unit ?? ''}
                        onChange={(e) =>
                          onUpdateProject((p) => ({
                            ...p,
                            requirements: p.requirements.map((r) =>
                              r.id === selReq.id ? { ...r, unit: e.target.value } : r
                            ),
                          }))
                        }
                        className={INPUT_CLS}
                      />
                    </Field>
                    <Field label="Op.">
                      <select
                        value={selReq.comparator ?? '<='}
                        onChange={(e) =>
                          onUpdateProject((p) => ({
                            ...p,
                            requirements: p.requirements.map((r) =>
                              r.id === selReq.id
                                ? {
                                    ...r,
                                    comparator: e.target.value as SysMLRequirement['comparator'],
                                  }
                                : r
                            ),
                          }))
                        }
                        className={INPUT_CLS}
                      >
                        <option value="<=">≤</option>
                        <option value=">=">≥</option>
                        <option value="==">=</option>
                        <option value="range">±</option>
                      </select>
                    </Field>
                  </div>

                  <Field label="Parent «deriveReqt»">
                    <select
                      value={selReq.parentId ?? ''}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          requirements: p.requirements.map((r) =>
                            r.id === selReq.id
                              ? { ...r, parentId: e.target.value || undefined }
                              : r
                          ),
                        }))
                      }
                      className={INPUT_CLS}
                    >
                      <option value="">Aucun (racine)</option>
                      {project.requirements
                        .filter((r) => r.id !== selReq.id)
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.id} · {r.title}
                          </option>
                        ))}
                    </select>
                  </Field>

                  <Field label="Blocs «satisfy»">
                    <div className="flex flex-wrap gap-1">
                      {project.bddBlocks.map((b) => {
                        const on = selReq.satisfiedBy.includes(b.id);
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() =>
                              onUpdateProject((p) => ({
                                ...p,
                                requirements: p.requirements.map((r) =>
                                  r.id === selReq.id
                                    ? {
                                        ...r,
                                        satisfiedBy: on
                                          ? r.satisfiedBy.filter((id) => id !== b.id)
                                          : [...r.satisfiedBy, b.id],
                                      }
                                    : r
                                ),
                              }))
                            }
                            className={`rounded border px-2 py-0.5 font-mono text-[10px] transition cursor-pointer ${
                              on
                                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                                : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                            }`}
                          >
                            {b.name}
                          </button>
                        );
                      })}
                      {project.bddBlocks.length === 0 && (
                        <span className="text-[10.5px] text-slate-500">Aucun bloc BDD.</span>
                      )}
                    </div>
                  </Field>
                </>
              )}

              {/* BDD Block Inspector */}
              {selBlock && (
                <>
                  <Field label="Nom du bloc">
                    <input
                      ref={titleInputRef}
                      type="text"
                      value={selBlock.name}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          bddBlocks: p.bddBlocks.map((b) =>
                            b.id === selBlock.id ? { ...b, name: e.target.value } : b
                          ),
                        }))
                      }
                      className={INPUT_CLS}
                    />
                  </Field>

                  <Field label="Stéréotype">
                    <select
                      value={selBlock.stereotype}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          bddBlocks: p.bddBlocks.map((b) =>
                            b.id === selBlock.id
                              ? { ...b, stereotype: e.target.value as BlockStereotype }
                              : b
                          ),
                        }))
                      }
                      className={INPUT_CLS}
                    >
                      {(
                        [
                          'system',
                          'subsystem',
                          'actuator',
                          'sensor',
                          'mechanical',
                          'controller',
                          'power',
                        ] as BlockStereotype[]
                      ).map((st) => (
                        <option key={st} value={st}>
                          «{st}»
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Solides ISO 3952 liés">
                    <div className="flex flex-wrap gap-1">
                      {project.solids.map((s) => {
                        const on = selBlock.solidIds.includes(s.id);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() =>
                              onUpdateProject((p) => ({
                                ...p,
                                bddBlocks: p.bddBlocks.map((b) =>
                                  b.id === selBlock.id
                                    ? {
                                        ...b,
                                        solidIds: on
                                          ? b.solidIds.filter((id) => id !== s.id)
                                          : [...b.solidIds, s.id],
                                      }
                                    : b
                                ),
                              }))
                            }
                            className={`rounded border px-2 py-0.5 font-mono text-[10px] transition cursor-pointer ${
                              on
                                ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                                : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                            }`}
                          >
                            {s.id}
                          </button>
                        );
                      })}
                    </div>
                  </Field>

                  {/* Editable Values */}
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span className="font-mono text-[9.5px] uppercase tracking-wider text-slate-400">
                        Valeurs ({selBlock.values.length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProject((p) => ({
                            ...p,
                            bddBlocks: p.bddBlocks.map((b) =>
                              b.id === selBlock.id
                                ? {
                                    ...b,
                                    values: [
                                      ...b.values,
                                      { name: 'param', value: 0, unit: '', editable: true },
                                    ],
                                  }
                                : b
                            ),
                          }))
                        }
                        className="inline-flex items-center gap-0.5 font-mono text-[10px] text-[#00F5D4] hover:underline cursor-pointer"
                      >
                        <Plus className="h-3 w-3" /> Ajouter
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {selBlock.values.map((v, idx) => (
                        <div key={idx} className="grid grid-cols-[1fr_56px_44px_20px] gap-1">
                          <input
                            type="text"
                            value={v.name}
                            onChange={(e) =>
                              onUpdateProject((p) => ({
                                ...p,
                                bddBlocks: p.bddBlocks.map((b) =>
                                  b.id === selBlock.id
                                    ? {
                                        ...b,
                                        values: b.values.map((x, i) =>
                                          i === idx ? { ...x, name: e.target.value } : x
                                        ),
                                      }
                                    : b
                                ),
                              }))
                            }
                            className={`${INPUT_CLS} px-1.5 font-mono text-[10.5px]`}
                          />
                          <input
                            type="text"
                            value={v.value}
                            onChange={(e) => {
                              const num = Number(e.target.value);
                              const nextVal =
                                e.target.value !== '' && Number.isFinite(num)
                                  ? num
                                  : e.target.value;
                              onUpdateProject((p) => ({
                                ...p,
                                bddBlocks: p.bddBlocks.map((b) =>
                                  b.id === selBlock.id
                                    ? {
                                        ...b,
                                        values: b.values.map((x, i) =>
                                          i === idx ? { ...x, value: nextVal } : x
                                        ),
                                      }
                                    : b
                                ),
                              }));
                            }}
                            className={`${INPUT_CLS} px-1.5 font-mono text-[10.5px]`}
                          />
                          <input
                            type="text"
                            value={v.unit}
                            placeholder="u."
                            onChange={(e) =>
                              onUpdateProject((p) => ({
                                ...p,
                                bddBlocks: p.bddBlocks.map((b) =>
                                  b.id === selBlock.id
                                    ? {
                                        ...b,
                                        values: b.values.map((x, i) =>
                                          i === idx ? { ...x, unit: e.target.value } : x
                                        ),
                                      }
                                    : b
                                ),
                              }))
                            }
                            className={`${INPUT_CLS} px-1.5 font-mono text-[10.5px]`}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateProject((p) => ({
                                ...p,
                                bddBlocks: p.bddBlocks.map((b) =>
                                  b.id === selBlock.id
                                    ? { ...b, values: b.values.filter((_, i) => i !== idx) }
                                    : b
                                ),
                              }))
                            }
                            className="flex items-center justify-center text-slate-500 hover:text-rose-400 cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Editable Operations */}
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span className="font-mono text-[9.5px] uppercase tracking-wider text-slate-400">
                        Opérations ({selBlock.operations.length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProject((p) => ({
                            ...p,
                            bddBlocks: p.bddBlocks.map((b) =>
                              b.id === selBlock.id
                                ? { ...b, operations: [...b.operations, 'executer()'] }
                                : b
                            ),
                          }))
                        }
                        className="inline-flex items-center gap-0.5 font-mono text-[10px] text-[#00F5D4] hover:underline cursor-pointer"
                      >
                        <Plus className="h-3 w-3" /> Ajouter
                      </button>
                    </div>
                    <div className="space-y-1">
                      {selBlock.operations.map((op, idx) => (
                        <div key={idx} className="flex gap-1">
                          <input
                            type="text"
                            value={op}
                            onChange={(e) =>
                              onUpdateProject((p) => ({
                                ...p,
                                bddBlocks: p.bddBlocks.map((b) =>
                                  b.id === selBlock.id
                                    ? {
                                        ...b,
                                        operations: b.operations.map((x, i) =>
                                          i === idx ? e.target.value : x
                                        ),
                                      }
                                    : b
                                ),
                              }))
                            }
                            className={`${INPUT_CLS} font-mono text-[10.5px]`}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateProject((p) => ({
                                ...p,
                                bddBlocks: p.bddBlocks.map((b) =>
                                  b.id === selBlock.id
                                    ? { ...b, operations: b.operations.filter((_, i) => i !== idx) }
                                    : b
                                ),
                              }))
                            }
                            className="px-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* IBD Part Inspector */}
              {selPart && (
                <>
                  <Field label="Nom">
                    <input
                      ref={titleInputRef}
                      type="text"
                      value={selPart.name}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          ibd: {
                            ...p.ibd,
                            parts: p.ibd.parts.map((pt) =>
                              pt.id === selPart.id ? { ...pt, name: e.target.value } : pt
                            ),
                          },
                        }))
                      }
                      className={INPUT_CLS}
                    />
                  </Field>
                  <Field label="Type (: Bloc)">
                    <input
                      type="text"
                      value={selPart.typeName}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          ibd: {
                            ...p.ibd,
                            parts: p.ibd.parts.map((pt) =>
                              pt.id === selPart.id ? { ...pt, typeName: e.target.value } : pt
                            ),
                          },
                        }))
                      }
                      className={INPUT_CLS}
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Chaîne">
                      <select
                        value={selPart.chain}
                        onChange={(e) =>
                          onUpdateProject((p) => ({
                            ...p,
                            ibd: {
                              ...p.ibd,
                              parts: p.ibd.parts.map((pt) =>
                                pt.id === selPart.id
                                  ? { ...pt, chain: e.target.value as SysMLIbdPart['chain'] }
                                  : pt
                              ),
                            },
                          }))
                        }
                        className={INPUT_CLS}
                      >
                        <option value="energie">Énergie</option>
                        <option value="information">Information</option>
                        <option value="externe">Externe</option>
                      </select>
                    </Field>
                    <Field label="Fonction">
                      <select
                        value={selPart.chainRole}
                        onChange={(e) =>
                          onUpdateProject((p) => ({
                            ...p,
                            ibd: {
                              ...p.ibd,
                              parts: p.ibd.parts.map((pt) =>
                                pt.id === selPart.id
                                  ? { ...pt, chainRole: e.target.value as ChainRole }
                                  : pt
                              ),
                            },
                          }))
                        }
                        className={INPUT_CLS}
                      >
                        {CHAIN_ROLES.map((cr) => (
                          <option key={cr} value={cr}>
                            {cr}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                </>
              )}

              {/* BDD Edge Inspector */}
              {selBddRel && (
                <>
                  <Field label="Type de relation">
                    <select
                      value={selBddRel.type}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          bddRelations: p.bddRelations.map((r) =>
                            r.id === selBddRel.id
                              ? { ...r, type: e.target.value as BddRelationType }
                              : r
                          ),
                        }))
                      }
                      className={INPUT_CLS}
                    >
                      {(['composition', 'aggregation', 'association', 'generalization'] as BddRelationType[]).map(
                        (rt) => (
                          <option key={rt} value={rt}>
                            {REL_META[rt].symbol} {REL_META[rt].label}
                          </option>
                        )
                      )}
                    </select>
                  </Field>
                  <Field label="Libellé">
                    <input
                      type="text"
                      value={selBddRel.label ?? ''}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          bddRelations: p.bddRelations.map((r) =>
                            r.id === selBddRel.id ? { ...r, label: e.target.value } : r
                          ),
                        }))
                      }
                      className={INPUT_CLS}
                    />
                  </Field>
                  <Field label="Multiplicité">
                    <input
                      type="text"
                      value={selBddRel.multiplicity ?? ''}
                      placeholder="1, 0..*, 2"
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          bddRelations: p.bddRelations.map((r) =>
                            r.id === selBddRel.id ? { ...r, multiplicity: e.target.value } : r
                          ),
                        }))
                      }
                      className={INPUT_CLS}
                    />
                  </Field>
                </>
              )}

              {/* IBD Flow Inspector */}
              {selIbdConn && (
                <>
                  <Field label="Nature du flux (MEI)">
                    <select
                      value={selIbdConn.nature}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          ibd: {
                            ...p.ibd,
                            connectors: p.ibd.connectors.map((c) =>
                              c.id === selIbdConn.id
                                ? { ...c, nature: e.target.value as FlowNature }
                                : c
                            ),
                          },
                        }))
                      }
                      className={INPUT_CLS}
                    >
                      <option value="energy">⚡ Énergie</option>
                      <option value="matter">● Matière</option>
                      <option value="information">〰 Information</option>
                    </select>
                  </Field>
                  <Field label="Libellé du flux">
                    <input
                      type="text"
                      value={selIbdConn.label}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          ibd: {
                            ...p.ibd,
                            connectors: p.ibd.connectors.map((c) =>
                              c.id === selIbdConn.id ? { ...c, label: e.target.value } : c
                            ),
                          },
                        }))
                      }
                      className={INPUT_CLS}
                    />
                  </Field>
                </>
              )}

              {selReqEdge && (
                <div className="space-y-2 text-slate-300">
                  <div className="font-mono text-[11px]">
                    Lien de dérivation <span className="text-sky-300">{selReqEdge.slice(4)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={deleteSelected}
                    className="w-full rounded-md border border-rose-500/40 bg-rose-500/15 py-1.5 font-mono text-[11px] text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                  >
                    Supprimer ce lien
                  </button>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    );
  }
);

SysMLUnifiedCanvasInner.displayName = 'SysMLUnifiedCanvasInner';

const INPUT_CLS =
  'h-7 w-full rounded-md border border-white/10 bg-[#0d1320] px-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-[#00F5D4]/60 focus:outline-none';

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block">
    <span className="mb-1 block font-mono text-[9.5px] uppercase tracking-wider text-slate-400">
      {label}
    </span>
    {children}
  </label>
);

export const SysMLUnifiedCanvas = React.forwardRef<
  SysMLUnifiedCanvasHandle,
  SysMLUnifiedCanvasProps
>((props, ref) => (
  <ReactFlowProvider>
    <SysMLUnifiedCanvasInner {...props} ref={ref} />
  </ReactFlowProvider>
));

SysMLUnifiedCanvas.displayName = 'SysMLUnifiedCanvas';
