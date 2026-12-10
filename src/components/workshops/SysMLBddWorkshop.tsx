import React, { useState, useRef } from 'react';
import {
  Download,
  Image as ImageIcon,
  CheckCircle2,
  XCircle,
  SlidersHorizontal,
  Link2,
} from 'lucide-react';
import type { BlockStereotype, MechaProject, SysMLBddBlock } from '../../types/mecha';
import { exportPng4KFromSvg, exportSvgFromElement, slugify } from '../../engine/exportEngine';

interface SysMLBddWorkshopProps {
  project: MechaProject;
  selectedSolidId: string | null;
  onSelectSolid: (id: string | null) => void;
  onUpdateProject: (updater: (p: MechaProject) => MechaProject) => void;
  onNotify: (msg: string) => void;
}

const BLK_W = 214;
const CANVAS_W = 1040;
const CANVAS_H = 710;

const STEREOTYPE_COLOR: Record<BlockStereotype, string> = {
  system: '#00F5D4',
  subsystem: '#38BDF8',
  actuator: '#F43F5E',
  sensor: '#A78BFA',
  mechanical: '#F59E0B',
  controller: '#10B981',
  power: '#FB923C',
};

function getBlockHeight(b: SysMLBddBlock): number {
  const header = 38;
  const valuesH = b.values.length > 0 ? 16 + b.values.length * 13 : 0;
  const opsH = b.operations.length > 0 ? 16 + Math.min(3, b.operations.length) * 12 : 0;
  const partsH = b.parts.length > 0 ? 16 + Math.min(3, b.parts.length) * 11 : 0;
  return Math.max(92, header + valuesH + opsH + partsH + 6);
}

