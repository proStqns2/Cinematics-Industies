/**
 * ============================================================================
 * SI-STUDIO V14 — NORMALIZED OMG SYSML v1.6 / v2 CUSTOM REACT FLOW NODES
 * Supports inline double-click editing, Dark HUD & Light Lucidchart themes,
 * 4-side magnetic handles, dynamic IBD M/E/I border ports, live STM simulation
 * glow, vector stickman UC actors, and UML/SysML SVG edge marker definitions.
 * Développement de RYAD YAZIDI
 * ============================================================================
 */

import React, { memo, useEffect, useState } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Plus, Play, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import type {
  FlowNature,
  ReqStatus,
  SysMLBddBlock,
  SysMLIbdPart,
  SysMLRequirement,
} from '../../types/mecha';
import type {
  ReqPriority,
  SysMLBddExtraNode,
  SysMLTestCaseNode,
} from './useSysMLStore';
import type { ActNodeData, StmNodeData, UcNodeData } from '../../sysml/sysmlExtendedTypes';

/* ── Shared UML / SysML SVG Marker Definitions (Rendered inside ReactFlow) ─ */

export const SysMLSvgMarkers: React.FC = () => (
  <svg
    aria-hidden="true"
    style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }}
  >
    <defs>
      {/* Composition: filled diamond ◆ */}
      <marker
        id="sysml-comp-diamond"
        viewBox="0 0 18 12"
        refX="16"
        refY="6"
        markerWidth="14"
        markerHeight="10"
        orient="auto-start-reverse"
      >
        <path d="M 1 6 L 9 1 L 17 6 L 9 11 Z" fill="#00F5D4" stroke="#00F5D4" strokeWidth="1" />
      </marker>

      {/* Aggregation: hollow diamond ◇ */}
      <marker
        id="sysml-aggr-diamond"
        viewBox="0 0 18 12"
        refX="16"
        refY="6"
        markerWidth="14"
        markerHeight="10"
        orient="auto-start-reverse"
      >
        <path d="M 1 6 L 9 1 L 17 6 L 9 11 Z" fill="#040812" stroke="#38BDF8" strokeWidth="1.6" />
      </marker>

      {/* Generalization: hollow triangle ▷ */}
      <marker
        id="sysml-gen-triangle"
        viewBox="0 0 14 14"
        refX="13"
        refY="7"
        markerWidth="13"
        markerHeight="13"
        orient="auto"
      >
        <path d="M 1 1 L 13 7 L 1 13 Z" fill="#040812" stroke="#A78BFA" strokeWidth="1.7" />
      </marker>

      {/* Containment: crosshair circle ⊕ */}
      <marker
        id="sysml-contain-plus"
        viewBox="0 0 16 16"
        refX="8"
        refY="8"
        markerWidth="14"
        markerHeight="14"
        orient="auto-start-reverse"
      >
        <circle cx="8" cy="8" r="6.5" fill="#040812" stroke="#94A3B8" strokeWidth="1.4" />
        <line x1="4" y1="8" x2="12" y2="8" stroke="#94A3B8" strokeWidth="1.4" />
        <line x1="8" y1="4" x2="8" y2="12" stroke="#94A3B8" strokeWidth="1.4" />
      </marker>

      {/* Open arrow markers for SysML dashed relationships & flows */}
      {[
        ['cyan', '#38BDF8'],
        ['emerald', '#10B981'],
        ['violet', '#A78BFA'],
        ['amber', '#F59E0B'],
        ['info', '#00F0FF'],
        ['mint', '#34D399'],
        ['sky', '#22D3EE'],
        ['teal', '#00F5D4'],
      ].map(([key, color]) => (
        <marker
          key={key}
          id={`sysml-open-${key}`}
          viewBox="0 0 12 12"
          refX="10.5"
          refY="6"
          markerWidth="10"
          markerHeight="10"
          orient="auto"
        >
          <path d="M 2 2 L 10.5 6 L 2 10" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </marker>
      ))}
    </defs>
  </svg>
);

/* ── Inline Editable Label Helper ──────────────────────────────────────── */

const InlineText: React.FC<{
  value: string;
  onCommit: (next: string) => void;
  className?: string;
  inputClassName?: string;
  multiline?: boolean;
  placeholder?: string;
}> = ({ value, onCommit, className = '', inputClassName = '', multiline = false, placeholder }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  const finish = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed && trimmed !== value) onCommit(trimmed);
    else setDraft(value);
  };

  if (editing) {
    if (multiline) {
      return (
        <textarea
          autoFocus
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={finish}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setDraft(value);
              setEditing(false);
            } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              finish();
            }
            e.stopPropagation();
          }}
          className={`nodrag nopan w-full rounded border border-cyan-400/70 bg-black/70 px-1.5 py-0.5 text-white outline-none ${inputClassName}`}
        />
      );
    }
    return (
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={finish}
        onKeyDown={(e) => {
          if (e.key === 'Enter') finish();
          else if (e.key === 'Escape') {
            setDraft(value);
            setEditing(false);
          }
          e.stopPropagation();
        }}
        className={`nodrag nopan w-full rounded border border-cyan-400/70 bg-black/75 px-1.5 py-0.5 text-white outline-none ${inputClassName}`}
      />
    );
  }

  return (
    <span
      title="Double-cliquer pour éditer"
      onDoubleClick={(e) => {
        e.stopPropagation();
        setEditing(true);
      }}
      className={`cursor-text ${className}`}
    >
      {value || placeholder || '—'}
    </span>
  );
};

