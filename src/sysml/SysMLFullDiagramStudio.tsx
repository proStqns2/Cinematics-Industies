import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type NodeProps,
  type OnNodesChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Plus,
  Trash2,
  FilePlus2,
  Download,
  Copy,
  Check,
  Play,
  Pause,
  RotateCcw,
  Code2,
  Sparkles,
  ArrowUp,
  ArrowDown,
  Circle,
  Diamond,
  Square,
  User,
  Server,
  GitBranch,
  Layers,
  Zap,
} from 'lucide-react';
import type { MechaProject } from '../types/mecha';
import {
  createBlankAct,
  createBlankSeq,
  createBlankStm,
  createBlankUc,
  deriveExtendedSysmlFromProject,
  exportActToMermaid,
  exportSeqToMermaid,
  exportSeqToPlantUml,
  exportStmToMermaid,
  exportUcToMermaid,
  exportUcToPlantUml,
  loadExtendedSysml,
  saveExtendedSysml,
  type ActDiagramModel,
  type ActNodeKind,
  type SeqDiagramModel,
  type SeqFragmentKind,
  type SeqLifelineKind,
  type SeqMessageKind,
  type StmDiagramModel,
  type StmNodeKind,
  type SysMLExtendedBundle,
  type UcDiagramModel,
  type UcNodeKind,
  type UcRelationKind,
} from './sysmlExtendedTypes';

export type ExtendedSysmlMode = 'stm' | 'seq' | 'uc' | 'act';

interface SysMLFullDiagramStudioProps {
  mode: ExtendedSysmlMode;
  project: MechaProject;
  onNotify: (msg: string) => void;
  onOpenSpark?: () => void;
}

/* ============================================================================
 * CUSTOM REACT FLOW NODES — STM (State Machine), UC (Use Case), ACT (Activity)
 * ========================================================================== */

const handleCls = '!h-2.5 !w-2.5 !border-2 !border-[#060b16] !bg-[#00F5D4]';

const StmCustomNode: React.FC<NodeProps> = ({ data, selected }) => {
  const kind = data.kind as StmNodeKind;
  const isSimActive = Boolean(data.isSimActive);
  const accent = (data.color as string) || '#00F5D4';

  if (kind === 'initial') {
    return (
      <div
        className={`relative flex h-9 w-9 items-center justify-center rounded-full border-2 transition ${
          isSimActive
            ? 'border-emerald-300 bg-emerald-400 shadow-[0_0_24px_rgba(16,185,129,0.9)]'
            : selected
              ? 'border-[#00F5D4] bg-white shadow-[0_0_16px_rgba(0,245,212,0.7)]'
              : 'border-slate-300 bg-slate-100'
        }`}
      >
        <Handle type="source" position={Position.Right} className={handleCls} />
        <Handle type="source" position={Position.Bottom} id="b" className={handleCls} />
      </div>
    );
  }

  if (kind === 'final') {
    return (
      <div
        className={`relative flex h-10 w-10 items-center justify-center rounded-full border-2 bg-[#070d1b] ${
          isSimActive
            ? 'border-emerald-400 shadow-[0_0_24px_rgba(16,185,129,0.9)]'
            : selected
              ? 'border-[#00F5D4]'
              : 'border-slate-300'
        }`}
      >
        <div className={`h-5 w-5 rounded-full ${isSimActive ? 'bg-emerald-400' : 'bg-slate-200'}`} />
        <Handle type="target" position={Position.Left} className={handleCls} />
        <Handle type="target" position={Position.Top} id="t" className={handleCls} />
      </div>
    );
  }

  if (kind === 'choice') {
    return (
      <div className="relative flex h-16 w-16 items-center justify-center">
        <div
          className={`h-11 w-11 rotate-45 rounded-sm border-2 bg-[#0c1428] transition ${
            isSimActive
              ? 'border-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.9)]'
              : selected
                ? 'border-[#00F5D4]'
                : 'border-amber-400/80'
          }`}
        />
        <span className="pointer-events-none absolute max-w-[78px] text-center font-mono text-[9px] font-bold leading-tight text-amber-200">
          {String(data.label || '?')}
        </span>
        <Handle type="target" position={Position.Top} className={handleCls} />
        <Handle type="target" position={Position.Left} id="l" className={handleCls} />
        <Handle type="source" position={Position.Bottom} className={handleCls} />
        <Handle type="source" position={Position.Left} id="sl" className={handleCls} />
        <Handle type="source" position={Position.Right} id="sr" className={handleCls} />
      </div>
    );
  }

  return (
    <div
      className={`min-w-[186px] max-w-[230px] overflow-hidden rounded-2xl border-2 bg-[#091122]/95 shadow-xl transition ${
        isSimActive
          ? 'ring-4 ring-emerald-400/35'
          : selected
            ? 'ring-2 ring-[#00F5D4]/45'
            : ''
      }`}
      style={{
        borderColor: isSimActive ? '#34d399' : selected ? '#00F5D4' : accent,
        boxShadow: isSimActive ? '0 0 28px -4px rgba(16,185,129,0.75)' : undefined,
      }}
    >
      <div
        className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs font-bold text-white"
        style={{ background: `${accent}24`, borderBottom: `1px solid ${accent}45` }}
      >
        <span className="truncate">{String(data.label || 'État')}</span>
        {kind === 'composite' && (
          <span className="rounded bg-black/40 px-1 py-0.5 font-mono text-[8px] uppercase text-cyan-200">
            sub
          </span>
        )}
        {isSimActive && (
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
        )}
      </div>
      {(Boolean(data.entryAction) || Boolean(data.doActivity) || Boolean(data.exitAction)) && (
        <div className="space-y-0.5 px-3 py-2 font-mono text-[9.5px] leading-snug text-slate-300">
          {Boolean(data.entryAction) && (
            <div className="truncate">
              <span className="text-emerald-300">entry /</span> {String(data.entryAction)}
            </div>
          )}
          {Boolean(data.doActivity) && (
            <div className="truncate">
              <span className="text-cyan-300">do /</span> {String(data.doActivity)}
            </div>
          )}
          {Boolean(data.exitAction) && (
            <div className="truncate">
              <span className="text-amber-300">exit /</span> {String(data.exitAction)}
            </div>
          )}
        </div>
      )}
      <Handle type="target" position={Position.Left} className={handleCls} />
      <Handle type="target" position={Position.Top} id="t" className={handleCls} />
      <Handle type="source" position={Position.Right} className={handleCls} />
      <Handle type="source" position={Position.Bottom} id="b" className={handleCls} />
    </div>
  );
};

const UcCustomNode: React.FC<NodeProps> = ({ data, selected }) => {
  const kind = data.kind as UcNodeKind;
  if (kind.startsWith('actor_')) {
    const color =
      kind === 'actor_primary'
        ? '#00F5D4'
        : kind === 'actor_secondary'
          ? '#F59E0B'
          : '#A78BFA';
    return (
      <div
        className={`flex flex-col items-center rounded-2xl border px-3 py-2 transition ${
          selected
            ? 'border-[#00F5D4] bg-cyan-950/50 shadow-[0_0_20px_-6px_rgba(0,245,212,0.7)]'
            : 'border-slate-700/70 bg-[#081020]/90'
        }`}
      >
        {kind === 'actor_system' ? (
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-violet-400/50 bg-violet-500/15">
            <Server className="h-5 w-5 text-violet-300" />
          </div>
        ) : (
          <svg width="42" height="52" viewBox="0 0 42 52" fill="none">
            <circle cx="21" cy="10" r="7" stroke={color} strokeWidth="2.2" />
            <line x1="21" y1="17" x2="21" y2="34" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
            <line x1="8" y1="24" x2="34" y2="24" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
            <line x1="21" y1="34" x2="10" y2="48" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
            <line x1="21" y1="34" x2="32" y2="48" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        )}
        <span className="mt-1 font-mono text-[8px] uppercase tracking-wider text-slate-400">
          {kind === 'actor_primary' ? '«primary»' : kind === 'actor_secondary' ? '«secondary»' : '«system»'}
        </span>
        <span className="max-w-[115px] text-center text-[11px] font-bold text-white">
          {String(data.label)}
        </span>
        <Handle type="source" position={Position.Right} className={handleCls} />
        <Handle type="target" position={Position.Left} className={handleCls} />
        <Handle type="source" position={Position.Left} id="sl" className={handleCls} />
      </div>
    );
  }

  return (
    <div
      className={`flex min-w-[190px] max-w-[235px] flex-col items-center justify-center rounded-[999px] border-2 px-6 py-3.5 text-center shadow-lg transition ${
        selected
          ? 'border-[#00F5D4] bg-cyan-500/20 shadow-[0_0_24px_-6px_rgba(0,245,212,0.8)]'
          : 'border-cyan-400/55 bg-[#0a162b]/95 hover:border-cyan-300'
      }`}
    >
      <span className="text-[11.5px] font-semibold leading-snug text-white">
        {String(data.label)}
      </span>
      {Boolean(data.priority) && (
        <span className="mt-0.5 rounded-full bg-slate-900/90 px-2 py-0.5 font-mono text-[8.5px] text-cyan-300">
          {String(data.priority)}
        </span>
      )}
      <Handle type="target" position={Position.Left} className={handleCls} />
      <Handle type="target" position={Position.Top} id="t" className={handleCls} />
      <Handle type="source" position={Position.Right} className={handleCls} />
      <Handle type="source" position={Position.Bottom} id="b" className={handleCls} />
    </div>
  );
};

