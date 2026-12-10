/**
 * ============================================================================
 * SI-STUDIO V14 — INTERACTIVE SEQUENCE DIAGRAM (`SEQ`) CANVAS
 * Vertical lifelines (:Acteur / :BlocBDD), auto-numbered horizontal messages
 * (`1:`, `2:`, `3:`…), drag-to-reorder messages vertically, activation bars,
 * combined fragments (`alt`, `opt`, `loop`, `par`), drop from Left Palette,
 * inline double-click editing & zoom control. ZERO FORCED DEMO.
 * Développement de RYAD YAZIDI
 * ============================================================================
 */

import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import type {
  SeqDiagramModel,
  SeqFragment,
  SeqLifeline,
  SeqMessage,
  SeqMessageKind,
} from '../../sysml/sysmlExtendedTypes';
import {
  SYSML_DRAG_MIME,
  type PaletteNodeTool,
} from './sysmlPaletteCatalog';
import type { SysMLSelection } from './useSysMLStore';

interface SysMLSeqCanvasProps {
  frameTitle: string;
  seq: SeqDiagramModel;
  activeMessageKind: SeqMessageKind;
  selection: SysMLSelection;
  lightMode: boolean;
  onChangeSeq: (updater: (prev: SeqDiagramModel) => SeqDiagramModel) => void;
  onSelect: (sel: SysMLSelection) => void;
  onDropPaletteTool: (tool: PaletteNodeTool) => void;
  onNotify: (msg: string) => void;
  containerRef?: React.RefObject<HTMLDivElement | null>;
}

const COL_W = 206;
const LEFT_PAD = 76;
const HEADER_Y = 64;
const MSG_START_Y = 152;
const MSG_ROW_H = 56;

const FRAG_COLORS: Record<SeqFragment['kind'], string> = {
  alt: '#38BDF8',
  opt: '#34D399',
  loop: '#F59E0B',
  par: '#A78BFA',
  ref: '#94A3B8',
};