/* ── 4-Side Standard Magnetic Handles ──────────────────────────────────── */

const FourWayHandles: React.FC<{ color?: string }> = ({ color = '#00F5D4' }) => {
  const cls =
    '!h-2.5 !w-2.5 !rounded-full !border-2 !border-[#040812] !transition-transform hover:!scale-150';
  return (
    <>
      <Handle id="top" type="target" position={Position.Top} className={cls} style={{ background: color }} />
      <Handle id="top-src" type="source" position={Position.Top} className="!h-2.5 !w-2.5 !opacity-0" />
      <Handle id="right" type="source" position={Position.Right} className={cls} style={{ background: color }} />
      <Handle id="right-tgt" type="target" position={Position.Right} className="!h-2.5 !w-2.5 !opacity-0" />
      <Handle id="bottom" type="source" position={Position.Bottom} className={cls} style={{ background: color }} />
      <Handle id="bottom-tgt" type="target" position={Position.Bottom} className="!h-2.5 !w-2.5 !opacity-0" />
      <Handle id="left" type="target" position={Position.Left} className={cls} style={{ background: color }} />
      <Handle id="left-src" type="source" position={Position.Left} className="!h-2.5 !w-2.5 !opacity-0" />
    </>
  );
};

/* ── A. REQ : Requirement Node & TestCase Node ─────────────────────────── */

export interface ReqNodeData extends Record<string, unknown> {
  req: SysMLRequirement;
  priority: ReqPriority;
  liveStatus: ReqStatus;
  liveReason: string;
  accent: string;
  lightMode: boolean;
  onPatchReq: (reqId: string, patch: Partial<SysMLRequirement>) => void;
}