const ActCustomNode: React.FC<NodeProps> = ({ data, selected }) => {
  const kind = data.kind as ActNodeKind;
  if (kind === 'initial') {
    return (
      <div className={`h-8 w-8 rounded-full border-2 bg-white ${selected ? 'border-[#00F5D4]' : 'border-slate-300'}`}>
        <Handle type="source" position={Position.Bottom} className={handleCls} />
      </div>
    );
  }
  if (kind === 'final') {
    return (
      <div className={`flex h-9 w-9 items-center justify-center rounded-full border-2 bg-[#070d1b] ${selected ? 'border-[#00F5D4]' : 'border-slate-300'}`}>
        <div className="h-4.5 w-4.5 rounded-full bg-white" />
        <Handle type="target" position={Position.Top} className={handleCls} />
      </div>
    );
  }
  if (kind === 'fork') {
    return (
      <div className={`flex h-3 w-44 items-center justify-center rounded-full bg-cyan-300 ${selected ? 'ring-2 ring-white' : ''}`}>
        <Handle type="target" position={Position.Top} className={handleCls} />
        <Handle type="source" position={Position.Bottom} id="b1" style={{ left: '28%' }} className={handleCls} />
        <Handle type="source" position={Position.Bottom} id="b2" style={{ left: '72%' }} className={handleCls} />
      </div>
    );
  }
  if (kind === 'decision') {
    return (
      <div className="relative flex h-16 w-16 items-center justify-center">
        <div className={`h-11 w-11 rotate-45 border-2 bg-[#0d162c] ${selected ? 'border-[#00F5D4]' : 'border-amber-400'}`} />
        <span className="pointer-events-none absolute max-w-[82px] text-center font-mono text-[8.5px] font-bold text-amber-200">
          {String(data.label)}
        </span>
        <Handle type="target" position={Position.Top} className={handleCls} />
        <Handle type="source" position={Position.Bottom} className={handleCls} />
        <Handle type="source" position={Position.Right} id="r" className={handleCls} />
        <Handle type="source" position={Position.Left} id="l" className={handleCls} />
      </div>
    );
  }
  if (kind === 'object') {
    return (
      <div className={`min-w-[170px] border-2 bg-violet-950/60 px-3 py-2 text-center shadow-lg ${selected ? 'border-[#00F5D4]' : 'border-violet-400/75'}`}>
        <div className="font-mono text-[8px] uppercase text-violet-300">«object» · {String(data.swimlane || 'Système')}</div>
        <div className="text-[11px] font-semibold text-white">{String(data.label)}</div>
        <Handle type="target" position={Position.Top} className={handleCls} />
        <Handle type="source" position={Position.Bottom} className={handleCls} />
      </div>
    );
  }
  return (
    <div className={`min-w-[180px] rounded-2xl border-2 bg-[#0a1529]/95 px-3.5 py-2.5 text-center shadow-lg ${selected ? 'border-[#00F5D4]' : 'border-emerald-400/65'}`}>
      <div className="font-mono text-[8px] uppercase tracking-wider text-emerald-300/80">
        {String(data.swimlane || 'Système')}
      </div>
      <div className="mt-0.5 text-xs font-semibold text-white">{String(data.label)}</div>
      <Handle type="target" position={Position.Top} className={handleCls} />
      <Handle type="target" position={Position.Left} id="l" className={handleCls} />
      <Handle type="source" position={Position.Bottom} className={handleCls} />
      <Handle type="source" position={Position.Right} id="r" className={handleCls} />
    </div>
  );
};

const NODE_TYPES = {
  stmNode: StmCustomNode,
  ucNode: UcCustomNode,
  actNode: ActCustomNode,
};