export const SysMLSeqCanvas: React.FC<SysMLSeqCanvasProps> = ({
  frameTitle,
  seq,
  activeMessageKind,
  selection,
  lightMode,
  onChangeSeq,
  onSelect,
  onDropPaletteTool,
  onNotify,
  containerRef,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pendingFromId, setPendingFromId] = useState<string | null>(null);
  const [dragMsgIdx, setDragMsgIdx] = useState<number | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [draftLabel, setDraftLabel] = useState('');

  const addMessageBetween = (fromId: string, toId: string, kindOverride?: SeqMessageKind) => {
    const kind: SeqMessageKind =
      fromId === toId ? 'self' : kindOverride ?? activeMessageKind ?? 'sync';
    const nextNum = seq.messages.length + 1;
    const id = `msg-${Date.now().toString(36).slice(-4)}-${nextNum}`;
    const msg: SeqMessage = {
      id,
      from: fromId,
      to: toId,
      label: kind === 'reply' ? 'résultatOK' : kind === 'self' ? 'traiterInterne()' : `message${nextNum}()`,
      kind,
    };
    onChangeSeq((prev) => ({ ...prev, messages: [...prev.messages, msg] }));
    onSelect({ diagram: 'seq', kind: 'edge', id, nodeSubKind: 'message' });
    setPendingFromId(null);
    onNotify(`Message ${nextNum} (${kind}) ajouté.`);
  };

  const handleLifelineClick = (ll: SeqLifeline) => {
    if (pendingFromId) {
      addMessageBetween(pendingFromId, ll.id);
      return;
    }
    onSelect({ diagram: 'seq', kind: 'node', id: ll.id, nodeSubKind: 'lifeline' });
  };

  const moveMessage = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= seq.messages.length) return;
    onChangeSeq((prev) => {
      const copy = [...prev.messages];
      const [item] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, item);
      return { ...prev, messages: copy };
    });
  };

  const svgW = Math.max(920, LEFT_PAD * 2 + Math.max(1, seq.lifelines.length) * COL_W);
  const svgH = Math.max(540, MSG_START_Y + Math.max(4, seq.messages.length + 2) * MSG_ROW_H + 60);
  const xCenter = new Map<string, number>();
  seq.lifelines.forEach((ll, idx) => xCenter.set(ll.id, LEFT_PAD + idx * COL_W + COL_W / 2));

  const isEmpty = seq.lifelines.length === 0 && seq.messages.length === 0;

  return (
    <div
      ref={containerRef}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={(e) => {
        e.preventDefault();
        const raw = e.dataTransfer.getData(SYSML_DRAG_MIME);
        if (!raw) return;
        try {
          const tool = JSON.parse(raw) as PaletteNodeTool;
          onDropPaletteTool(tool);
        } catch {
          // ignore
        }
      }}
      className={`relative flex h-full w-full flex-col overflow-hidden ${
        lightMode ? 'bg-[#f8fafc] text-slate-900' : 'bg-[#040812] text-slate-100'
      }`}
      style={{
        backgroundImage: lightMode
          ? 'radial-gradient(circle, rgba(15,23,42,0.12) 1px, transparent 1px)'
          : 'radial-gradient(circle, rgba(148,163,184,0.16) 1px, transparent 1px)',
        backgroundSize: '20px 20px',
      }}
    >
      {/* Official OMG SysML Pentagon Frame Tab */}
      <div className="pointer-events-none absolute left-3 top-3 z-20 flex items-center">
        <div
          className={`border px-3 py-1 font-mono text-[11px] font-bold shadow ${
            lightMode
              ? 'border-indigo-400 bg-white/95 text-slate-900'
              : 'border-indigo-400/55 bg-[#091124]/95 text-slate-100'
          }`}
          style={{ clipPath: 'polygon(0 0, 100% 0, 100% 66%, calc(100% - 12px) 100%, 0 100%)' }}
        >
          <span className="text-indigo-400">sd</span>{' '}
          <span className="opacity-65">[interaction]</span> {frameTitle}
        </div>
      </div>

      {/* Quick Sequence Strip (top-right) */}
      <div
        data-sysml-export-ignore="true"
        className="absolute right-3 top-3 z-20 flex items-center gap-1.5"
      >
        {seq.lifelines.length >= 1 && (
          <button
            type="button"
            onClick={() => {
              if (seq.lifelines.length === 1) {
                addMessageBetween(seq.lifelines[0].id, seq.lifelines[0].id, 'self');
              } else if (pendingFromId) {
                setPendingFromId(null);
              } else {
                const a = seq.lifelines[0].id;
                const b = seq.lifelines[Math.min(1, seq.lifelines.length - 1)].id;
                addMessageBetween(a, b);
              }
            }}
            className="inline-flex h-7 items-center gap-1 rounded-md bg-indigo-500 px-2.5 text-[11px] font-bold text-white shadow hover:bg-indigo-400 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {pendingFromId ? 'Annuler câblage' : `+ Message (${activeMessageKind})`}
          </button>
        )}
        <div
          className={`flex items-center rounded-md border px-1 py-0.5 font-mono text-[10px] ${
            lightMode ? 'border-slate-300 bg-white' : 'border-white/15 bg-[#080f1e]'
          }`}
        >
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.1).toFixed(2))))}
            className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <ZoomOut className="h-3 w-3" />
          </button>
          <span className="w-10 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
            className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <ZoomIn className="h-3 w-3" />
          </button>
        </div>
      </div>

      {pendingFromId && (
        <div className="absolute left-1/2 top-12 z-20 -translate-x-1/2 rounded-full border border-cyan-400/50 bg-[#071526]/95 px-3.5 py-1 font-mono text-[10.5px] text-cyan-200 shadow-lg">
          Cliquez sur la ligne de vie destination pour tracer le message ({activeMessageKind}) · Même ligne = auto-appel
        </div>
      )}

      {/* Truly Empty Canvas Watermark (Zero Forced Demo) */}
      {isEmpty ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <div
            className={`max-w-md rounded-2xl border border-dashed p-6 ${
              lightMode ? 'border-slate-300 bg-white/80' : 'border-white/15 bg-[#070d1c]/75'
            }`}
          >
            <div className="font-mono text-[11px] font-bold uppercase tracking-widest text-indigo-400">
              Canvas SEQ Vierge
            </div>
            <p className="mt-2 text-xs opacity-70">
              Glissez ou cliquez sur une <strong>Ligne de Vie</strong> dans la palette de gauche pour démarrer votre diagramme de séquence de zéro.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onDropPaletteTool({
                    id: 'seq-ll-actor',
                    diagram: 'seq',
                    kind: 'lifeline_actor',
                    label: 'Opérateur',
                    accent: '#F59E0B',
                    glyph: '웃',
                    category: 'Lignes de vie',
                    description: '',
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> :Acteur
              </button>
              <button
                type="button"
                onClick={() =>
                  onDropPaletteTool({
                    id: 'seq-ll-block',
                    diagram: 'seq',
                    kind: 'lifeline_system',
                    label: 'Système',
                    accent: '#00F5D4',
                    glyph: '▯',
                    category: 'Lignes de vie',
                    description: '',
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/45 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> :BlocBDD
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto p-6 pt-12">
          <div
            style={{
              width: svgW * zoom,
              height: svgH * zoom,
              transformOrigin: '0 0',
            }}
            className="relative"
          >
            <div
              style={{
                width: svgW,
                height: svgH,
                transform: `scale(${zoom})`,
                transformOrigin: '0 0',
              }}
              onClick={() => onSelect({ diagram: 'seq', kind: 'none', id: null })}
              className="relative"
            >
              {/* Combined Fragments (alt / opt / loop / par) */}
              {seq.fragments.map((frag) => {
                const topY = MSG_START_Y + frag.startIdx * MSG_ROW_H - 26;
                const botY = MSG_START_Y + Math.max(frag.startIdx, frag.endIdx) * MSG_ROW_H + 28;
                const color = FRAG_COLORS[frag.kind] || '#38BDF8';
                const isSel = selection.diagram === 'seq' && selection.id === frag.id;
                return (
                  <div
                    key={frag.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect({ diagram: 'seq', kind: 'node', id: frag.id, nodeSubKind: 'fragment' });
                    }}
                    style={{
                      left: LEFT_PAD - 24,
                      top: topY,
                      width: Math.max(320, seq.lifelines.length * COL_W + 48),
                      height: Math.max(76, botY - topY),
                      borderColor: isSel ? '#00F5D4' : color,
                      backgroundColor: `${color}0a`,
                    }}
                    className="absolute rounded-md border-2 border-dashed cursor-pointer"
                  >
                    <div
                      style={{
                        backgroundColor: color,
                        clipPath: 'polygon(0 0, 100% 0, 100% 62%, calc(100% - 10px) 100%, 0 100%)',
                      }}
                      className="inline-block px-2.5 py-0.5 font-mono text-[10px] font-black uppercase text-slate-950"
                    >
                      {frag.kind}
                    </div>
                    <span className="ml-2 font-mono text-[10px] font-semibold" style={{ color }}>
                      [{frag.condition}]
                    </span>
                  </div>
                );
              })}

              {/* Vertical Lifelines */}
              {seq.lifelines.map((ll) => {
                const cx = xCenter.get(ll.id) ?? 180;
                const isSel = selection.diagram === 'seq' && selection.id === ll.id;
                const isSource = pendingFromId === ll.id;
                return (
                  <React.Fragment key={ll.id}>
                    {/* Dashed vertical lifeline */}
                    <div
                      style={{
                        left: cx - 1,
                        top: HEADER_Y + 58,
                        height: svgH - HEADER_Y - 88,
                        borderLeftColor: isSel ? '#00F5D4' : ll.color,
                      }}
                      className="pointer-events-none absolute border-l-2 border-dashed opacity-40"
                    />
                    {/* Subtle activation bar covering messages touching this lifeline */}
                    {seq.messages.some((m) => m.from === ll.id || m.to === ll.id) && (
                      <div
                        style={{
                          left: cx - 5,
                          top: MSG_START_Y - 10,
                          height: Math.max(32, seq.messages.length * MSG_ROW_H - 12),
                          borderColor: ll.color,
                          backgroundColor: `${ll.color}22`,
                        }}
                        className="pointer-events-none absolute w-2.5 rounded-sm border"
                      />
                    )}
                    {/* Lifeline header box */}
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        handleLifelineClick(ll);
                      }}
                      style={{
                        left: cx - 80,
                        top: HEADER_Y,
                        borderColor: isSource ? '#F59E0B' : isSel ? '#00F5D4' : ll.color,
                      }}
                      className={`group absolute flex w-[160px] flex-col items-center rounded-lg border-2 px-2.5 py-2 text-center shadow-lg transition cursor-pointer ${
                        lightMode ? 'bg-white text-slate-900' : 'bg-[#091224]/96 text-white'
                      }`}
                    >
                      <span className="font-mono text-[8.5px]" style={{ color: ll.color }}>
                        «{ll.stereotype || ll.kind}»
                      </span>
                      <span className="mt-0.5 max-w-full truncate text-xs font-bold underline decoration-white/30 underline-offset-2">
                        :{ll.name}
                      </span>
                      <button
                        type="button"
                        title="Tirer un message depuis cette ligne de vie"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPendingFromId((prev) => (prev === ll.id ? null : ll.id));
                        }}
                        className="mt-1 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[8px] text-cyan-200 opacity-0 transition group-hover:opacity-100 hover:bg-cyan-500/30 cursor-pointer"
                      >
                        {isSource ? '● Source active' : '+ Tirer msg →'}
                      </button>
                    </div>
                  </React.Fragment>
                );
              })}

              {/* Horizontal Numbered Messages (SVG Arrows + Drag Reorder Controls) */}
              <svg
                width={svgW}
                height={svgH}
                className="pointer-events-none absolute inset-0"
              >
                <defs>
                  <marker id="seq-sync-arrow" viewBox="0 0 12 12" refX="10.5" refY="6" markerWidth="9" markerHeight="9" orient="auto">
                    <path d="M 1 1 L 11 6 L 1 11 Z" fill="#00F5D4" />
                  </marker>
                  <marker id="seq-async-arrow" viewBox="0 0 12 12" refX="10.5" refY="6" markerWidth="10" markerHeight="10" orient="auto">
                    <path d="M 2 2 L 10.5 6 L 2 10" fill="none" stroke="#F59E0B" strokeWidth="1.9" />
                  </marker>
                  <marker id="seq-reply-arrow" viewBox="0 0 12 12" refX="10.5" refY="6" markerWidth="9" markerHeight="9" orient="auto">
                    <path d="M 2 2 L 10.5 6 L 2 10" fill="none" stroke="#94A3B8" strokeWidth="1.7" />
                  </marker>
                  <marker id="seq-self-arrow" viewBox="0 0 12 12" refX="10.5" refY="6" markerWidth="9" markerHeight="9" orient="auto">
                    <path d="M 1 1 L 11 6 L 1 11 Z" fill="#A78BFA" />
                  </marker>
                </defs>
                {seq.messages.map((m, idx) => {
                  const x1 = xCenter.get(m.from) ?? LEFT_PAD + COL_W / 2;
                  const x2 = xCenter.get(m.to) ?? x1;
                  const y = MSG_START_Y + idx * MSG_ROW_H;
                  const stroke =
                    m.kind === 'reply'
                      ? '#94A3B8'
                      : m.kind === 'async'
                        ? '#F59E0B'
                        : m.kind === 'self' || x1 === x2
                          ? '#A78BFA'
                          : '#00F5D4';
                  const marker =
                    m.kind === 'reply'
                      ? 'url(#seq-reply-arrow)'
                      : m.kind === 'async'
                        ? 'url(#seq-async-arrow)'
                        : m.kind === 'self' || x1 === x2
                          ? 'url(#seq-self-arrow)'
                          : 'url(#seq-sync-arrow)';

                  if (m.kind === 'self' || x1 === x2) {
                    return (
                      <path
                        key={m.id}
                        d={`M ${x1 + 5} ${y - 8} H ${x1 + 58} V ${y + 16} H ${x1 + 7}`}
                        fill="none"
                        stroke={stroke}
                        strokeWidth="2.1"
                        markerEnd={marker}
                      />
                    );
                  }
                  const dir = x2 > x1 ? 1 : -1;
                  return (
                    <line
                      key={m.id}
                      x1={x1 + dir * 6}
                      y1={y}
                      x2={x2 - dir * 8}
                      y2={y}
                      stroke={stroke}
                      strokeWidth="2.1"
                      strokeDasharray={m.kind === 'reply' ? '6 4' : undefined}
                      markerEnd={marker}
                    />
                  );
                })}
              </svg>

              {/* Interactive Message Label Pills (draggable vertically to reorder!) */}
              {seq.messages.map((m, idx) => {
                const x1 = xCenter.get(m.from) ?? LEFT_PAD + COL_W / 2;
                const x2 = xCenter.get(m.to) ?? x1;
                const y = MSG_START_Y + idx * MSG_ROW_H;
                const isSelf = m.kind === 'self' || x1 === x2;
                const labelX = isSelf ? x1 + 66 : (x1 + x2) / 2;
                const isSel = selection.diagram === 'seq' && selection.id === m.id;
                const isEditing = editingMsgId === m.id;

                return (
                  <div
                    key={m.id}
                    draggable={!isEditing}
                    onDragStart={(e) => {
                      e.stopPropagation();
                      setDragMsgIdx(idx);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (dragMsgIdx !== null) {
                        moveMessage(dragMsgIdx, idx);
                        setDragMsgIdx(null);
                      }
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect({ diagram: 'seq', kind: 'edge', id: m.id, nodeSubKind: 'message' });
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setEditingMsgId(m.id);
                      setDraftLabel(m.label);
                    }}
                    style={{
                      left: labelX,
                      top: isSelf ? y - 16 : y - 24,
                      transform: isSelf ? undefined : 'translateX(-50%)',
                    }}
                    className={`group absolute flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] shadow cursor-grab active:cursor-grabbing ${
                      isSel
                        ? 'border-[#00F5D4] bg-[#091d30] text-white'
                        : lightMode
                          ? 'border-slate-300 bg-white/95 text-slate-900'
                          : 'border-white/12 bg-[#070f20]/95 text-slate-100'
                    }`}
                  >
                    <span className="font-bold text-indigo-400">{idx + 1}:</span>
                    {isEditing ? (
                      <input
                        autoFocus
                        value={draftLabel}
                        onChange={(e) => setDraftLabel(e.target.value)}
                        onBlur={() => {
                          if (draftLabel.trim()) {
                            onChangeSeq((prev) => ({
                              ...prev,
                              messages: prev.messages.map((x) =>
                                x.id === m.id ? { ...x, label: draftLabel.trim() } : x
                              ),
                            }));
                          }
                          setEditingMsgId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          if (e.key === 'Escape') setEditingMsgId(null);
                        }}
                        className="w-32 bg-black/60 px-1 text-white outline-none"
                      />
                    ) : (
                      <span className="whitespace-nowrap">
                        {m.guard ? `[${m.guard}] ` : ''}
                        {m.label}
                      </span>
                    )}
                    <span
                      data-sysml-export-ignore="true"
                      className="ml-1 hidden items-center gap-0.5 group-hover:inline-flex"
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveMessage(idx, idx - 1);
                        }}
                        className="rounded p-0.5 hover:bg-white/15 cursor-pointer"
                        title="Monter"
                      >
                        <ArrowUp className="h-2.5 w-2.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveMessage(idx, idx + 1);
                        }}
                        className="rounded p-0.5 hover:bg-white/15 cursor-pointer"
                        title="Descendre"
                      >
                        <ArrowDown className="h-2.5 w-2.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onChangeSeq((prev) => ({
                            ...prev,
                            messages: prev.messages.filter((x) => x.id !== m.id),
                          }));
                        }}
                        className="rounded p-0.5 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                        title="Supprimer"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