export const ReqDiagramNode = memo(({ data, selected }: NodeProps) => {
  const d = data as unknown as ReqNodeData;
  const { req, priority, liveStatus, liveReason, accent, lightMode, onPatchReq } = d;

  const statusTone =
    liveStatus === 'Vérifié'
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/45'
      : liveStatus === 'Non conforme'
        ? 'bg-rose-500/20 text-rose-300 border-rose-400/50'
        : liveStatus === 'Partiel'
          ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
          : 'bg-slate-500/20 text-slate-300 border-slate-500/40';

  const prioTone =
    priority === 'Haute'
      ? 'text-rose-300 bg-rose-500/15'
      : priority === 'Moyenne'
        ? 'text-amber-200 bg-amber-500/15'
        : 'text-slate-300 bg-white/10';

  return (
    <div
      className={`w-[272px] rounded-lg border-2 shadow-xl transition-all ${
        lightMode ? 'bg-white text-slate-900' : 'bg-[#08101e]/96 text-slate-100'
      }`}
      style={{
        borderColor: selected ? '#00F5D4' : accent,
        boxShadow: selected ? '0 0 0 2px rgba(0,245,212,0.28), 0 14px 30px rgba(0,0,0,0.45)' : undefined,
      }}
    >
      <FourWayHandles color={accent} />

      {/* Compartment 1: stereotype + ID + priority */}
      <div
        className={`border-b px-3 py-2 ${lightMode ? 'border-slate-200 bg-slate-50/90' : 'border-white/10 bg-white/[0.03]'}`}
      >
        <div className="flex items-center justify-between gap-1 text-[9.5px] font-mono">
          <span style={{ color: accent }} className="font-semibold">
            «requirement»
          </span>
          <div className="flex items-center gap-1">
            <span className={`rounded px-1.5 py-0.5 text-[8.5px] font-bold ${prioTone}`}>
              {priority}
            </span>
            <span className="rounded bg-black/30 px-1.5 py-0.5 text-[9px] text-slate-300">
              {req.type}
            </span>
          </div>
        </div>
        <div className="mt-1 text-xs font-bold leading-tight">
          <InlineText
            value={req.title}
            onCommit={(next) => onPatchReq(req.id, { title: next })}
          />
        </div>
      </div>

      {/* Compartment 2: id / text */}
      <div className="space-y-1.5 px-3 py-2 text-[10.5px]">
        <div className="font-mono text-[10px] opacity-80">
          <span className="opacity-60">id = </span>
          <strong className={lightMode ? 'text-sky-700' : 'text-cyan-300'}>"{req.id}"</strong>
        </div>
        <div className={`text-[10.5px] leading-snug ${lightMode ? 'text-slate-600' : 'text-slate-300'}`}>
          <span className="font-mono text-[9.5px] opacity-55">text = </span>
          <InlineText
            multiline
            value={req.text}
            onCommit={(next) => onPatchReq(req.id, { text: next })}
            placeholder="Le système doit..."
          />
        </div>
        {(req.criterion || req.targetValue !== undefined) && (
          <div
            className={`rounded border px-2 py-1 font-mono text-[9.5px] ${
              lightMode ? 'border-slate-200 bg-slate-50 text-slate-700' : 'border-white/10 bg-black/35 text-cyan-200'
            }`}
          >
            critère : {req.criterion || 'seuil'}
            {req.targetValue !== undefined ? ` ${req.comparator ?? '>='} ${req.targetValue} ${req.unit ?? ''}` : ''}
          </div>
        )}
      </div>

      {/* Footer: real-time auto-computed status */}
      <div
        className={`flex items-center justify-between gap-2 border-t px-3 py-1.5 text-[9.5px] font-mono ${
          lightMode ? 'border-slate-200 bg-slate-50/70' : 'border-white/10 bg-black/25'
        }`}
      >
        <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-semibold ${statusTone}`}>
          {liveStatus === 'Vérifié' ? (
            <CheckCircle2 className="h-2.5 w-2.5" />
          ) : liveStatus === 'Non conforme' ? (
            <AlertTriangle className="h-2.5 w-2.5" />
          ) : (
            <Clock className="h-2.5 w-2.5" />
          )}
          {liveStatus === 'À vérifier' ? 'Non couvert' : liveStatus}
        </span>
        <span className="truncate text-[9px] opacity-65" title={liveReason}>
          {liveReason}
        </span>
      </div>
    </div>
  );
});

export interface TestCaseFlowData extends Record<string, unknown> {
  tc: SysMLTestCaseNode;
  lightMode: boolean;
  onPatchTc: (id: string, patch: Partial<SysMLTestCaseNode>) => void;
}

export const TestCaseDiagramNode = memo(({ data, selected }: NodeProps) => {
  const { tc, lightMode, onPatchTc } = data as unknown as TestCaseFlowData;
  const accent = tc.color || '#A78BFA';
  const verdictTone =
    tc.verdict === 'Pass'
      ? 'bg-emerald-500/20 text-emerald-300'
      : tc.verdict === 'Fail'
        ? 'bg-rose-500/20 text-rose-300'
        : 'bg-slate-500/20 text-slate-300';

  return (
    <div
      className={`w-[224px] rounded-lg border-2 shadow-lg ${
        lightMode ? 'bg-violet-50/80 text-slate-900' : 'bg-[#120d22]/96 text-slate-100'
      }`}
      style={{ borderColor: selected ? '#00F5D4' : accent }}
    >
      <FourWayHandles color={accent} />
      <div className="border-b border-white/10 px-3 py-1.5">
        <div className="flex items-center justify-between font-mono text-[9.5px]">
          <span className="font-semibold text-violet-300">«testCase»</span>
          <span className={`rounded px-1.5 py-0.5 text-[8.5px] font-bold ${verdictTone}`}>
            {tc.verdict}
          </span>
        </div>
        <div className="mt-0.5 text-xs font-bold">
          <InlineText value={tc.name} onCommit={(name) => onPatchTc(tc.id, { name })} />
        </div>
      </div>
      <div className="px-3 py-1.5 text-[10px] opacity-80">
        <div className="font-mono text-[9px] text-violet-300/90">méthode : {tc.method}</div>
        {tc.description && <div className="mt-0.5 line-clamp-2">{tc.description}</div>}
      </div>
    </div>
  );
});

/* ── B. BDD : 4-Compartment Block + Extra Normalized Blocks ────────────── */

export interface BddBlockFlowData extends Record<string, unknown> {
  block: SysMLBddBlock;
  accent: string;
  lightMode: boolean;
  onPatchBlock: (blockId: string, patch: Partial<SysMLBddBlock>) => void;
  onAddValue: (blockId: string) => void;
  onAddOperation: (blockId: string) => void;
}

export const BddDiagramNode = memo(({ data, selected }: NodeProps) => {
  const { block, accent, lightMode, onPatchBlock, onAddValue, onAddOperation } =
    data as unknown as BddBlockFlowData;

  return (
    <div
      className={`w-[262px] rounded-lg border-2 shadow-xl transition-all ${
        lightMode ? 'bg-white text-slate-900' : 'bg-[#07101f]/96 text-slate-100'
      }`}
      style={{
        borderColor: selected ? '#00F5D4' : accent,
        boxShadow: selected ? '0 0 0 2px rgba(0,245,212,0.28), 0 14px 32px rgba(0,0,0,0.5)' : undefined,
      }}
    >
      <FourWayHandles color={accent} />

      {/* Compartment 1: Stereotype + Name + ISO Solid badge */}
      <div
        className={`border-b px-3 py-2 text-center ${
          lightMode ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-white/[0.03]'
        }`}
      >
        <div className="flex items-center justify-between gap-1 font-mono text-[9.5px]">
          <span style={{ color: accent }} className="font-semibold">
            «{block.stereotype === 'mechanical' ? 'block' : block.stereotype}»
          </span>
          {block.solidIds.length > 0 && (
            <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[8.5px] font-bold text-cyan-200">
              ISO {block.solidIds.join(',')}
            </span>
          )}
        </div>
        <div className="mt-1 text-[13px] font-bold tracking-tight">
          <InlineText
            value={block.name}
            onCommit={(name) => onPatchBlock(block.id, { name })}
          />
        </div>
      </div>

      {/* Compartment 2: values */}
      <div className={`border-b px-2.5 py-1.5 ${lightMode ? 'border-slate-200' : 'border-white/10'}`}>
        <div className="mb-1 flex items-center justify-between">
          <span className="font-mono text-[8.5px] uppercase tracking-wider opacity-55">values</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAddValue(block.id);
            }}
            className="nodrag nopan inline-flex items-center gap-0.5 rounded px-1 py-0.5 font-mono text-[8.5px] text-cyan-300 hover:bg-cyan-500/20 cursor-pointer"
          >
            <Plus className="h-2.5 w-2.5" /> valeur
          </button>
        </div>
        {block.values.length === 0 ? (
          <div className="font-mono text-[9px] italic opacity-40">aucune variable</div>
        ) : (
          <div className="space-y-0.5 font-mono text-[10px] tabular-nums">
            {block.values.map((v, i) => (
              <div key={`${v.name}-${i}`} className="flex items-center justify-between gap-2">
                <span className="truncate opacity-80">{v.name}</span>
                <span className={lightMode ? 'font-semibold text-teal-700' : 'font-semibold text-[#00F5D4]'}>
                  = {String(v.value)} {v.unit}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Compartment 3: parts */}
      {block.parts.length > 0 && (
        <div className={`border-b px-2.5 py-1.5 ${lightMode ? 'border-slate-200' : 'border-white/10'}`}>
          <div className="mb-0.5 font-mono text-[8.5px] uppercase tracking-wider opacity-55">parts</div>
          <div className="space-y-0.5 font-mono text-[9.5px] opacity-85">
            {block.parts.slice(0, 6).map((pt, i) => (
              <div key={`${pt}-${i}`} className="truncate">
                ▪ {pt}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Compartment 4: operations */}
      <div className="px-2.5 py-1.5">
        <div className="mb-1 flex items-center justify-between">
          <span className="font-mono text-[8.5px] uppercase tracking-wider opacity-55">operations</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAddOperation(block.id);
            }}
            className="nodrag nopan inline-flex items-center gap-0.5 rounded px-1 py-0.5 font-mono text-[8.5px] text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
          >
            <Plus className="h-2.5 w-2.5" /> opération
          </button>
        </div>
        {block.operations.length === 0 ? (
          <div className="font-mono text-[9px] italic opacity-40">aucune opération</div>
        ) : (
          <div className="space-y-0.5 font-mono text-[9.5px] opacity-90">
            {block.operations.map((op, i) => (
              <div key={`${op}-${i}`} className="truncate text-emerald-300/95">
                + {op.replace(/^\+\s*/, '')}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
});

export interface BddExtraFlowData extends Record<string, unknown> {
  extra: SysMLBddExtraNode;
  computedText?: string;
  computedStatus?: 'pass' | 'fail' | 'info' | 'error';
  lightMode: boolean;
  onPatchExtra: (id: string, patch: Partial<SysMLBddExtraNode>) => void;
}

export const BddExtraDiagramNode = memo(({ data, selected }: NodeProps) => {
  const { extra, computedText, computedStatus, lightMode, onPatchExtra } =
    data as unknown as BddExtraFlowData;

  const defaultColors: Record<SysMLBddExtraNode['kind'], string> = {
    constraintBlock: '#A78BFA',
    valueType: '#34D399',
    interfaceBlock: '#F472B6',
    actor: '#FB7185',
  };
  const accent = extra.color || defaultColors[extra.kind];

  if (extra.kind === 'actor') {
    return (
      <div
        className={`flex w-[124px] flex-col items-center rounded-xl border px-3 py-2.5 transition ${
          selected ? 'border-[#00F5D4] bg-cyan-500/10' : 'border-transparent hover:border-white/15'
        }`}
      >
        <FourWayHandles color={accent} />
        <svg viewBox="0 0 48 64" className="h-14 w-11" fill="none" stroke={accent} strokeWidth="2.6" strokeLinecap="round">
          <circle cx="24" cy="12" r="8" />
          <line x1="24" y1="20" x2="24" y2="42" />
          <line x1="8" y1="29" x2="40" y2="29" />
          <line x1="24" y1="42" x2="11" y2="60" />
          <line x1="24" y1="42" x2="37" y2="60" />
        </svg>
        <div className="mt-0.5 font-mono text-[8.5px]" style={{ color: accent }}>
          «actor»
        </div>
        <div className={`text-center text-xs font-bold ${lightMode ? 'text-slate-900' : 'text-white'}`}>
          <InlineText value={extra.name} onCommit={(name) => onPatchExtra(extra.id, { name })} />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`w-[238px] border-2 shadow-lg ${
        extra.kind === 'constraintBlock' ? 'rounded-2xl' : 'rounded-lg'
      } ${lightMode ? 'bg-white text-slate-900' : 'bg-[#0a1020]/96 text-slate-100'}`}
      style={{ borderColor: selected ? '#00F5D4' : accent }}
    >
      <FourWayHandles color={accent} />
      <div className="border-b border-white/10 px-3 py-1.5 text-center">
        <div className="font-mono text-[9.5px] font-semibold" style={{ color: accent }}>
          «{extra.kind}»
        </div>
        <div className="text-xs font-bold">
          <InlineText value={extra.name} onCommit={(name) => onPatchExtra(extra.id, { name })} />
        </div>
      </div>

      {extra.kind === 'constraintBlock' && (
        <div className="space-y-1 px-3 py-2 font-mono text-[10px]">
          <div className="rounded bg-black/40 px-2 py-1 text-violet-200">
            {'{ '}
            {extra.outputSymbol || 'y'} = {extra.expression || 'a * b'}
            {' }'}
          </div>
          {computedText && (
            <div
              className={`flex items-center justify-between rounded px-2 py-0.5 text-[9.5px] font-bold tabular-nums ${
                computedStatus === 'pass'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : computedStatus === 'fail'
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'bg-violet-500/15 text-violet-200'
              }`}
            >
              <span>mathjs</span>
              <span>{computedText}</span>
            </div>
          )}
        </div>
      )}

      {extra.kind === 'valueType' && (
        <div className="px-3 py-2 font-mono text-[10px] opacity-85">
          <div>base : {extra.baseType || 'Real'}</div>
          <div>unit : {extra.unit || 'SI'}</div>
          {extra.quantityKind && <div>grandeur : {extra.quantityKind}</div>}
        </div>
      )}

      {extra.kind === 'interfaceBlock' && (
        <div className="px-3 py-2 font-mono text-[9.5px] opacity-85">
          <div className="mb-0.5 text-[8.5px] uppercase opacity-55">flowProperties</div>
          {(extra.signals && extra.signals.length > 0 ? extra.signals : ['in sig : Real']).map((s, i) => (
            <div key={i} className="truncate text-pink-200">
              ⇄ {s}
            </div>
          ))}
        </div>
      )}
    </div>
  );
});

/* ── C. IBD : Part / Reference Part with 4-Side Dynamic M/E/I Border Ports ─ */

const NATURE_COLORS: Record<FlowNature, string> = {
  matter: '#10B981',
  energy: '#F59E0B',
  information: '#00F0FF',
};

const NATURE_TAG: Record<FlowNature, string> = {
  matter: 'M',
  energy: 'E',
  information: 'I',
};

export interface IbdPartFlowData extends Record<string, unknown> {
  part: SysMLIbdPart;
  isReference: boolean;
  accent: string;
  lightMode: boolean;
  onPatchPart: (partId: string, patch: Partial<SysMLIbdPart>) => void;
  onQuickAddPort: (partId: string, side: 'left' | 'right' | 'top' | 'bottom') => void;
}

export const IbdDiagramNode = memo(({ data, selected }: NodeProps) => {
  const { part, isReference, accent, lightMode, onPatchPart, onQuickAddPort } =
    data as unknown as IbdPartFlowData;

  const grouped = {
    left: part.ports.filter((p) => p.side === 'left'),
    right: part.ports.filter((p) => p.side === 'right'),
    top: part.ports.filter((p) => p.side === 'top'),
    bottom: part.ports.filter((p) => p.side === 'bottom'),
  };

  const w = Math.max(216, part.width || 224);
  const h = Math.max(98, part.height || 104, Math.max(grouped.left.length, grouped.right.length) * 28 + 46);

  return (
    <div
      style={{
        width: w,
        minHeight: h,
        borderColor: selected ? '#00F5D4' : accent,
        borderStyle: isReference ? 'dashed' : 'solid',
      }}
      className={`group relative flex flex-col justify-between rounded-md border-2 px-3.5 py-2.5 shadow-xl ${
        lightMode ? 'bg-white text-slate-900' : 'bg-[#081221]/96 text-slate-100'
      }`}
    >
      {/* Dynamic Border FlowPorts / ProxyPorts */}
      {part.ports.map((port) => {
        const list = grouped[port.side];
        const idx = list.findIndex((p) => p.id === port.id);
        const pct = port.offsetPct || Math.round(((idx + 1) / (list.length + 1)) * 100);
        const pColor = NATURE_COLORS[port.nature];
        const pos =
          port.side === 'left'
            ? Position.Left
            : port.side === 'right'
              ? Position.Right
              : port.side === 'top'
                ? Position.Top
                : Position.Bottom;
        const posStyle: React.CSSProperties =
          port.side === 'left' || port.side === 'right'
            ? { top: `${Math.min(86, Math.max(18, pct))}%` }
            : { left: `${Math.min(86, Math.max(18, pct))}%` };
        const dirArrow = port.direction === 'in' ? '→' : port.direction === 'out' ? '←' : '↔';
        const isProxy = port.kind === 'ProxyPort';

        return (
          <React.Fragment key={port.id}>
            <Handle
              id={port.id}
              type={port.direction === 'in' ? 'target' : 'source'}
              position={pos}
              style={{
                ...posStyle,
                background: isProxy ? '#040812' : pColor,
                borderColor: pColor,
              }}
              title={`${port.name} (${port.kind} · ${port.direction.toUpperCase()} · ${NATURE_TAG[port.nature]})`}
              className="!h-3.5 !w-3.5 !rounded-[2px] !border-2 hover:!scale-125"
            />
            <Handle
              id={`${port.id}__alt`}
              type={port.direction === 'in' ? 'source' : 'target'}
              position={pos}
              style={{ ...posStyle, opacity: 0 }}
              className="!h-3 !w-3"
            />
            <span
              style={{
                ...posStyle,
                color: pColor,
                ...(port.side === 'left'
                  ? { left: 8, transform: 'translateY(-50%)' }
                  : port.side === 'right'
                    ? { right: 8, transform: 'translateY(-50%)' }
                    : port.side === 'top'
                      ? { top: 4, transform: 'translateX(-50%)' }
                      : { bottom: 4, transform: 'translateX(-50%)' }),
              }}
              className="pointer-events-none absolute font-mono text-[8px] font-bold leading-none"
            >
              {dirArrow} {port.name}
            </span>
          </React.Fragment>
        );
      })}

      {/* Quick +Port buttons on hover along the 4 edges */}
      {(['left', 'right', 'top', 'bottom'] as const).map((side) => (
        <button
          key={side}
          type="button"
          title={`Ajouter un port sur le bord ${side}`}
          onClick={(e) => {
            e.stopPropagation();
            onQuickAddPort(part.id, side);
          }}
          className={`nodrag nopan absolute hidden h-4 w-4 items-center justify-center rounded-full border border-cyan-400/60 bg-[#050d1a] text-[9px] font-bold text-cyan-300 shadow hover:bg-cyan-400 hover:text-slate-950 group-hover:flex cursor-pointer ${
            side === 'left'
              ? '-left-2 bottom-2'
              : side === 'right'
                ? '-right-2 bottom-2'
                : side === 'top'
                  ? '-top-2 right-3'
                  : '-bottom-2 right-3'
          }`}
        >
          +
        </button>
      ))}

      {/* Fallback center handles if user removed all ports */}
      {part.ports.length === 0 && <FourWayHandles color={accent} />}

      <div className="text-center">
        <div className="font-mono text-[8.5px] uppercase tracking-wider opacity-60">
          {isReference ? '«reference»' : part.chain === 'information' ? 'Chaîne Info' : 'Chaîne Énergie'} · {part.chainRole}
        </div>
        <div className="mt-1 font-mono text-xs font-bold">
          <InlineText value={part.name} onCommit={(name) => onPatchPart(part.id, { name })} />
          <span className="opacity-55"> : </span>
          <span style={{ color: accent }}>
            <InlineText value={part.typeName} onCommit={(typeName) => onPatchPart(part.id, { typeName })} />
          </span>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-center gap-1.5 font-mono text-[8.5px] opacity-60">
        {part.solidIds.length > 0 && (
          <span className="rounded bg-white/10 px-1.5 py-0.5 text-cyan-200">
            {part.solidIds.join(',')}
          </span>
        )}
        <span>{part.ports.length} port(s)</span>
      </div>
    </div>
  );
});

/* ── D. STM : State Machine Nodes (with Interactive Simulation Pulse!) ─── */

export interface StmFlowData extends Record<string, unknown> {
  node: StmNodeData;
  isSimActiveState: boolean;
  lightMode: boolean;
  onPatchStm: (id: string, patch: Partial<StmNodeData>) => void;
}

export const StmDiagramNode = memo(({ data, selected }: NodeProps) => {
  const { node, isSimActiveState, lightMode, onPatchStm } = data as unknown as StmFlowData;
  const accent = node.color || '#34D399';
  const simRing = isSimActiveState
    ? 'ring-4 ring-emerald-400/70 shadow-[0_0_32px_rgba(16,185,129,0.75)] scale-[1.03]'
    : '';

  if (node.kind === 'initial') {
    return (
      <div className={`relative flex h-10 w-10 items-center justify-center rounded-full ${simRing}`}>
        <FourWayHandles color="#E2E8F0" />
        <div
          className={`h-7 w-7 rounded-full border-2 ${
            selected ? 'border-[#00F5D4]' : 'border-slate-300'
          } ${lightMode ? 'bg-slate-900' : 'bg-slate-100'}`}
        />
      </div>
    );
  }

  if (node.kind === 'final') {
    return (
      <div className={`relative flex h-11 w-11 items-center justify-center rounded-full ${simRing}`}>
        <FourWayHandles color="#FB7185" />
        <div
          className={`flex h-9 w-9 items-center justify-center rounded-full border-2 ${
            selected ? 'border-[#00F5D4]' : 'border-rose-400'
          }`}
        >
          <div className="h-5 w-5 rounded-full bg-rose-400" />
        </div>
      </div>
    );
  }

  if (node.kind === 'choice') {
    return (
      <div className={`relative flex h-14 w-14 items-center justify-center ${simRing}`}>
        <FourWayHandles color="#F59E0B" />
        <div
          className="h-9 w-9 rotate-45 border-2 bg-[#1a1306]"
          style={{ borderColor: selected ? '#00F5D4' : '#F59E0B' }}
        />
        <span className="pointer-events-none absolute font-mono text-[8px] font-bold text-amber-200">
          {node.label.slice(0, 6)}
        </span>
      </div>
    );
  }

  if (node.kind === 'fork') {
    return (
      <div
        className={`relative flex h-4 w-36 items-center justify-center rounded-sm border ${simRing} ${
          lightMode ? 'bg-slate-900' : 'bg-indigo-200'
        }`}
        style={{ borderColor: selected ? '#00F5D4' : '#818CF8' }}
      >
        <FourWayHandles color="#818CF8" />
      </div>
    );
  }

  if (node.kind === 'composite') {
    return (
      <div
        style={{
          width: node.width || 360,
          height: node.height || 210,
          borderColor: selected ? '#00F5D4' : accent,
        }}
        className={`relative rounded-2xl border-2 border-dashed p-3 transition-all ${simRing} ${
          lightMode ? 'bg-emerald-50/40 text-slate-900' : 'bg-emerald-950/20 text-slate-100'
        }`}
      >
        <FourWayHandles color={accent} />
        <div className="flex items-center justify-between border-b border-emerald-400/25 pb-1 text-xs font-bold">
          <InlineText value={node.label} onCommit={(label) => onPatchStm(node.id, { label })} />
          <span className="font-mono text-[9px] text-emerald-300">«composite»</span>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{ borderColor: isSimActiveState ? '#00F5D4' : selected ? '#00F5D4' : accent }}
      className={`min-w-[204px] max-w-[260px] rounded-2xl border-2 shadow-xl transition-all ${simRing} ${
        lightMode ? 'bg-white text-slate-900' : 'bg-[#061813]/96 text-slate-100'
      }`}
    >
      <FourWayHandles color={accent} />
      <div
        className={`flex items-center justify-center gap-1.5 border-b px-3.5 py-2 text-xs font-bold ${
          lightMode ? 'border-slate-200 bg-emerald-50/70' : 'border-white/10 bg-emerald-500/10'
        }`}
      >
        {isSimActiveState && <Play className="h-3 w-3 fill-emerald-300 text-emerald-300 animate-pulse" />}
        <InlineText value={node.label} onCommit={(label) => onPatchStm(node.id, { label })} />
      </div>
      <div className="space-y-0.5 px-3 py-2 font-mono text-[9.5px] opacity-90">
        {node.entryAction ? (
          <div>
            <span className="text-emerald-300">entry / </span>
            {node.entryAction}
          </div>
        ) : null}
        {node.doActivity ? (
          <div>
            <span className="text-cyan-300">do / </span>
            {node.doActivity}
          </div>
        ) : null}
        {node.exitAction ? (
          <div>
            <span className="text-amber-300">exit / </span>
            {node.exitAction}
          </div>
        ) : null}
        {!node.entryAction && !node.doActivity && !node.exitAction && (
          <div className="italic opacity-40">entry / do / exit …</div>
        )}
      </div>
    </div>
  );
});

/* ── F. UC : Use Case Diagram Nodes ────────────────────────────────────── */

export interface UcFlowData extends Record<string, unknown> {
  node: UcNodeData;
  lightMode: boolean;
  onPatchUc: (id: string, patch: Partial<UcNodeData>) => void;
}

export const UcDiagramNode = memo(({ data, selected }: NodeProps) => {
  const { node, lightMode, onPatchUc } = data as unknown as UcFlowData;

  if (node.kind === 'boundary') {
    const accent = node.color || '#00F5D4';
    return (
      <div
        style={{
          width: node.width || 460,
          height: node.height || 340,
          borderColor: selected ? '#00F5D4' : accent,
        }}
        className={`relative rounded-xl border-2 border-dashed p-3 ${
          lightMode ? 'bg-cyan-50/30 text-slate-900' : 'bg-cyan-950/12 text-slate-100'
        }`}
      >
        <div className="text-center font-mono text-[10.5px] font-bold tracking-wide text-cyan-300">
          «system»{' '}
          <InlineText value={node.label} onCommit={(label) => onPatchUc(node.id, { label })} />
        </div>
      </div>
    );
  }

  if (node.kind === 'usecase') {
    const accent = node.color || '#FB7185';
    return (
      <div
        style={{ borderColor: selected ? '#00F5D4' : accent }}
        className={`relative flex min-h-[68px] w-[206px] flex-col items-center justify-center rounded-[999px] border-2 px-5 py-2.5 text-center shadow-lg ${
          lightMode ? 'bg-rose-50/80 text-slate-900' : 'bg-[#1d0c17]/96 text-slate-100'
        }`}
      >
        <FourWayHandles color={accent} />
        <div className="text-xs font-bold leading-snug">
          <InlineText value={node.label} onCommit={(label) => onPatchUc(node.id, { label })} />
        </div>
        {node.priority && (
          <span className="mt-0.5 font-mono text-[8px] uppercase text-rose-300/80">
            prio: {node.priority}
          </span>
        )}
      </div>
    );
  }

  // Stickman vector SVG actor
  const accent = node.color || (node.kind === 'actor_primary' ? '#F59E0B' : '#94A3B8');
  return (
    <div
      className={`relative flex w-[112px] flex-col items-center rounded-xl border px-2 py-2 ${
        selected ? 'border-[#00F5D4] bg-cyan-500/10' : 'border-transparent hover:border-white/15'
      }`}
    >
      <FourWayHandles color={accent} />
      <svg viewBox="0 0 48 64" className="h-14 w-11" fill="none" stroke={accent} strokeWidth="2.6" strokeLinecap="round">
        <circle cx="24" cy="12" r="8" />
        <line x1="24" y1="20" x2="24" y2="42" />
        <line x1="8" y1="29" x2="40" y2="29" />
        <line x1="24" y1="42" x2="11" y2="60" />
        <line x1="24" y1="42" x2="37" y2="60" />
      </svg>
      <div className={`mt-1 text-center text-[11px] font-bold leading-tight ${lightMode ? 'text-slate-900' : 'text-white'}`}>
        <InlineText value={node.label} onCommit={(label) => onPatchUc(node.id, { label })} />
      </div>
    </div>
  );
});

/* ── G. ACT : Activity Diagram Nodes ───────────────────────────────────── */

export interface ActFlowNodeData extends Record<string, unknown> {
  node: ActNodeData;
  lightMode: boolean;
  onPatchAct: (id: string, patch: Partial<ActNodeData>) => void;
}

export const ActDiagramNode = memo(({ data, selected }: NodeProps) => {
  const { node, lightMode, onPatchAct } = data as unknown as ActFlowNodeData;

  if (node.kind === 'swimlane') {
    const accent = node.color || '#64748B';
    return (
      <div
        style={{
          width: node.width || 270,
          height: node.height || 460,
          borderColor: selected ? '#00F5D4' : accent,
        }}
        className={`relative rounded-lg border-2 ${
          lightMode ? 'bg-slate-100/45 text-slate-900' : 'bg-slate-900/25 text-slate-100'
        }`}
      >
        <div
          className={`border-b py-1.5 text-center font-mono text-[10.5px] font-bold uppercase tracking-wider ${
            lightMode ? 'border-slate-300 bg-slate-200/70' : 'border-white/15 bg-white/[0.05] text-cyan-200'
          }`}
        >
          <InlineText value={node.label} onCommit={(label) => onPatchAct(node.id, { label })} />
        </div>
      </div>
    );
  }

  if (node.kind === 'initial') {
    return (
      <div className="relative flex h-10 w-10 items-center justify-center">
        <FourWayHandles color="#E2E8F0" />
        <div
          className={`h-7 w-7 rounded-full border-2 ${
            selected ? 'border-[#00F5D4]' : 'border-slate-300'
          } ${lightMode ? 'bg-slate-900' : 'bg-slate-100'}`}
        />
      </div>
    );
  }

  if (node.kind === 'final') {
    return (
      <div className="relative flex h-11 w-11 items-center justify-center">
        <FourWayHandles color="#FB7185" />
        <div
          className={`flex h-9 w-9 items-center justify-center rounded-full border-2 ${
            selected ? 'border-[#00F5D4]' : 'border-rose-400'
          }`}
        >
          <div className="h-5 w-5 rounded-full bg-rose-400" />
        </div>
      </div>
    );
  }

  if (node.kind === 'decision') {
    return (
      <div className="relative flex h-14 w-14 items-center justify-center">
        <FourWayHandles color="#F59E0B" />
        <div
          className="h-9 w-9 rotate-45 border-2 bg-[#1a1306]"
          style={{ borderColor: selected ? '#00F5D4' : '#F59E0B' }}
        />
        <span className="pointer-events-none absolute max-w-[46px] truncate font-mono text-[8px] font-bold text-amber-200">
          {node.label}
        </span>
      </div>
    );
  }

  if (node.kind === 'fork') {
    return (
      <div
        className={`relative h-3.5 w-40 rounded-sm border ${
          lightMode ? 'bg-slate-900' : 'bg-indigo-200'
        }`}
        style={{ borderColor: selected ? '#00F5D4' : '#818CF8' }}
      >
        <FourWayHandles color="#818CF8" />
      </div>
    );
  }

  if (node.kind === 'object') {
    const accent = node.color || '#10B981';
    return (
      <div
        style={{ borderColor: selected ? '#00F5D4' : accent }}
        className={`relative min-w-[144px] rounded-none border-2 px-3 py-2 text-center font-mono text-[11px] font-semibold shadow ${
          lightMode ? 'bg-emerald-50 text-slate-900' : 'bg-[#071a14]/96 text-emerald-200'
        }`}
      >
        <FourWayHandles color={accent} />
        <div className="text-[8px] uppercase opacity-65">«object»</div>
        <InlineText value={node.label} onCommit={(label) => onPatchAct(node.id, { label })} />
      </div>
    );
  }

  const accent = node.color || '#22D3EE';
  return (
    <div
      style={{ borderColor: selected ? '#00F5D4' : accent }}
      className={`relative min-w-[186px] max-w-[236px] rounded-2xl border-2 px-4 py-2.5 text-center shadow-lg ${
        lightMode ? 'bg-white text-slate-900' : 'bg-[#071923]/96 text-slate-100'
      }`}
    >
      <FourWayHandles color={accent} />
      <div className="text-xs font-bold leading-snug">
        <InlineText value={node.label} onCommit={(label) => onPatchAct(node.id, { label })} />
      </div>
      {(node.swimlane || node.durationHint) && (
        <div className="mt-1 font-mono text-[8.5px] text-cyan-300/75">
          {node.swimlane}
          {node.durationHint ? ` · ${node.durationHint}` : ''}
        </div>
      )}
    </div>
  );
});

export const SYSML_NODE_TYPES = {
  sysmlReq: ReqDiagramNode,
  sysmlTestCase: TestCaseDiagramNode,
  sysmlBdd: BddDiagramNode,
  sysmlBddExtra: BddExtraDiagramNode,
  sysmlIbd: IbdDiagramNode,
  sysmlStm: StmDiagramNode,
  sysmlUc: UcDiagramNode,
  sysmlAct: ActDiagramNode,
};