function downloadText(content: string, filename: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* ============================================================================
 * MAIN COMPONENT
 * ========================================================================== */

export const SysMLFullDiagramStudio: React.FC<SysMLFullDiagramStudioProps> = ({
  mode,
  project,
  onNotify,
  onOpenSpark,
}) => {
  const [bundle, setBundle] = useState<SysMLExtendedBundle>(() => loadExtendedSysml(project));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [codeDrawerOpen, setCodeDrawerOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  // STM interactive simulator state
  const [simStateId, setSimStateId] = useState<string | null>(null);
  const [simTrace, setSimTrace] = useState<string[]>([]);

  // SEQ interactive playback state
  const [seqPlayIdx, setSeqPlayIdx] = useState<number>(-1);
  const [seqPlaying, setSeqPlaying] = useState(false);
  const [newMsgFrom, setNewMsgFrom] = useState('');
  const [newMsgTo, setNewMsgTo] = useState('');
  const [newMsgLabel, setNewMsgLabel] = useState('');
  const [newMsgKind, setNewMsgKind] = useState<SeqMessageKind>('sync');
  const [newLlName, setNewLlName] = useState('');
  const [newLlKind, setNewLlKind] = useState<SeqLifelineKind>('system');
  const [newFragKind, setNewFragKind] = useState<SeqFragmentKind>('loop');
  const [newFragCond, setNewFragCond] = useState('condition');
  const seqSvgRef = useRef<SVGSVGElement | null>(null);

  // Reload extended bundle when switching project tabs
  useEffect(() => {
    setBundle(loadExtendedSysml(project));
    setSelectedId(null);
    setSelectedEdgeId(null);
    setSimStateId(null);
    setSimTrace([]);
    setSeqPlayIdx(-1);
    setSeqPlaying(false);
  }, [project.id]);

  // Persist changes
  useEffect(() => {
    saveExtendedSysml(project.id, bundle);
  }, [project.id, bundle]);

  // Default sequence dropdowns
  useEffect(() => {
    if (bundle.seq.lifelines.length >= 2) {
      setNewMsgFrom((prev) => prev || bundle.seq.lifelines[0].id);
      setNewMsgTo((prev) => prev || bundle.seq.lifelines[1].id);
    }
  }, [bundle.seq.lifelines]);

  // SEQ animation ticker
  useEffect(() => {
    if (!seqPlaying || mode !== 'seq') return;
    if (bundle.seq.messages.length === 0) {
      setSeqPlaying(false);
      return;
    }
    const id = window.setInterval(() => {
      setSeqPlayIdx((cur) => (cur + 1 >= bundle.seq.messages.length ? 0 : cur + 1));
    }, 900);
    return () => window.clearInterval(id);
  }, [seqPlaying, mode, bundle.seq.messages.length]);

  const updateStm = (fn: (s: StmDiagramModel) => StmDiagramModel) =>
    setBundle((prev) => ({ ...prev, stm: fn(prev.stm) }));
  const updateSeq = (fn: (s: SeqDiagramModel) => SeqDiagramModel) =>
    setBundle((prev) => ({ ...prev, seq: fn(prev.seq) }));
  const updateUc = (fn: (s: UcDiagramModel) => UcDiagramModel) =>
    setBundle((prev) => ({ ...prev, uc: fn(prev.uc) }));
  const updateAct = (fn: (s: ActDiagramModel) => ActDiagramModel) =>
    setBundle((prev) => ({ ...prev, act: fn(prev.act) }));

  /* ---------- Actions: Blank / Derive ---------- */
  const handleStartBlank = () => {
    setSelectedId(null);
    setSelectedEdgeId(null);
    setSimStateId(null);
    if (mode === 'stm') updateStm(() => createBlankStm());
    else if (mode === 'seq') updateSeq(() => createBlankSeq());
    else if (mode === 'uc') updateUc(() => createBlankUc(project.name || 'Mon Système'));
    else updateAct(() => createBlankAct());
    onNotify(`Canvas SysML ${mode.toUpperCase()} vierge initialisé !`);
  };

  const handleDeriveFromMech = () => {
    const fresh = deriveExtendedSysmlFromProject(project);
    if (mode === 'stm') updateStm(() => fresh.stm);
    else if (mode === 'seq') updateSeq(() => fresh.seq);
    else if (mode === 'uc') updateUc(() => fresh.uc);
    else updateAct(() => fresh.act);
    onNotify(`Diagramme ${mode.toUpperCase()} synchronisé avec « ${project.name} ».`);
  };

  /* ---------- Live Mermaid / PlantUML code ---------- */
  const codeOutput = useMemo(() => {
    if (mode === 'stm') return { mermaid: exportStmToMermaid(bundle.stm), plantuml: '' };
    if (mode === 'seq')
      return {
        mermaid: exportSeqToMermaid(bundle.seq),
        plantuml: exportSeqToPlantUml(bundle.seq),
      };
    if (mode === 'uc')
      return {
        mermaid: exportUcToMermaid(bundle.uc),
        plantuml: exportUcToPlantUml(bundle.uc),
      };
    return { mermaid: exportActToMermaid(bundle.act), plantuml: '' };
  }, [mode, bundle]);

  const handleCopyCode = async (txt: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
      onNotify('Code Mermaid / PlantUML copié dans le presse-papiers.');
    } catch {
      onNotify('Copie impossible (permissions navigateur).');
    }
  };

  /* ---------- React Flow bindings for STM / UC / ACT ---------- */
  const rfNodes: Node[] = useMemo(() => {
    if (mode === 'stm') {
      return bundle.stm.nodes.map((n) => ({
        id: n.id,
        type: 'stmNode',
        position: { x: n.x, y: n.y },
        selected: n.id === selectedId,
        data: { ...n, isSimActive: simStateId === n.id },
      }));
    }
    if (mode === 'uc') {
      return bundle.uc.nodes.map((n) => ({
        id: n.id,
        type: 'ucNode',
        position: { x: n.x, y: n.y },
        selected: n.id === selectedId,
        data: { ...n },
      }));
    }
    if (mode === 'act') {
      return bundle.act.nodes.map((n) => ({
        id: n.id,
        type: 'actNode',
        position: { x: n.x, y: n.y },
        selected: n.id === selectedId,
        data: { ...n },
      }));
    }
    return [];
  }, [mode, bundle, selectedId, simStateId]);

  const rfEdges: Edge[] = useMemo(() => {
    if (mode === 'stm') {
      return bundle.stm.transitions.map((t) => {
        const lbl = [
          t.event.trim(),
          t.guard.trim() ? `[${t.guard.trim()}]` : '',
          t.action.trim() ? `/ ${t.action.trim()}` : '',
        ]
          .filter(Boolean)
          .join(' ');
        const fromSim = simStateId === t.source;
        return {
          id: t.id,
          source: t.source,
          target: t.target,
          label: lbl || undefined,
          animated: fromSim,
          selected: t.id === selectedEdgeId,
          markerEnd: { type: MarkerType.ArrowClosed, color: fromSim ? '#34d399' : '#00F5D4' },
          style: {
            stroke: t.id === selectedEdgeId ? '#F59E0B' : fromSim ? '#34d399' : '#38BDF8',
            strokeWidth: fromSim || t.id === selectedEdgeId ? 2.5 : 1.7,
          },
          labelStyle: { fill: '#e2e8f0', fontSize: 10, fontFamily: 'monospace' },
          labelBgStyle: { fill: '#081020', fillOpacity: 0.9, rx: 4, ry: 4 },
        };
      });
    }
    if (mode === 'uc') {
      return bundle.uc.relations.map((r) => {
        const dashed = r.kind === 'include' || r.kind === 'extend';
        const lbl =
          r.kind === 'include'
            ? '«include»'
            : r.kind === 'extend'
              ? '«extend»'
              : r.label || undefined;
        return {
          id: r.id,
          source: r.source,
          target: r.target,
          label: lbl,
          selected: r.id === selectedEdgeId,
          markerEnd:
            r.kind === 'assoc'
              ? undefined
              : {
                  type: MarkerType.ArrowClosed,
                  color: r.kind === 'include' ? '#10B981' : r.kind === 'extend' ? '#F59E0B' : '#A78BFA',
                },
          style: {
            stroke:
              r.id === selectedEdgeId
                ? '#00F5D4'
                : r.kind === 'include'
                  ? '#10B981'
                  : r.kind === 'extend'
                    ? '#F59E0B'
                    : '#64748B',
            strokeWidth: r.id === selectedEdgeId ? 2.6 : 1.8,
            strokeDasharray: dashed ? '6 4' : undefined,
          },
          labelStyle: { fill: '#cbd5e1', fontSize: 9.5, fontFamily: 'monospace' },
          labelBgStyle: { fill: '#070d1b', fillOpacity: 0.92 },
        };
      });
    }
    if (mode === 'act') {
      return bundle.act.flows.map((f) => ({
        id: f.id,
        source: f.source,
        target: f.target,
        label: f.guard || undefined,
        animated: Boolean(f.isObjectFlow),
        selected: f.id === selectedEdgeId,
        markerEnd: { type: MarkerType.ArrowClosed, color: f.isObjectFlow ? '#A78BFA' : '#00F5D4' },
        style: {
          stroke: f.id === selectedEdgeId ? '#F59E0B' : f.isObjectFlow ? '#A78BFA' : '#00F5D4',
          strokeWidth: f.id === selectedEdgeId ? 2.5 : 1.8,
          strokeDasharray: f.isObjectFlow ? '5 4' : undefined,
        },
        labelStyle: { fill: '#fde68a', fontSize: 9.5, fontFamily: 'monospace' },
        labelBgStyle: { fill: '#070d1b', fillOpacity: 0.9 },
      }));
    }
    return [];
  }, [mode, bundle, selectedEdgeId, simStateId]);

  const handleNodesChange: OnNodesChange = useCallback(
    (changeset) => {
      const list: NodeChange[] = Array.isArray(changeset)
        ? changeset
        : typeof (changeset as { toArray?: () => NodeChange[] }).toArray === 'function'
        ? (changeset as { toArray: () => NodeChange[] }).toArray()
        : [];
      const posUpdates = list.filter(
        (c): c is Extract<NodeChange, { type: 'position' }> =>
          c.type === 'position' && Boolean(c.position)
      );
      if (posUpdates.length === 0) return;
      const map = new Map(posUpdates.map((u) => [u.id, u.position!]));
      if (mode === 'stm') {
        updateStm((s) => ({
          ...s,
          nodes: s.nodes.map((n) => {
            const p = map.get(n.id);
            return p ? { ...n, x: Math.round(p.x), y: Math.round(p.y) } : n;
          }),
        }));
      } else if (mode === 'uc') {
        updateUc((u) => ({
          ...u,
          nodes: u.nodes.map((n) => {
            const p = map.get(n.id);
            return p ? { ...n, x: Math.round(p.x), y: Math.round(p.y) } : n;
          }),
        }));
      } else if (mode === 'act') {
        updateAct((a) => ({
          ...a,
          nodes: a.nodes.map((n) => {
            const p = map.get(n.id);
            return p ? { ...n, x: Math.round(p.x), y: Math.round(p.y) } : n;
          }),
        }));
      }
    },
    [mode]
  );

  const handleConnect = useCallback(
    (conn: Connection) => {
      if (!conn.source || !conn.target) return;
      const id = `e-${Date.now().toString(36)}`;
      if (mode === 'stm') {
        updateStm((s) => ({
          ...s,
          transitions: [
            ...s.transitions,
            { id, source: conn.source!, target: conn.target!, event: 'evt()', guard: '', action: '' },
          ],
        }));
        setSelectedEdgeId(id);
        setSelectedId(null);
      } else if (mode === 'uc') {
        updateUc((u) => ({
          ...u,
          relations: [...u.relations, { id, source: conn.source!, target: conn.target!, kind: 'assoc' }],
        }));
        setSelectedEdgeId(id);
        setSelectedId(null);
      } else if (mode === 'act') {
        updateAct((a) => ({
          ...a,
          flows: [...a.flows, { id, source: conn.source!, target: conn.target!, guard: '' }],
        }));
        setSelectedEdgeId(id);
        setSelectedId(null);
      }
    },
    [mode]
  );

  /* ---------- Add Nodes Helpers ---------- */
  const addStmNode = (kind: StmNodeKind) => {
    const id = `stm-${Date.now().toString(36).slice(-4)}`;
    const idx = bundle.stm.nodes.length;
    const colors = ['#00F5D4', '#38BDF8', '#10B981', '#F59E0B', '#A78BFA', '#F43F5E'];
    updateStm((s) => ({
      ...s,
      nodes: [
        ...s.nodes,
        {
          id,
          kind,
          label:
            kind === 'initial'
              ? 'Début'
              : kind === 'final'
                ? 'Fin'
                : kind === 'choice'
                  ? 'Condition ?'
                  : kind === 'composite'
                    ? `Sous-mode ${idx}`
                    : `État ${idx}`,
          entryAction: kind === 'state' ? 'entrer()' : '',
          doActivity: kind === 'state' ? 'executer()' : '',
          exitAction: '',
          color: colors[idx % colors.length],
          x: 160 + (idx % 4) * 190,
          y: 120 + Math.floor(idx / 4) * 150,
        },
      ],
    }));
    setSelectedId(id);
    setSelectedEdgeId(null);
  };

  const addUcNode = (kind: UcNodeKind) => {
    const id = `uc-${Date.now().toString(36).slice(-4)}`;
    const idx = bundle.uc.nodes.length;
    const isActor = kind.startsWith('actor_');
    updateUc((u) => ({
      ...u,
      nodes: [
        ...u.nodes,
        {
          id,
          kind,
          label:
            kind === 'actor_primary'
              ? `Utilisateur ${idx}`
              : kind === 'actor_secondary'
                ? `Intervenant ${idx}`
                : kind === 'actor_system'
                  ? `API Externe ${idx}`
                  : `Cas d’usage ${idx}`,
          priority: isActor ? undefined : 'Moyenne',
          summary: isActor ? undefined : 'Décrire l’objectif métier et les post-conditions.',
          x: isActor ? (kind === 'actor_system' ? 720 : 60) : 330 + (idx % 2) * 210,
          y: 90 + (idx % 4) * 105,
        },
      ],
    }));
    setSelectedId(id);
    setSelectedEdgeId(null);
  };

  const addActNode = (kind: ActNodeKind) => {
    const id = `act-${Date.now().toString(36).slice(-4)}`;
    const idx = bundle.act.nodes.length;
    updateAct((a) => ({
      ...a,
      nodes: [
        ...a.nodes,
        {
          id,
          kind,
          label:
            kind === 'initial'
              ? 'Start'
              : kind === 'final'
                ? 'Fin'
                : kind === 'decision'
                  ? 'Test ?'
                  : kind === 'fork'
                    ? 'Fork / Join'
                    : kind === 'object'
                      ? `Données ${idx}`
                      : `Action ${idx}`,
          swimlane: 'Système',
          x: 240 + (idx % 3) * 180,
          y: 90 + Math.floor(idx / 3) * 120,
        },
      ],
    }));
    setSelectedId(id);
    setSelectedEdgeId(null);
  };

  /* ---------- STM Simulator Controls ---------- */
  const outgoingSimTransitions = useMemo(() => {
    if (!simStateId) return [];
    return bundle.stm.transitions.filter((t) => t.source === simStateId);
  }, [bundle.stm.transitions, simStateId]);

  const startStmSim = () => {
    const init = bundle.stm.nodes.find((n) => n.kind === 'initial') ?? bundle.stm.nodes[0];
    if (!init) return;
    setSimStateId(init.id);
    setSimTrace([`[${new Date().toLocaleTimeString('fr-FR')}] ▶ Démarré sur « ${init.label} »`]);
  };

  const fireStmTransition = (trId: string) => {
    const tr = bundle.stm.transitions.find((t) => t.id === trId);
    if (!tr) return;
    const dst = bundle.stm.nodes.find((n) => n.id === tr.target);
    if (!dst) return;
    setSimStateId(dst.id);
    setSimTrace((prev) => [
      `[${new Date().toLocaleTimeString('fr-FR')}] ${tr.event || 'ε'}${tr.guard ? ` [${tr.guard}]` : ''} → ${dst.label}`,
      ...prev.slice(0, 14),
    ]);
  };

  /* ---------- SEQ Add / Reorder / Delete / SVG Export ---------- */
  const handleAddLifeline = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newLlName.trim();
    if (!name) return;
    const colors = ['#00F5D4', '#F59E0B', '#38BDF8', '#10B981', '#A78BFA', '#F43F5E'];
    const id = `ll-${Date.now().toString(36).slice(-4)}`;
    updateSeq((s) => ({
      ...s,
      lifelines: [
        ...s.lifelines,
        {
          id,
          name,
          kind: newLlKind,
          stereotype: newLlKind === 'actor' ? 'actor' : newLlKind,
          color: colors[s.lifelines.length % colors.length],
        },
      ],
    }));
    setNewLlName('');
    setNewMsgTo(id);
  };

  const handleAddMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMsgLabel.trim() || !newMsgFrom) return;
    const to = newMsgKind === 'self' ? newMsgFrom : newMsgTo || newMsgFrom;
    updateSeq((s) => ({
      ...s,
      messages: [
        ...s.messages,
        {
          id: `m-${Date.now().toString(36).slice(-4)}`,
          from: newMsgFrom,
          to,
          label: newMsgLabel.trim(),
          kind: newMsgKind,
        },
      ],
    }));
    setNewMsgLabel('');
  };

  const handleAddFragment = () => {
    const maxIdx = Math.max(0, bundle.seq.messages.length - 1);
    updateSeq((s) => ({
      ...s,
      fragments: [
        ...s.fragments,
        {
          id: `frag-${Date.now().toString(36).slice(-4)}`,
          kind: newFragKind,
          condition: newFragCond.trim() || 'condition',
          startIdx: Math.max(0, maxIdx - 1),
          endIdx: maxIdx,
        },
      ],
    }));
  };

  const moveSeqMsg = (idx: number, dir: -1 | 1) => {
    const next = idx + dir;
    if (next < 0 || next >= bundle.seq.messages.length) return;
    updateSeq((s) => {
      const arr = [...s.messages];
      const [item] = arr.splice(idx, 1);
      arr.splice(next, 0, item);
      return { ...s, messages: arr };
    });
  };

  const exportSeqSvg = () => {
    if (!seqSvgRef.current) return;
    const xml = new XMLSerializer().serializeToString(seqSvgRef.current);
    downloadText(xml, `${project.id || 'si-studio'}-sequence.svg`, 'image/svg+xml;charset=utf-8');
    onNotify('Diagramme de séquence SVG téléchargé.');
  };

  const metaTitle =
    mode === 'stm'
      ? { badge: 'stm', title: 'Diagramme d’États-Transitions (State Machine)', sub: 'Glissez des états, tirez des transitions entre poignées et simulez l’automate en direct.' }
      : mode === 'seq'
        ? { badge: 'sd / seq', title: 'Diagramme de Séquence UML / SysML', sub: 'Ajoutez lignes de vie, messages sync/async/retour, fragments alt/opt/loop et animez les échanges.' }
        : mode === 'uc'
          ? { badge: 'uc', title: 'Diagramme de Cas d’Utilisation (Utilisateur)', sub: 'Définissez acteurs, frontière système, ellipses de cas d’usage et liens «include» / «extend».' }
          : { badge: 'act', title: 'Diagramme d’Activité & Flux', sub: 'Orchestrez actions, décisions, parallélismes Fork/Join et objets échangés par couloir.' };

  /* ---------- Delete selected item (STM / UC / ACT) ---------- */
  const deleteSelected = () => {
    if (selectedId) {
      if (mode === 'stm') {
        updateStm((s) => ({
          ...s,
          nodes: s.nodes.filter((n) => n.id !== selectedId),
          transitions: s.transitions.filter((t) => t.source !== selectedId && t.target !== selectedId),
        }));
      } else if (mode === 'uc') {
        updateUc((u) => ({
          ...u,
          nodes: u.nodes.filter((n) => n.id !== selectedId),
          relations: u.relations.filter((r) => r.source !== selectedId && r.target !== selectedId),
        }));
      } else if (mode === 'act') {
        updateAct((a) => ({
          ...a,
          nodes: a.nodes.filter((n) => n.id !== selectedId),
          flows: a.flows.filter((f) => f.source !== selectedId && f.target !== selectedId),
        }));
      }
      setSelectedId(null);
    } else if (selectedEdgeId) {
      if (mode === 'stm') {
        updateStm((s) => ({ ...s, transitions: s.transitions.filter((t) => t.id !== selectedEdgeId) }));
      } else if (mode === 'uc') {
        updateUc((u) => ({ ...u, relations: u.relations.filter((r) => r.id !== selectedEdgeId) }));
      } else if (mode === 'act') {
        updateAct((a) => ({ ...a, flows: a.flows.filter((f) => f.id !== selectedEdgeId) }));
      }
      setSelectedEdgeId(null);
    }
  };

  /* ---------- RENDER SEQUENCE DIAGRAM STUDIO ---------- */
  if (mode === 'seq') {
    const colW = 190;
    const padX = 95;
    const topY = 86;
    const rowH = 56;
    const svgW = Math.max(760, padX * 2 + Math.max(1, bundle.seq.lifelines.length - 1) * colW);
    const svgH = Math.max(440, topY + (bundle.seq.messages.length + 2) * rowH + 40);
    const xOf = (llId: string) => {
      const idx = bundle.seq.lifelines.findIndex((l) => l.id === llId);
      return idx < 0 ? padX : padX + idx * colW;
    };

    return (
      <div className="flex h-full min-h-0 flex-col bg-[#050912]">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#080f1f] px-4 py-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-cyan-300 ring-1 ring-cyan-400/40">
                {metaTitle.badge}
              </span>
              <h2 className="text-sm font-bold text-white">{bundle.seq.title}</h2>
            </div>
            <p className="text-[11px] text-slate-400">{metaTitle.sub}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleStartBlank}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/12 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              Vierge
            </button>
            <button
              type="button"
              onClick={handleDeriveFromMech}
              className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/12 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/20"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Dériver du mécanisme
            </button>
            <button
              type="button"
              onClick={() => {
                if (seqPlaying) {
                  setSeqPlaying(false);
                } else {
                  setSeqPlayIdx(0);
                  setSeqPlaying(true);
                }
              }}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                seqPlaying
                  ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
              }`}
            >
              {seqPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {seqPlaying ? 'Stop' : 'Animer'}
            </button>
            <button
              type="button"
              onClick={() => setCodeDrawerOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:border-cyan-400/45"
            >
              <Code2 className="h-3.5 w-3.5" />
              Mermaid / PUML
            </button>
            <button
              type="button"
              onClick={exportSeqSvg}
              className="inline-flex items-center gap-1 rounded-lg bg-[#00F5D4] px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-cyan-300"
            >
              <Download className="h-3.5 w-3.5" />
              SVG
            </button>
          </div>
        </div>

        {/* Main split: Left creator controls | Center vector SVG | Optional code panel */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <aside className="w-76 shrink-0 space-y-4 overflow-y-auto border-r border-slate-800 bg-[#070d1b] p-3">
            {/* Title */}
            <div>
              <label className="text-[10px] font-mono uppercase text-slate-400">Titre du diagramme</label>
              <input
                value={bundle.seq.title}
                onChange={(e) => updateSeq((s) => ({ ...s, title: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
              />
            </div>

            {/* Add Lifeline */}
            <form onSubmit={handleAddLifeline} className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="font-mono text-[10px] font-bold uppercase text-cyan-300">+ Ligne de vie (Acteur / Bloc)</div>
              <input
                value={newLlName}
                onChange={(e) => setNewLlName(e.target.value)}
                placeholder="Ex. Capteur, API Auth, BDD…"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
              />
              <div className="flex gap-1.5">
                <select
                  value={newLlKind}
                  onChange={(e) => setNewLlKind(e.target.value as SeqLifelineKind)}
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white"
                >
                  <option value="actor">Acteur (stickman)</option>
                  <option value="boundary">Interface / IHM</option>
                  <option value="control">Contrôleur / PID</option>
                  <option value="system">Bloc / Service</option>
                  <option value="database">Base de données</option>
                </select>
                <button
                  type="submit"
                  className="rounded-lg bg-cyan-500 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-cyan-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1 pt-1">
                {bundle.seq.lifelines.map((ll) => (
                  <span
                    key={ll.id}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200"
                  >
                    <span className="h-2 w-2 rounded-full" style={{ background: ll.color }} />
                    {ll.name}
                    {bundle.seq.lifelines.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          updateSeq((s) => ({
                            ...s,
                            lifelines: s.lifelines.filter((x) => x.id !== ll.id),
                            messages: s.messages.filter((m) => m.from !== ll.id && m.to !== ll.id),
                          }))
                        }
                        className="text-slate-500 hover:text-rose-400"
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
              </div>
            </form>

            {/* Add Message */}
            <form onSubmit={handleAddMessage} className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="font-mono text-[10px] font-bold uppercase text-emerald-300">+ Message / Appel</div>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={newMsgFrom}
                  onChange={(e) => setNewMsgFrom(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-white"
                >
                  {bundle.seq.lifelines.map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
                <select
                  value={newMsgTo}
                  disabled={newMsgKind === 'self'}
                  onChange={(e) => setNewMsgTo(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-white disabled:opacity-45"
                >
                  {bundle.seq.lifelines.map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              </div>
              <select
                value={newMsgKind}
                onChange={(e) => setNewMsgKind(e.target.value as SeqMessageKind)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
              >
                <option value="sync">Synchrone (flèche pleine ⟶)</option>
                <option value="async">Asynchrone (flèche ouverte ↠)</option>
                <option value="reply">Retour / Réponse (pointillés ⇢)</option>
                <option value="self">Auto-appel interne (↻)</option>
              </select>
              <input
                value={newMsgLabel}
                onChange={(e) => setNewMsgLabel(e.target.value)}
                placeholder="Ex. calculerTrajectoire(q)"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-400"
              />
              <button
                type="submit"
                className="w-full rounded-lg bg-emerald-400 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-300"
              >
                Ajouter le message
              </button>
            </form>

            {/* Combined fragment */}
            <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="font-mono text-[10px] font-bold uppercase text-amber-300">+ Fragment combiné</div>
              <div className="flex gap-1.5">
                <select
                  value={newFragKind}
                  onChange={(e) => setNewFragKind(e.target.value as SeqFragmentKind)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-amber-200"
                >
                  <option value="loop">loop</option>
                  <option value="alt">alt</option>
                  <option value="opt">opt</option>
                  <option value="par">par</option>
                  <option value="ref">ref</option>
                </select>
                <input
                  value={newFragCond}
                  onChange={(e) => setNewFragCond(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={handleAddFragment}
                  className="rounded-lg border border-amber-400/50 bg-amber-500/20 px-2 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
                >
                  +
                </button>
              </div>
              {bundle.seq.fragments.map((f) => (
                <div key={f.id} className="flex items-center justify-between rounded bg-slate-900 px-2 py-1 text-[10px] text-amber-200">
                  <span className="truncate font-mono">{f.kind} [{f.condition}] (#{f.startIdx + 1}..#{f.endIdx + 1})</span>
                  <button
                    type="button"
                    onClick={() => updateSeq((s) => ({ ...s, fragments: s.fragments.filter((x) => x.id !== f.id) }))}
                    className="text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>

            {/* Messages order list */}
            <div className="space-y-1">
              <div className="font-mono text-[10px] uppercase text-slate-400">
                Messages ({bundle.seq.messages.length})
              </div>
              {bundle.seq.messages.map((m, idx) => (
                <div
                  key={m.id}
                  onClick={() => setSeqPlayIdx(idx)}
                  className={`flex cursor-pointer items-center justify-between gap-1 rounded-lg border px-2 py-1 text-[10.5px] ${
                    seqPlayIdx === idx
                      ? 'border-emerald-400 bg-emerald-500/15 text-white'
                      : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <span className="truncate font-mono">{idx + 1}. {m.label}</span>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button type="button" onClick={(e) => { e.stopPropagation(); moveSeqMsg(idx, -1); }} className="p-0.5 text-slate-500 hover:text-white"><ArrowUp className="h-3 w-3" /></button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); moveSeqMsg(idx, 1); }} className="p-0.5 text-slate-500 hover:text-white"><ArrowDown className="h-3 w-3" /></button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateSeq((s) => ({ ...s, messages: s.messages.filter((x) => x.id !== m.id) }));
                      }}
                      className="p-0.5 text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </aside>

          {/* Center SVG Canvas */}
          <div className="flex-1 overflow-auto bg-[#040811] p-6 hud-canvas-grid">
            <svg
              ref={seqSvgRef}
              width={svgW}
              height={svgH}
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="mx-auto rounded-2xl border border-slate-800/80 bg-[#070c18] shadow-2xl"
            >
              <defs>
                <marker id="seq-sync" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#00F5D4" />
                </marker>
                <marker id="seq-async" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M 1 1 L 9 5 L 1 9" fill="none" stroke="#38BDF8" strokeWidth="1.8" />
                </marker>
                <marker id="seq-reply" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M 1 1 L 9 5 L 1 9" fill="none" stroke="#A78BFA" strokeWidth="1.6" />
                </marker>
              </defs>

              {/* Title frame corner (SysML sd header) */}
              <path d="M 0 0 L 285 0 L 285 22 L 265 34 L 0 34 Z" fill="#0c182f" stroke="#00F5D4" strokeOpacity="0.45" />
              <text x="14" y="21" fill="#00F5D4" fontSize="11" fontFamily="monospace" fontWeight="700">
                sd [ {bundle.seq.title.slice(0, 28)} ]
              </text>

              {/* Combined fragments */}
              {bundle.seq.fragments.map((f) => {
                const fy = topY + 26 + f.startIdx * rowH;
                const fh = Math.max(1, f.endIdx - f.startIdx + 1) * rowH + 14;
                return (
                  <g key={f.id}>
                    <rect
                      x={32}
                      y={fy}
                      width={svgW - 64}
                      height={fh}
                      rx={8}
                      fill="rgba(245,158,11,0.06)"
                      stroke="#F59E0B"
                      strokeOpacity="0.55"
                      strokeWidth="1.4"
                    />
                    <path d={`M 32 ${fy} L 96 ${fy} L 96 ${fy + 14} L 86 ${fy + 22} L 32 ${fy + 22} Z`} fill="#F59E0B" fillOpacity="0.24" stroke="#F59E0B" />
                    <text x="42" y={fy + 15} fill="#FDE68A" fontSize="10" fontFamily="monospace" fontWeight="700">
                      {f.kind}
                    </text>
                    <text x="108" y={fy + 15} fill="#FCD34D" fontSize="10" fontFamily="monospace">
                      [{f.condition}]
                    </text>
                  </g>
                );
              })}

              {/* Lifelines */}
              {bundle.seq.lifelines.map((ll) => {
                const x = xOf(ll.id);
                return (
                  <g key={ll.id}>
                    <line
                      x1={x}
                      y1={topY + 20}
                      x2={x}
                      y2={svgH - 28}
                      stroke={ll.color}
                      strokeOpacity="0.42"
                      strokeWidth="1.6"
                      strokeDasharray="6 5"
                    />
                    <rect
                      x={x - 72}
                      y={48}
                      width={144}
                      height={44}
                      rx={10}
                      fill="#0b1428"
                      stroke={ll.color}
                      strokeWidth="1.8"
                    />
                    <text x={x} y={64} textAnchor="middle" fill={ll.color} fontSize="8.5" fontFamily="monospace">
                      «{ll.stereotype}»
                    </text>
                    <text x={x} y={80} textAnchor="middle" fill="#ffffff" fontSize="11.5" fontWeight="700">
                      {ll.name.slice(0, 18)}
                    </text>
                  </g>
                );
              })}

              {/* Messages */}
              {bundle.seq.messages.map((m, idx) => {
                const y = topY + 56 + idx * rowH;
                const x1 = xOf(m.from);
                const x2 = xOf(m.to);
                const isActive = seqPlayIdx === idx;
                const stroke = isActive
                  ? '#34d399'
                  : m.kind === 'reply'
                    ? '#A78BFA'
                    : m.kind === 'async'
                      ? '#38BDF8'
                      : '#00F5D4';
                const marker =
                  m.kind === 'reply'
                    ? 'url(#seq-reply)'
                    : m.kind === 'async'
                      ? 'url(#seq-async)'
                      : 'url(#seq-sync)';

                if (m.kind === 'self' || m.from === m.to) {
                  return (
                    <g key={m.id} className="cursor-pointer" onClick={() => setSeqPlayIdx(idx)}>
                      <rect x={x1 - 5} y={y - 6} width={10} height={32} rx={2} fill={stroke} fillOpacity="0.35" />
                      <path
                        d={`M ${x1 + 5} ${y} L ${x1 + 58} ${y} L ${x1 + 58} ${y + 22} L ${x1 + 8} ${y + 22}`}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={isActive ? 2.8 : 1.9}
                        markerEnd={marker}
                      />
                      <text x={x1 + 64} y={y + 14} fill={isActive ? '#6ee7b7' : '#e2e8f0'} fontSize="10.5" fontFamily="monospace">
                        {idx + 1}. {m.label}
                      </text>
                    </g>
                  );
                }

                const dir = x2 > x1 ? 1 : -1;
                const midX = (x1 + x2) / 2;
                return (
                  <g key={m.id} className="cursor-pointer" onClick={() => setSeqPlayIdx(idx)}>
                    <rect x={x1 - 5} y={y - 10} width={10} height={24} rx={2} fill={stroke} fillOpacity="0.28" />
                    <rect x={x2 - 5} y={y - 4} width={10} height={24} rx={2} fill={stroke} fillOpacity="0.45" />
                    <line
                      x1={x1 + dir * 6}
                      y1={y}
                      x2={x2 - dir * 8}
                      y2={y}
                      stroke={stroke}
                      strokeWidth={isActive ? 3 : 1.9}
                      strokeDasharray={m.kind === 'reply' ? '6 4' : undefined}
                      markerEnd={marker}
                    />
                    {isActive && (
                      <circle cx={midX} cy={y} r={5.5} fill="#34d399" />
                    )}
                    <rect
                      x={midX - Math.min(130, m.label.length * 3.4 + 22)}
                      y={y - 21}
                      width={Math.min(260, m.label.length * 6.8 + 44)}
                      height={16}
                      rx={4}
                      fill="#070c18"
                      fillOpacity="0.92"
                    />
                    <text
                      x={midX}
                      y={y - 9}
                      textAnchor="middle"
                      fill={isActive ? '#6ee7b7' : '#e2e8f0'}
                      fontSize="10.5"
                      fontFamily="monospace"
                      fontWeight={isActive ? '700' : '500'}
                    >
                      {idx + 1}. {m.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {codeDrawerOpen && (
            <aside className="w-80 shrink-0 space-y-3 overflow-y-auto border-l border-slate-800 bg-[#070d1b] p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase text-cyan-300">Mermaid live</span>
                <button
                  type="button"
                  onClick={() => void handleCopyCode(codeOutput.mermaid)}
                  className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-0.5 text-[10px] text-slate-200 hover:border-cyan-400"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  Copier
                </button>
              </div>
              <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-2.5 font-mono text-[10px] leading-relaxed text-emerald-200">
                {codeOutput.mermaid}
              </pre>
              {codeOutput.plantuml && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold uppercase text-amber-300">PlantUML</span>
                    <button
                      type="button"
                      onClick={() => void handleCopyCode(codeOutput.plantuml)}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-0.5 text-[10px] text-slate-200 hover:border-amber-400"
                    >
                      <Copy className="h-3 w-3" />
                      Copier
                    </button>
                  </div>
                  <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-2.5 font-mono text-[10px] leading-relaxed text-amber-100">
                    {codeOutput.plantuml}
                  </pre>
                </>
              )}
            </aside>
          )}
        </div>
      </div>
    );
  }

  /* ---------- RENDER REACT FLOW STUDIO (STM / UC / ACT) ---------- */
  const selStmNode = mode === 'stm' && selectedId ? bundle.stm.nodes.find((n) => n.id === selectedId) : null;
  const selStmEdge = mode === 'stm' && selectedEdgeId ? bundle.stm.transitions.find((t) => t.id === selectedEdgeId) : null;
  const selUcNode = mode === 'uc' && selectedId ? bundle.uc.nodes.find((n) => n.id === selectedId) : null;
  const selUcEdge = mode === 'uc' && selectedEdgeId ? bundle.uc.relations.find((r) => r.id === selectedEdgeId) : null;
  const selActNode = mode === 'act' && selectedId ? bundle.act.nodes.find((n) => n.id === selectedId) : null;
  const selActEdge = mode === 'act' && selectedEdgeId ? bundle.act.flows.find((f) => f.id === selectedEdgeId) : null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#050912]">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#080f1f] px-4 py-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-cyan-300 ring-1 ring-cyan-400/40">
              {metaTitle.badge}
            </span>
            <h2 className="text-sm font-bold text-white">{metaTitle.title}</h2>
          </div>
          <p className="text-[11px] text-slate-400">{metaTitle.sub}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleStartBlank}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/12 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            Vierge
          </button>
          <button
            type="button"
            onClick={handleDeriveFromMech}
            className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/12 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/20"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Dériver du mécanisme
          </button>
          {mode === 'stm' && (
            <button
              type="button"
              onClick={() => (simStateId ? setSimStateId(null) : startStmSim())}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                simStateId
                  ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
              }`}
            >
              {simStateId ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {simStateId ? 'Arrêter simu' : 'Simuler états'}
            </button>
          )}
          {onOpenSpark && (
            <button
              type="button"
              onClick={onOpenSpark}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-950/60 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-900/60"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              Générer IA
            </button>
          )}
          <button
            type="button"
            onClick={() => setCodeDrawerOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:border-cyan-400/45"
          >
            <Code2 className="h-3.5 w-3.5" />
            Code
          </button>
          <button
            type="button"
            onClick={() => {
              downloadText(codeOutput.mermaid, `${project.id || 'si-studio'}-${mode}.mmd`);
              onNotify(`Export Mermaid (${mode.toUpperCase()}) téléchargé.`);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-[#00F5D4] px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-cyan-300"
          >
            <Download className="h-3.5 w-3.5" />
            .mmd
          </button>
        </div>
      </div>

      {/* Body: Left Palette | Center React Flow | Right Inspector */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Creation Palette */}
        <aside className="w-56 shrink-0 space-y-2.5 overflow-y-auto border-r border-slate-800 bg-[#070d1b] p-3">
          <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-300">
            Palette d’éléments
          </div>
          <p className="text-[10px] leading-snug text-slate-500">
            Cliquez pour ajouter un nœud, puis tirez un fil entre ses poignées vert-cyan pour relier.
          </p>

          {mode === 'stm' && (
            <div className="space-y-1.5">
              <PaletteBtn icon={<Circle className="h-3.5 w-3.5 fill-white" />} label="État Initial (●)" onClick={() => addStmNode('initial')} />
              <PaletteBtn icon={<Square className="h-3.5 w-3.5 text-cyan-300" />} label="État Simple" onClick={() => addStmNode('state')} />
              <PaletteBtn icon={<Layers className="h-3.5 w-3.5 text-violet-300" />} label="État Composite" onClick={() => addStmNode('composite')} />
              <PaletteBtn icon={<Diamond className="h-3.5 w-3.5 text-amber-300" />} label="Décision / Choix (◇)" onClick={() => addStmNode('choice')} />
              <PaletteBtn icon={<Circle className="h-3.5 w-3.5 text-rose-300" />} label="État Final (◉)" onClick={() => addStmNode('final')} />
            </div>
          )}

          {mode === 'uc' && (
            <div className="space-y-1.5">
              <PaletteBtn icon={<User className="h-3.5 w-3.5 text-cyan-300" />} label="Acteur Principal" onClick={() => addUcNode('actor_primary')} />
              <PaletteBtn icon={<User className="h-3.5 w-3.5 text-amber-300" />} label="Acteur Secondaire" onClick={() => addUcNode('actor_secondary')} />
              <PaletteBtn icon={<Server className="h-3.5 w-3.5 text-violet-300" />} label="Système Externe" onClick={() => addUcNode('actor_system')} />
              <PaletteBtn icon={<Circle className="h-3.5 w-3.5 text-emerald-300" />} label="Cas d’utilisation" onClick={() => addUcNode('usecase')} />
              <div className="pt-2">
                <label className="font-mono text-[9.5px] uppercase text-slate-400">Nom du système</label>
                <input
                  value={bundle.uc.systemName}
                  onChange={(e) => updateUc((u) => ({ ...u, systemName: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                />
              </div>
            </div>
          )}

          {mode === 'act' && (
            <div className="space-y-1.5">
              <PaletteBtn icon={<Circle className="h-3.5 w-3.5 fill-white" />} label="Début (●)" onClick={() => addActNode('initial')} />
              <PaletteBtn icon={<Zap className="h-3.5 w-3.5 text-emerald-300" />} label="Action" onClick={() => addActNode('action')} />
              <PaletteBtn icon={<Diamond className="h-3.5 w-3.5 text-amber-300" />} label="Décision (◇)" onClick={() => addActNode('decision')} />
              <PaletteBtn icon={<GitBranch className="h-3.5 w-3.5 text-cyan-300" />} label="Barre Fork / Join" onClick={() => addActNode('fork')} />
              <PaletteBtn icon={<Square className="h-3.5 w-3.5 text-violet-300" />} label="Flux Objet («object»)" onClick={() => addActNode('object')} />
              <PaletteBtn icon={<Circle className="h-3.5 w-3.5 text-rose-300" />} label="Fin (◉)" onClick={() => addActNode('final')} />
            </div>
          )}

          {/* STM Step Simulator Panel */}
          {mode === 'stm' && simStateId && (
            <div className="mt-3 space-y-2 rounded-xl border border-emerald-400/45 bg-emerald-950/35 p-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[9.5px] font-bold uppercase text-emerald-300">
                  Simulateur live
                </span>
                <span className="h-2 w-2 animate-ping rounded-full bg-emerald-400" />
              </div>
              <div className="text-[11px] font-bold text-white">
                Actif : {bundle.stm.nodes.find((n) => n.id === simStateId)?.label}
              </div>
              <div className="space-y-1">
                {outgoingSimTransitions.length === 0 ? (
                  <div className="text-[10px] text-slate-400">État terminal atteint.</div>
                ) : (
                  outgoingSimTransitions.map((tr) => {
                    const target = bundle.stm.nodes.find((n) => n.id === tr.target);
                    return (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => fireStmTransition(tr.id)}
                        className="w-full rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2 py-1 text-left font-mono text-[10px] text-emerald-100 hover:bg-emerald-500/30"
                      >
                        ▶ {tr.event || 'auto'} {tr.guard ? `[${tr.guard}]` : ''} → {target?.label}
                      </button>
                    );
                  })
                )}
              </div>
              {simTrace.length > 0 && (
                <div className="max-h-28 space-y-0.5 overflow-y-auto border-t border-emerald-500/20 pt-1.5 font-mono text-[8.5px] text-emerald-200/80">
                  {simTrace.map((line, i) => (
                    <div key={i}>{line}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>

        {/* Center Interactive React Flow Canvas */}
        <div className="relative min-w-0 flex-1 bg-[#040811]">
          {mode === 'uc' && (
            <div className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full border border-cyan-400/35 bg-[#081226]/90 px-3 py-1 font-mono text-[10px] font-semibold text-cyan-200">
              «system boundary» {bundle.uc.systemName}
            </div>
          )}
          <ReactFlow
            className="dark"
            nodes={rfNodes}
            edges={rfEdges}
            nodeTypes={NODE_TYPES}
            onNodesChange={handleNodesChange}
            onConnect={handleConnect}
            onNodeClick={(_ev, node) => {
              setSelectedId(node.id);
              setSelectedEdgeId(null);
            }}
            onEdgeClick={(_ev, edge) => {
              setSelectedEdgeId(edge.id);
              setSelectedId(null);
            }}
            onPaneClick={() => {
              setSelectedId(null);
              setSelectedEdgeId(null);
            }}
            fitView
            snapToGrid
            snapGrid={[15, 15]}
          >
            <Background color="#1e293b" gap={24} size={1.2} />
            <Controls />
            <MiniMap
              nodeColor={() => '#00F5D4'}
              maskColor="rgba(5, 9, 18, 0.78)"
              style={{ background: '#070d1b', border: '1px solid rgba(148,163,184,0.2)' }}
            />
          </ReactFlow>
        </div>

        {/* Right Property Inspector / Code Drawer */}
        <aside className="w-72 shrink-0 space-y-3 overflow-y-auto border-l border-slate-800 bg-[#070d1b] p-3">
          {codeDrawerOpen ? (
            <>
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase text-cyan-300">
                  Mermaid ({mode.toUpperCase()})
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyCode(codeOutput.mermaid)}
                  className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-0.5 text-[10px] text-slate-200 hover:border-cyan-400"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  Copier
                </button>
              </div>
              <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-2.5 font-mono text-[10px] leading-relaxed text-emerald-200">
                {codeOutput.mermaid}
              </pre>
              {codeOutput.plantuml && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold uppercase text-amber-300">PlantUML</span>
                    <button
                      type="button"
                      onClick={() => void handleCopyCode(codeOutput.plantuml)}
                      className="rounded border border-slate-700 px-2 py-0.5 text-[10px] text-slate-200"
                    >
                      Copier
                    </button>
                  </div>
                  <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-2.5 font-mono text-[10px] leading-relaxed text-amber-100">
                    {codeOutput.plantuml}
                  </pre>
                </>
              )}
              <button
                type="button"
                onClick={() =>
                  downloadText(
                    JSON.stringify(bundle, null, 2),
                    `${project.id || 'si-studio'}-sysml-extended.json`,
                    'application/json'
                  )
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-900 py-1.5 font-mono text-[10.5px] text-slate-200 hover:border-cyan-400"
              >
                Exporter Bundle 4 diagrammes (.json)
              </button>
            </>
          ) : selStmNode ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase text-cyan-300">État sélectionné</span>
                <button type="button" onClick={deleteSelected} className="rounded p-1 text-rose-400 hover:bg-rose-500/15">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <Field label="Nom" value={selStmNode.label} onChange={(v) => updateStm((s) => ({ ...s, nodes: s.nodes.map((n) => (n.id === selStmNode.id ? { ...n, label: v } : n)) }))} />
              {(selStmNode.kind === 'state' || selStmNode.kind === 'composite') && (
                <>
                  <Field label="entry /" value={selStmNode.entryAction ?? ''} onChange={(v) => updateStm((s) => ({ ...s, nodes: s.nodes.map((n) => (n.id === selStmNode.id ? { ...n, entryAction: v } : n)) }))} />
                  <Field label="do /" value={selStmNode.doActivity ?? ''} onChange={(v) => updateStm((s) => ({ ...s, nodes: s.nodes.map((n) => (n.id === selStmNode.id ? { ...n, doActivity: v } : n)) }))} />
                  <Field label="exit /" value={selStmNode.exitAction ?? ''} onChange={(v) => updateStm((s) => ({ ...s, nodes: s.nodes.map((n) => (n.id === selStmNode.id ? { ...n, exitAction: v } : n)) }))} />
                  <div>
                    <label className="font-mono text-[9.5px] uppercase text-slate-400">Couleur</label>
                    <div className="mt-1 flex gap-1.5">
                      {['#00F5D4', '#38BDF8', '#10B981', '#F59E0B', '#A78BFA', '#F43F5E'].map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => updateStm((s) => ({ ...s, nodes: s.nodes.map((n) => (n.id === selStmNode.id ? { ...n, color: c } : n)) }))}
                          className={`h-5 w-5 rounded-full ${selStmNode.color === c ? 'ring-2 ring-white' : ''}`}
                          style={{ background: c }}
                        />
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : selStmEdge ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase text-amber-300">Transition</span>
                <button type="button" onClick={deleteSelected} className="rounded p-1 text-rose-400 hover:bg-rose-500/15">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <Field label="Événement" value={selStmEdge.event} onChange={(v) => updateStm((s) => ({ ...s, transitions: s.transitions.map((t) => (t.id === selStmEdge.id ? { ...t, event: v } : t)) }))} />
              <Field label="Garde [condition]" value={selStmEdge.guard} onChange={(v) => updateStm((s) => ({ ...s, transitions: s.transitions.map((t) => (t.id === selStmEdge.id ? { ...t, guard: v } : t)) }))} />
              <Field label="Action / effet" value={selStmEdge.action} onChange={(v) => updateStm((s) => ({ ...s, transitions: s.transitions.map((t) => (t.id === selStmEdge.id ? { ...t, action: v } : t)) }))} />
            </div>
          ) : selUcNode ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase text-cyan-300">
                  {selUcNode.kind === 'usecase' ? 'Cas d’utilisation' : 'Acteur'}
                </span>
                <button type="button" onClick={deleteSelected} className="rounded p-1 text-rose-400 hover:bg-rose-500/15">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <Field label="Libellé" value={selUcNode.label} onChange={(v) => updateUc((u) => ({ ...u, nodes: u.nodes.map((n) => (n.id === selUcNode.id ? { ...n, label: v } : n)) }))} />
              {selUcNode.kind === 'usecase' && (
                <>
                  <div>
                    <label className="font-mono text-[9.5px] uppercase text-slate-400">Priorité</label>
                    <select
                      value={selUcNode.priority ?? 'Moyenne'}
                      onChange={(e) => updateUc((u) => ({ ...u, nodes: u.nodes.map((n) => (n.id === selUcNode.id ? { ...n, priority: e.target.value as 'Haute' | 'Moyenne' | 'Basse' } : n)) }))}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                    >
                      <option value="Haute">Haute</option>
                      <option value="Moyenne">Moyenne</option>
                      <option value="Basse">Basse</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-mono text-[9.5px] uppercase text-slate-400">Scénario nominal</label>
                    <textarea
                      rows={4}
                      value={selUcNode.nominalFlow ?? ''}
                      onChange={(e) => updateUc((u) => ({ ...u, nodes: u.nodes.map((n) => (n.id === selUcNode.id ? { ...n, nominalFlow: e.target.value } : n)) }))}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-xs text-white outline-none focus:border-cyan-400"
                    />
                  </div>
                </>
              )}
            </div>
          ) : selUcEdge ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase text-amber-300">Relation UC</span>
                <button type="button" onClick={deleteSelected} className="rounded p-1 text-rose-400 hover:bg-rose-500/15">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div>
                <label className="font-mono text-[9.5px] uppercase text-slate-400">Type UML</label>
                <select
                  value={selUcEdge.kind}
                  onChange={(e) => updateUc((u) => ({ ...u, relations: u.relations.map((r) => (r.id === selUcEdge.id ? { ...r, kind: e.target.value as UcRelationKind } : r)) }))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                >
                  <option value="assoc">Association (———)</option>
                  <option value="include">«include» (obligatoire)</option>
                  <option value="extend">«extend» (optionnel)</option>
                  <option value="generalize">Généralisation / Héritage</option>
                </select>
              </div>
            </div>
          ) : selActNode ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase text-emerald-300">Nœud Activité</span>
                <button type="button" onClick={deleteSelected} className="rounded p-1 text-rose-400 hover:bg-rose-500/15">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <Field label="Libellé" value={selActNode.label} onChange={(v) => updateAct((a) => ({ ...a, nodes: a.nodes.map((n) => (n.id === selActNode.id ? { ...n, label: v } : n)) }))} />
              <Field label="Couloir (Swimlane)" value={selActNode.swimlane} onChange={(v) => updateAct((a) => ({ ...a, nodes: a.nodes.map((n) => (n.id === selActNode.id ? { ...n, swimlane: v } : n)) }))} />
            </div>
          ) : selActEdge ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase text-amber-300">Flux Activité</span>
                <button type="button" onClick={deleteSelected} className="rounded p-1 text-rose-400 hover:bg-rose-500/15">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <Field label="Garde [condition]" value={selActEdge.guard} onChange={(v) => updateAct((a) => ({ ...a, flows: a.flows.map((f) => (f.id === selActEdge.id ? { ...f, guard: v } : f)) }))} />
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={Boolean(selActEdge.isObjectFlow)}
                  onChange={(e) => updateAct((a) => ({ ...a, flows: a.flows.map((f) => (f.id === selActEdge.id ? { ...f, isObjectFlow: e.target.checked } : f)) }))}
                />
                Flux d’objet animé (pointillés)
              </label>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-400">
              <div className="font-semibold text-slate-200">Inspecteur SysML</div>
              <p className="mt-1 text-[11px] leading-relaxed">
                Sélectionnez un nœud ou une flèche sur le canvas pour modifier son nom, ses gardes, ses actions ou sa couleur.
              </p>
              <div className="mt-3 space-y-1 border-t border-slate-800 pt-2 font-mono text-[10px] text-slate-400">
                <div>• Nœuds : {rfNodes.length}</div>
                <div>• Relations : {rfEdges.length}</div>
                <div>• Sauvegarde auto : locale</div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};

const PaletteBtn: React.FC<{ icon: React.ReactNode; label: string; onClick: () => void }> = ({
  icon,
  label,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="flex w-full items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-2.5 py-2 text-left text-[11.5px] font-medium text-slate-200 transition hover:border-cyan-400/50 hover:bg-slate-900 hover:text-white"
  >
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-900 ring-1 ring-slate-700/70">
      {icon}
    </span>
    <span className="truncate">{label}</span>
    <Plus className="ml-auto h-3 w-3 shrink-0 text-slate-500" />
  </button>
);

const Field: React.FC<{ label: string; value: string; onChange: (v: string) => void }> = ({
  label,
  value,
  onChange,
}) => (
  <div>
    <label className="font-mono text-[9.5px] uppercase text-slate-400">{label}</label>
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
    />
  </div>
);