export const SysMLBddWorkshop: React.FC<SysMLBddWorkshopProps> = ({
  project,
  selectedSolidId,
  onSelectSolid,
  onUpdateProject,
  onNotify,
}) => {
  const [selectedBlockId, setSelectedBlockId] = useState<string>(
    project.bddBlocks[0]?.id ?? ''
  );
  const [dragId, setDragId] = useState<string | null>(null);
  const dragOffset = useRef({ dx: 0, dy: 0 });
  const svgRef = useRef<SVGSVGElement>(null);

  const activeBlock =
    project.bddBlocks.find((b) => b.id === selectedBlockId) ?? project.bddBlocks[0] ?? null;

  const getPos = (b: SysMLBddBlock, idx: number) =>
    b.pos ?? {
      x: idx === 0 ? 390 : 35 + ((idx - 1) % 4) * 240,
      y: idx === 0 ? 44 : 265 + Math.floor((idx - 1) / 4) * 215,
    };

  const toSvg = (cx: number, cy: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((cx - rect.left) / rect.width) * CANVAS_W,
      y: ((cy - rect.top) / rect.height) * CANVAS_H,
    };
  };

  /** Live numeric parameter update + AUTOMATIC requirement impact propagation! */
  const handleValueChange = (blockId: string, valName: string, newNum: number) => {
    onUpdateProject((p) => {
      const nextBlocks = p.bddBlocks.map((b) =>
        b.id === blockId
          ? {
              ...b,
              values: b.values.map((v) => (v.name === valName ? { ...v, value: newNum } : v)),
            }
          : b
      );

      // Special live physical couplings for Demo 1 (cylindrée) & Demo 3 (Willis ratio & k=3 assembly)
      if (p.id === 'demo-slider-crank' && (valName === 'rayon_R' || valName === 'alesage')) {
        const alesage = Number(
          nextBlocks.find((b) => b.id === 'BLK-BLOCK')?.values.find((v) => v.name === 'alesage')?.value ?? 44
        );
        const R = Number(
          nextBlocks.find((b) => b.id === 'BLK-CRANK')?.values.find((v) => v.name === 'rayon_R')?.value ?? 42
        );
        const cyl = (Math.PI * Math.pow(alesage / 2, 2) * (2 * R)) / 1000;
        const sysBlk = nextBlocks.find((b) => b.id === 'BLK-SYS');
        const cylVal = sysBlk?.values.find((v) => v.name === 'cylindree');
        if (cylVal) cylVal.value = Number(cyl.toFixed(1));
      }

      if (p.id === 'demo-planetary-gear' && (valName === 'dents_Z1' || valName === 'dents_Z0')) {
        const z1 = Number(
          nextBlocks.find((b) => b.id === 'BLK-SUN')?.values.find((v) => v.name === 'dents_Z1')?.value ?? 20
        );
        const z0 = Number(
          nextBlocks.find((b) => b.id === 'BLK-RING')?.values.find((v) => v.name === 'dents_Z0')?.value ?? 60
        );
        const rVal = nextBlocks.find((b) => b.id === 'BLK-GEAR')?.values.find((v) => v.name === 'rapport_r');
        if (rVal) rVal.value = Number((z1 / (z1 + z0)).toFixed(3));
      }

      const key = `${blockId}.${valName}`;
      const nextReqs = p.requirements.map((r) => {
        if (r.linkedValueKey === key && typeof r.targetValue === 'number') {
          let ok = true;
          if (r.comparator === '>=') ok = newNum >= r.targetValue;
          else if (r.comparator === '<=') ok = newNum <= r.targetValue;
          else if (r.comparator === '==') ok = Math.abs(newNum - r.targetValue) <= r.targetValue * 0.025;
          return {
            ...r,
            status: ok ? ('Vérifié' as const) : ('Non conforme' as const),
          };
        }
        // Planetary assembly rule REQ-2.1
        if (p.id === 'demo-planetary-gear' && r.id === 'REQ-2.1' && (valName === 'dents_Z1' || valName === 'dents_Z0')) {
          const z1 = Number(
            nextBlocks.find((b) => b.id === 'BLK-SUN')?.values.find((v) => v.name === 'dents_Z1')?.value ?? 20
          );
          const z0 = Number(
            nextBlocks.find((b) => b.id === 'BLK-RING')?.values.find((v) => v.name === 'dents_Z0')?.value ?? 60
          );
          const ok = (z1 + z0) % 3 === 0;
          return {
            ...r,
            status: ok ? ('Vérifié' as const) : ('Non conforme' as const),
            verifiedBy: ok
              ? `AUDIT-GEO-02 (${z1 + z0}/3 = ${(z1 + z0) / 3} ∈ ℕ ✓)`
              : `AUDIT-GEO-02 (${z1 + z0}/3 = ${((z1 + z0) / 3).toFixed(2)} ∉ ℕ !)`,
          };
        }
        return r;
      });

      return {
        ...p,
        updatedAt: new Date().toISOString(),
        bddBlocks: nextBlocks,
        requirements: nextReqs,
      };
    });
  };

  const impactedReqs = activeBlock
    ? project.requirements.filter((r) => r.satisfiedBy.includes(activeBlock.id))
    : [];

  return (
    <div className="h-full flex flex-col xl:flex-row overflow-hidden bg-[#060A12]">
      {/* Main BDD SVG Stage */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <div className="px-3.5 py-2 glass-panel border-x-0 border-t-0 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3">
            <span className="text-xs font-display font-bold text-white">
              SysML · Block Definition Diagram (`bdd`)
            </span>
            <div className="hidden md:flex items-center gap-3 text-[10px] font-mono text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="inline-block w-2.5 h-2.5 rotate-45 bg-[#00F5D4]" />
                Composition
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block w-2.5 h-2.5 rotate-45 border border-[#00F5D4] bg-[#070B14]" />
                Agrégation
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block w-0 h-0 border-l-[5px] border-r-[5px] border-b-[8px] border-l-transparent border-r-transparent border-b-slate-300" />
                Généralisation
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => {
                if (svgRef.current) {
                  exportSvgFromElement(svgRef.current, `${slugify(project.name)}_sysml_bdd.svg`);
                  onNotify('Diagramme SysML bdd (SVG) exporté.');
                }
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[10px] font-mono text-slate-200 cursor-pointer"
            >
              <Download className="w-3 h-3 text-[#00F5D4]" />
              SVG
            </button>
            <button
              onClick={async () => {
                if (svgRef.current) {
                  await exportPng4KFromSvg(svgRef.current, `${slugify(project.name)}_sysml_bdd_4K.png`);
                  onNotify('Diagramme SysML bdd (PNG 4K) exporté.');
                }
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[10px] font-mono text-slate-200 cursor-pointer"
            >
              <ImageIcon className="w-3 h-3 text-amber-400" />
              4K
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-hidden hud-canvas-grid">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
            className="w-full h-full select-none"
            onPointerMove={(e) => {
              if (!dragId) return;
              const pt = toSvg(e.clientX, e.clientY);
              const nx = Math.max(16, Math.min(CANVAS_W - BLK_W - 16, Math.round(pt.x - dragOffset.current.dx)));
              const ny = Math.max(38, Math.min(CANVAS_H - 130, Math.round(pt.y - dragOffset.current.dy)));
              onUpdateProject((p) => ({
                ...p,
                bddBlocks: p.bddBlocks.map((b) =>
                  b.id === dragId ? { ...b, pos: { x: nx, y: ny } } : b
                ),
              }));
            }}
            onPointerUp={() => setDragId(null)}
            onPointerLeave={() => setDragId(null)}
          >
            {/* SysML v1.6 Frame */}
            <rect
              x={10}
              y={10}
              width={CANVAS_W - 20}
              height={CANVAS_H - 20}
              rx={4}
              fill="none"
              stroke="rgba(0, 245, 212, 0.28)"
              strokeWidth={1.2}
            />
            <polygon
              points="10,10 345,10 345,26 330,35 10,35"
              fill="#0B1426"
              stroke="rgba(0, 245, 212, 0.4)"
              strokeWidth={1}
            />
            <text x={20} y={26} fontSize={10.5} fill="#E2E8F0" fontWeight={700}>
              <tspan fill="#00F5D4">bdd </tspan>[block] {project.name.slice(0, 28)}
            </text>

            {/* Orthogonal UML/SysML Relations */}
            {project.bddRelations.map((rel) => {
              const fIdx = project.bddBlocks.findIndex((b) => b.id === rel.from);
              const tIdx = project.bddBlocks.findIndex((b) => b.id === rel.to);
              if (fIdx < 0 || tIdx < 0) return null;
              const fb = project.bddBlocks[fIdx];
              const tb = project.bddBlocks[tIdx];
              const fp = getPos(fb, fIdx);
              const tp = getPos(tb, tIdx);
              const fh = getBlockHeight(fb);
              const x1 = fp.x + BLK_W / 2;
              const y1 = fp.y + fh;
              const x2 = tp.x + BLK_W / 2;
              const y2 = tp.y;
              const busY = y1 + 22;
              const isLowerRow = y2 - y1 > 190;
              const aisleX = 489;
              const subBusY = y2 - 18;
              const pathD = isLowerRow
                ? `M ${x1} ${y1 + 12} L ${x1} ${busY} L ${aisleX} ${busY} L ${aisleX} ${subBusY} L ${x2} ${subBusY} L ${x2} ${y2}`
                : `M ${x1} ${y1 + 12} L ${x1} ${busY} L ${x2} ${busY} L ${x2} ${y2}`;
              const related =
                !selectedSolidId ||
                tb.solidIds.includes(selectedSolidId);

              return (
                <g key={rel.id} opacity={related ? 0.92 : 0.2}>
                  <path
                    d={pathD}
                    fill="none"
                    stroke={rel.type === 'composition' ? '#00F5D4' : '#94A3B8'}
                    strokeWidth={1.4}
                    strokeOpacity={0.75}
                  />
                  {/* Composition (filled diamond) / Aggregation (open diamond) / Generalization (triangle) */}
                  {rel.type === 'composition' && (
                    <polygon
                      points={`${x1},${y1} ${x1 + 6},${y1 + 7} ${x1},${y1 + 14} ${x1 - 6},${y1 + 7}`}
                      fill="#00F5D4"
                      stroke="#00F5D4"
                      strokeWidth={1}
                    />
                  )}
                  {rel.type === 'aggregation' && (
                    <polygon
                      points={`${x1},${y1} ${x1 + 6},${y1 + 7} ${x1},${y1 + 14} ${x1 - 6},${y1 + 7}`}
                      fill="#070B14"
                      stroke="#94A3B8"
                      strokeWidth={1.5}
                    />
                  )}
                  {rel.type === 'generalization' && (
                    <polygon
                      points={`${x1},${y1} ${x1 + 7},${y1 + 12} ${x1 - 7},${y1 + 12}`}
                      fill="#070B14"
                      stroke="#E2E8F0"
                      strokeWidth={1.5}
                    />
                  )}
                  {rel.multiplicity && (
                    <text x={x2 + 8} y={y2 - 5} fontSize={9.5} fontWeight={700} fill="#CBD5E1">
                      {rel.multiplicity}
                    </text>
                  )}
                </g>
              );
            })}

            {/* SysML «block» Boxes with Compartments */}
            {project.bddBlocks.map((b, idx) => {
              const pos = getPos(b, idx);
              const bh = getBlockHeight(b);
              const col = STEREOTYPE_COLOR[b.stereotype] || '#00F5D4';
              const isSel = activeBlock?.id === b.id;
              const matchesSolid =
                !selectedSolidId || b.solidIds.includes(selectedSolidId);

                  let cursorY = 38;
              return (
                <g
                  key={b.id}
                  transform={`translate(${pos.x}, ${pos.y})`}
                  opacity={matchesSolid ? 1 : 0.24}
                  className="cursor-grab active:cursor-grabbing"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const pt = toSvg(e.clientX, e.clientY);
                    dragOffset.current = { dx: pt.x - pos.x, dy: pt.y - pos.y };
                    setDragId(b.id);
                    setSelectedBlockId(b.id);
                  }}
                >
                  <rect
                    width={BLK_W}
                    height={bh}
                    rx={4}
                    fill="#0B1120"
                    stroke={isSel ? '#00F5D4' : col}
                    strokeWidth={isSel ? 2.3 : 1.3}
                  />
                  {/* Header tinted band */}
                  <rect width={BLK_W} height={38} rx={4} fill={col} fillOpacity={0.12} />
                  <text x={BLK_W / 2} y={14} textAnchor="middle" fontSize={8.5} fill={col}>
                    «{b.stereotype}»
                  </text>
                  <text
                    x={BLK_W / 2}
                    y={29}
                    textAnchor="middle"
                    fontSize={11}
                    fontWeight={700}
                    fill="#F8FAFC"
                  >
                    {b.name.slice(0, 24)}
                  </text>

                  {/* Solid ID badge corner */}
                  {b.solidIds.length > 0 && b.solidIds.length <= 3 && (
                    <g transform={`translate(${BLK_W - 6}, 5)`}>
                      <text textAnchor="end" y={8} fontSize={7.6} fill="#94A3B8" fontWeight={700}>
                        {b.solidIds.join(',')}
                      </text>
                    </g>
                  )}

                  {/* values compartment */}
                  {b.values.length > 0 && (() => {
                    const yStart = cursorY;
                    cursorY += 16 + b.values.length * 13;
                    return (
                      <g>
                        <line x1={0} y1={yStart} x2={BLK_W} y2={yStart} stroke="rgba(148,163,184,0.25)" />
                        <text x={BLK_W / 2} y={yStart + 11} textAnchor="middle" fontSize={7.5} fill="#64748B" fontStyle="italic">
                          values
                        </text>
                        {b.values.map((v, vi) => (
                          <text key={v.name} x={10} y={yStart + 23 + vi * 13} fontSize={8.6} fill="#E2E8F0">
                            <tspan fill="#94A3B8">{v.name} = </tspan>
                            <tspan fill={col} fontWeight={700}>{v.value}</tspan>
                            <tspan fill="#94A3B8"> {v.unit}</tspan>
                          </text>
                        ))}
                      </g>
                    );
                  })()}

                  {/* operations compartment */}
                  {b.operations.length > 0 && (() => {
                    const shown = b.operations.slice(0, 3);
                    const yStart = cursorY;
                    cursorY += 16 + shown.length * 12;
                    return (
                      <g>
                        <line x1={0} y1={yStart} x2={BLK_W} y2={yStart} stroke="rgba(148,163,184,0.22)" />
                        <text x={BLK_W / 2} y={yStart + 11} textAnchor="middle" fontSize={7.5} fill="#64748B" fontStyle="italic">
                          operations
                        </text>
                        {shown.map((op, oi) => (
                          <text key={op} x={10} y={yStart + 22 + oi * 12} fontSize={8.3} fill="#CBD5E1">
                            + {op.slice(0, 26)}
                          </text>
                        ))}
                      </g>
                    );
                  })()}

                  {/* parts compartment */}
                  {b.parts.length > 0 && (() => {
                    const shown = b.parts.slice(0, 3);
                    const yStart = cursorY;
                    return (
                      <g>
                        <line x1={0} y1={yStart} x2={BLK_W} y2={yStart} stroke="rgba(148,163,184,0.22)" />
                        <text x={BLK_W / 2} y={yStart + 11} textAnchor="middle" fontSize={7.5} fill="#64748B" fontStyle="italic">
                          parts
                        </text>
                        {shown.map((pt, pi) => (
                          <text key={pt} x={10} y={yStart + 22 + pi * 11} fontSize={8} fill="#94A3B8">
                            ▪ {pt.slice(0, 28)}
                          </text>
                        ))}
                      </g>
                    );
                  })()}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Right Property Inspector with LIVE impact on Requirements & Kinematics */}
      <aside className="w-full xl:w-[350px] shrink-0 glass-panel border-y-0 border-r-0 overflow-y-auto p-4 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <span className="text-[11px] font-mono uppercase tracking-widest text-[#00F5D4] flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Inspecteur de Bloc BDD
          </span>
        </div>

        {activeBlock && (
          <>
            <div className="p-3 rounded-xl bg-[#060A12] border border-slate-800">
              <div
                className="text-[10px] font-mono"
                style={{ color: STEREOTYPE_COLOR[activeBlock.stereotype] }}
              >
                «{activeBlock.stereotype}» · {activeBlock.id}
              </div>
              <h3 className="font-display font-bold text-base text-white mt-0.5">
                {activeBlock.name}
              </h3>

              {activeBlock.solidIds.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  <span className="text-[10px] font-mono text-slate-400 mr-1">Solides :</span>
                  {activeBlock.solidIds.map((sid) => {
                    const s = project.solids.find((item) => item.id === sid);
                    return (
                      <button
                        key={sid}
                        onClick={() => onSelectSolid(selectedSolidId === sid ? null : sid)}
                        className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer"
                        style={{
                          borderColor: s?.color || '#64748B',
                          color: s?.color || '#CBD5E1',
                          backgroundColor: `${s?.color || '#64748B'}18`,
                        }}
                      >
                        {sid}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Editable Values (Parametric impact!) */}
            <div className="space-y-2.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                Paramètres (`values`) — Impact temps réel
              </div>
              {activeBlock.values.map((v) => {
                const isNum = typeof v.value === 'number';
                return (
                  <div
                    key={v.name}
                    className="p-2.5 rounded-xl bg-[#060A12] border border-slate-800 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-slate-300">{v.name}</span>
                      <span className="text-[#00F5D4] font-bold">
                        {v.value} <span className="text-slate-400 font-normal">{v.unit}</span>
                      </span>
                    </div>
                    {isNum && v.editable && (
                      <input
                        type="range"
                        min={v.min ?? 0}
                        max={v.max ?? Number(v.value) * 2 + 10}
                        step={v.step ?? (Number(v.value) < 5 ? 0.05 : 1)}
                        value={Number(v.value)}
                        onChange={(e) =>
                          handleValueChange(activeBlock.id, v.name, Number(e.target.value))
                        }
                        className="hud-slider w-full"
                      />
                    )}
                  </div>
                );
              })}
              <p className="text-[10.5px] text-slate-500 leading-snug">
                Déplacez un curseur : les exigences liées (<code className="text-slate-300">req</code>) et la géométrie du simulateur cinématique se mettent à jour instantanément !
              </p>
            </div>

            {/* Linked Requirements Impact Preview */}
            <div className="space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Link2 className="w-3 h-3 text-emerald-400" />
                Impact sur Exigences ({impactedReqs.length})
              </div>
              {impactedReqs.length === 0 ? (
                <div className="text-[11px] text-slate-500 p-2.5 rounded-lg bg-[#060A12] border border-slate-800">
                  Aucune exigence liée directement à ce bloc.
                </div>
              ) : (
                impactedReqs.map((r) => {
                  const ok = r.status === 'Vérifié';
                  const bad = r.status === 'Non conforme';
                  return (
                    <div
                      key={r.id}
                      className={`p-2.5 rounded-xl border text-xs ${
                        bad
                          ? 'bg-rose-500/10 border-rose-500/45'
                          : ok
                          ? 'bg-emerald-500/8 border-emerald-500/35'
                          : 'bg-amber-500/8 border-amber-500/35'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold text-white">{r.id}</span>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-mono font-semibold ${
                            bad ? 'text-rose-300' : ok ? 'text-emerald-300' : 'text-amber-300'
                          }`}
                        >
                          {bad ? <XCircle className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                          {r.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-200 mt-0.5">{r.title}</div>
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                        Cible : {r.criterion}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Operations */}
            {activeBlock.operations.length > 0 && (
              <div className="p-2.5 rounded-xl bg-[#060A12] border border-slate-800">
                <div className="text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Opérations (`operations`)
                </div>
                <ul className="space-y-1 font-mono text-[11px] text-slate-300">
                  {activeBlock.operations.map((op) => (
                    <li key={op}>+ {op}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </aside>
    </div>
  );
};
