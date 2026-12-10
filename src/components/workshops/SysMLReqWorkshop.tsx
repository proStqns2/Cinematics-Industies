import React, { useState, useRef } from 'react';
import {
  Plus,
  Trash2,
  Download,
  Image as ImageIcon,
  Table2,
  GitBranch,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Clock,
  XCircle,
  ShieldCheck,
} from 'lucide-react';
import type {
  MechaProject,
  ReqStatus,
  ReqType,
  SysMLRequirement,
} from '../../types/mecha';
import { exportPng4KFromSvg, exportSvgFromElement, slugify } from '../../engine/exportEngine';

interface SysMLReqWorkshopProps {
  project: MechaProject;
  selectedSolidId: string | null;
  onUpdateProject: (updater: (p: MechaProject) => MechaProject) => void;
  onRunAuditPrompt: (prompt: string) => void;
  onOpenQcAudit?: () => void;
  onNotify: (msg: string) => void;
}

const REQ_W = 264;
const REQ_H = 128;
const CANVAS_W = 1040;
const CANVAS_H = 620;

function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length <= maxChars) {
      cur = (cur + ' ' + w).trim();
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length + 2) {
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, maxChars - 1) + '…';
  }
  return lines;
}

const STATUS_STYLE: Record<ReqStatus, { color: string; bg: string; Icon: React.FC<{ className?: string }> }> = {
  Vérifié: { color: '#10B981', bg: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40', Icon: CheckCircle2 },
  Partiel: { color: '#F59E0B', bg: 'bg-amber-500/15 text-amber-300 border-amber-500/40', Icon: Clock },
  'À vérifier': { color: '#38BDF8', bg: 'bg-sky-500/15 text-sky-300 border-sky-500/40', Icon: AlertCircle },
  'Non conforme': { color: '#F43F5E', bg: 'bg-rose-500/15 text-rose-300 border-rose-500/40', Icon: XCircle },
};

const TYPE_COLOR: Record<ReqType, string> = {
  Fonctionnelle: '#00F5D4',
  Performance: '#38BDF8',
  Contrainte: '#A78BFA',
  Sécurité: '#F43F5E',
};

export const SysMLReqWorkshop: React.FC<SysMLReqWorkshopProps> = ({
  project,
  selectedSolidId,
  onUpdateProject,
  onRunAuditPrompt,
  onOpenQcAudit,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'diagram' | 'matrix'>('diagram');
  const [selectedReqId, setSelectedReqId] = useState<string | null>(
    project.requirements[0]?.id ?? null
  );
  const [dragId, setDragId] = useState<string | null>(null);
  const dragOffset = useRef({ dx: 0, dy: 0 });
  const svgRef = useRef<SVGSVGElement>(null);

  const selectedReq =
    project.requirements.find((r) => r.id === selectedReqId) ?? project.requirements[0] ?? null;

  const getReqPos = (r: SysMLRequirement, idx: number) =>
    r.pos ?? {
      x: 40 + (idx % 3) * 320,
      y: 48 + Math.floor(idx / 3) * 175,
    };

  const blockHighlightIds = new Set(
    selectedSolidId
      ? project.bddBlocks
          .filter((b) => b.solidIds.includes(selectedSolidId))
          .map((b) => b.id)
      : []
  );

  const isReqRelatedToSolid = (r: SysMLRequirement) =>
    !selectedSolidId || r.satisfiedBy.some((bid) => blockHighlightIds.has(bid));

  const toSvg = (cx: number, cy: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((cx - rect.left) / rect.width) * CANVAS_W,
      y: ((cy - rect.top) / rect.height) * CANVAS_H,
    };
  };

  const addRequirement = () => {
    const newId = `REQ-${project.requirements.length + 1}.0`;
    const newReq: SysMLRequirement = {
      id: newId,
      title: 'Nouvelle exigence',
      text: 'Le système doit satisfaire ce critère technique mesurable en fonctionnement nominal.',
      type: 'Performance',
      criterion: 'Tolérance ±5 %',
      status: 'À vérifier',
      parentId: project.requirements[0]?.id,
      satisfiedBy: project.bddBlocks[0] ? [project.bddBlocks[0].id] : [],
      verifiedBy: 'Essai / Simulation',
      pos: { x: 80 + (project.requirements.length % 3) * 290, y: 450 },
    };
    onUpdateProject((p) => ({
      ...p,
      updatedAt: new Date().toISOString(),
      requirements: [...p.requirements, newReq],
    }));
    setSelectedReqId(newId);
    onNotify(`Exigence ${newId} ajoutée.`);
  };

  const updateReq = (id: string, patch: Partial<SysMLRequirement>) => {
    onUpdateProject((p) => ({
      ...p,
      updatedAt: new Date().toISOString(),
      requirements: p.requirements.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  };

  const deleteReq = (id: string) => {
    onUpdateProject((p) => ({
      ...p,
      updatedAt: new Date().toISOString(),
      requirements: p.requirements
        .filter((r) => r.id !== id)
        .map((r) => (r.parentId === id ? { ...r, parentId: undefined } : r)),
    }));
    setSelectedReqId(null);
    onNotify(`Exigence ${id} supprimée.`);
  };

  const toggleSatisfy = (reqId: string, blockId: string) => {
    onUpdateProject((p) => ({
      ...p,
      updatedAt: new Date().toISOString(),
      requirements: p.requirements.map((r) => {
        if (r.id !== reqId) return r;
        const exists = r.satisfiedBy.includes(blockId);
        return {
          ...r,
          satisfiedBy: exists
            ? r.satisfiedBy.filter((x) => x !== blockId)
            : [...r.satisfiedBy, blockId],
        };
      }),
    }));
  };

  const verifiedCount = project.requirements.filter((r) => r.status === 'Vérifié').length;
  const nonConformCount = project.requirements.filter((r) => r.status === 'Non conforme').length;

  return (
    <div className="h-full flex flex-col xl:flex-row overflow-hidden bg-[#060A12]">
      {/* Main Diagram / Matrix Stage */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Toolbar */}
        <div className="px-3.5 py-2 glass-panel border-x-0 border-t-0 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-[#060A12] p-0.5 rounded-lg border border-slate-800">
              <button
                onClick={() => setViewMode('diagram')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono cursor-pointer ${
                  viewMode === 'diagram'
                    ? 'bg-[#00F5D4] text-[#070B14] font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" />
                Diagramme req
              </button>
              <button
                onClick={() => setViewMode('matrix')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono cursor-pointer ${
                  viewMode === 'matrix'
                    ? 'bg-[#00F5D4] text-[#070B14] font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                Matrice Traçabilité
              </button>
            </div>

            <span className="hidden sm:inline text-[11px] font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-full">
              {verifiedCount}/{project.requirements.length} vérifiées
            </span>
            {nonConformCount > 0 && (
              <span className="text-[11px] font-mono text-rose-300 bg-rose-500/12 border border-rose-500/40 px-2 py-0.5 rounded-full">
                {nonConformCount} non conforme(s)
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={addRequirement}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00F5D4]/15 hover:bg-[#00F5D4]/25 border border-[#00F5D4]/45 text-[#00F5D4] text-[11px] font-mono font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Exigence
            </button>
            <button
              onClick={() =>
                onRunAuditPrompt(
                  'Vérifie la cohérence de toutes les exigences SysML et signale toute exigence manquante ou non conforme.'
                )
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 text-violet-200 text-[11px] font-mono cursor-pointer"
              title="Lancer un audit de cohérence dans le Copilote"
            >
              <Sparkles className="w-3 h-3" />
              <span className="hidden md:inline">Auditer</span>
            </button>
            {onOpenQcAudit && (
              <button
                onClick={onOpenQcAudit}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/12 hover:bg-emerald-500/22 border border-emerald-500/40 text-emerald-300 text-[11px] font-mono cursor-pointer"
                title="Ouvrir le Contrôle Qualité SysML & Auto-Réparation"
              >
                <ShieldCheck className="w-3 h-3" />
                <span className="hidden md:inline">QC SysML</span>
              </button>
            )}
            {viewMode === 'diagram' && (
              <>
                <button
                  onClick={() => {
                    if (svgRef.current) {
                      exportSvgFromElement(svgRef.current, `${slugify(project.name)}_sysml_req.svg`);
                      onNotify('Diagramme SysML req (SVG) exporté.');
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
                      await exportPng4KFromSvg(svgRef.current, `${slugify(project.name)}_sysml_req_4K.png`);
                      onNotify('Diagramme SysML req (PNG 4K) exporté.');
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[10px] font-mono text-slate-200 cursor-pointer"
                >
                  <ImageIcon className="w-3 h-3 text-amber-400" />
                  4K
                </button>
              </>
            )}
          </div>
        </div>

        {viewMode === 'diagram' ? (
          <div className="flex-1 min-h-0 overflow-hidden hud-canvas-grid">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
              className="w-full h-full select-none"
              onPointerMove={(e) => {
                if (!dragId) return;
                const pt = toSvg(e.clientX, e.clientY);
                const nx = Math.max(18, Math.min(CANVAS_W - REQ_W - 18, Math.round(pt.x - dragOffset.current.dx)));
                const ny = Math.max(36, Math.min(CANVAS_H - REQ_H - 18, Math.round(pt.y - dragOffset.current.dy)));
                updateReq(dragId, { pos: { x: nx, y: ny } });
              }}
              onPointerUp={() => setDragId(null)}
              onPointerLeave={() => setDragId(null)}
            >
              <defs>
                <marker
                  id="req-arrow"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto"
                >
                  <path d="M 1 1 L 9 5 L 1 9" fill="none" stroke="#94A3B8" strokeWidth="1.6" />
                </marker>
              </defs>

              {/* OMG SysML v1.6 Package Frame */}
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
                points="10,10 340,10 340,26 326,35 10,35"
                fill="#0B1426"
                stroke="rgba(0, 245, 212, 0.4)"
                strokeWidth={1}
              />
              <text x={20} y={26} fontSize={10.5} fill="#E2E8F0" fontWeight={700}>
                <tspan fill="#00F5D4">req </tspan>[package] {project.name.slice(0, 28)}
              </text>

              {/* «deriveReqt» Dashed Orthogonal Arrows */}
              {project.requirements.map((r, idx) => {
                if (!r.parentId) return null;
                const pIdx = project.requirements.findIndex((x) => x.id === r.parentId);
                if (pIdx < 0) return null;
                const parent = project.requirements[pIdx];
                const cPos = getReqPos(r, idx);
                const pPos = getReqPos(parent, pIdx);
                const x1 = cPos.x + REQ_W / 2;
                const y1 = cPos.y;
                const x2 = pPos.x + REQ_W / 2;
                const y2 = pPos.y + REQ_H;
                const midY = (y1 + y2) / 2;
                const active = isReqRelatedToSolid(r);
                return (
                  <g key={`drv-${r.id}`} opacity={active ? 0.85 : 0.18}>
                    <path
                      d={`M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2 + 2}`}
                      fill="none"
                      stroke="#94A3B8"
                      strokeWidth={1.4}
                      strokeDasharray="6 4"
                      markerEnd="url(#req-arrow)"
                    />
                    <rect
                      x={(x1 + x2) / 2 - 42}
                      y={midY - 9}
                      width={84}
                      height={16}
                      rx={3}
                      fill="#070B14"
                    />
                    <text
                      x={(x1 + x2) / 2}
                      y={midY + 3}
                      textAnchor="middle"
                      fontSize={8.5}
                      fill="#94A3B8"
                    >
                      «deriveReqt»
                    </text>
                  </g>
                );
              })}

              {/* SysML «requirement» Boxes */}
              {project.requirements.map((r, idx) => {
                const pos = getReqPos(r, idx);
                const isSel = selectedReq?.id === r.id;
                const related = isReqRelatedToSolid(r);
                const stColor = STATUS_STYLE[r.status].color;
                const tpColor = TYPE_COLOR[r.type];
                const wrapped = wrapText(r.text, 40, 2);
                const satNames = r.satisfiedBy
                  .map((bid) => project.bddBlocks.find((b) => b.id === bid)?.name || bid)
                  .join(', ');

                return (
                  <g
                    key={r.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    opacity={related ? 1 : 0.24}
                    className="cursor-grab active:cursor-grabbing"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const pt = toSvg(e.clientX, e.clientY);
                      dragOffset.current = { dx: pt.x - pos.x, dy: pt.y - pos.y };
                      setDragId(r.id);
                      setSelectedReqId(r.id);
                    }}
                  >
                    <rect
                      width={REQ_W}
                      height={REQ_H}
                      rx={5}
                      fill="#0B1120"
                      stroke={isSel ? '#00F5D4' : stColor}
                      strokeWidth={isSel ? 2.2 : 1.3}
                    />
                    {/* Top accent bar */}
                    <rect width={REQ_W} height={4} rx={2} fill={stColor} />
                    {/* Header compartment */}
                    <text x={REQ_W / 2} y={19} textAnchor="middle" fontSize={8.5} fill={tpColor}>
                      «requirement · {r.type.toLowerCase()}»
                    </text>
                    <text
                      x={REQ_W / 2}
                      y={34}
                      textAnchor="middle"
                      fontSize={11}
                      fontWeight={700}
                      fill="#F8FAFC"
                    >
                      {r.title.slice(0, 31)}
                    </text>
                    <line x1={0} y1={43} x2={REQ_W} y2={43} stroke="rgba(148,163,184,0.22)" />

                    {/* id & text compartment */}
                    <text x={10} y={58} fontSize={9.2} fill="#CBD5E1">
                      <tspan fontWeight={700} fill="#00F5D4">id = </tspan>
                      "{r.id}"
                      <tspan fill={stColor} fontWeight={700}> · [{r.status}]</tspan>
                    </text>
                    {wrapped.map((line, li) => (
                      <text key={li} x={10} y={73 + li * 13} fontSize={8.8} fill="#CBD5E1">
                        {li === 0 ? 'text = "' : ''}
                        {line}
                        {li === wrapped.length - 1 ? '"' : ''}
                      </text>
                    ))}

                    {/* Footer satisfy / verify compartment */}
                    <line x1={0} y1={96} x2={REQ_W} y2={96} stroke="rgba(148,163,184,0.18)" />
                    <text x={10} y={110} fontSize={8.2} fill="#10B981">
                      «satisfy» {(satNames || '—').slice(0, 34)}
                    </text>
                    <text x={10} y={122} fontSize={8} fill="#94A3B8">
                      «verify» {r.verifiedBy.slice(0, 36)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        ) : (
          /* Interactive Traceability Matrix (req × bdd blocks) */
          <div className="flex-1 overflow-auto p-4">
            <div className="rounded-xl border border-slate-800 bg-[#0B1120]/90 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#060A12]">
                    <th className="p-3 font-mono text-[10px] uppercase text-slate-400 min-w-[210px]">
                      Exigence (`req`)
                    </th>
                    <th className="p-3 font-mono text-[10px] uppercase text-slate-400">Critère</th>
                    <th className="p-3 font-mono text-[10px] uppercase text-slate-400">Statut</th>
                    {project.bddBlocks.map((b) => (
                      <th
                        key={b.id}
                        className="p-2 font-mono text-[10px] text-center text-slate-300 border-l border-slate-800/70 min-w-[92px]"
                      >
                        <div className="text-[9px] text-[#00F5D4]/75">«{b.stereotype}»</div>
                        <div className="truncate max-w-[100px] mx-auto">{b.name}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {project.requirements.map((r) => {
                    const st = STATUS_STYLE[r.status];
                    const StIcon = st.Icon;
                    const related = isReqRelatedToSolid(r);
                    return (
                      <tr
                        key={r.id}
                        onClick={() => setSelectedReqId(r.id)}
                        className={`border-b border-slate-800/70 cursor-pointer transition-colors ${
                          selectedReq?.id === r.id ? 'bg-[#00F5D4]/8' : 'hover:bg-slate-800/40'
                        } ${related ? '' : 'opacity-35'}`}
                      >
                        <td className="p-2.5">
                          <div className="font-mono text-[11px] font-bold text-[#00F5D4]">{r.id}</div>
                          <div className="text-slate-100 font-medium">{r.title}</div>
                        </td>
                        <td className="p-2.5 font-mono text-[11px] text-slate-300">{r.criterion}</td>
                        <td className="p-2.5">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono whitespace-nowrap ${st.bg}`}>
                            <StIcon className="w-3 h-3" />
                            {r.status}
                          </span>
                        </td>
                        {project.bddBlocks.map((b) => {
                          const linked = r.satisfiedBy.includes(b.id);
                          return (
                            <td
                              key={b.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSatisfy(r.id, b.id);
                              }}
                              className="p-2 text-center border-l border-slate-800/70 hover:bg-[#00F5D4]/10"
                              title={`Cliquer pour basculer «satisfy» (${b.name} → ${r.id})`}
                            >
                              {linked ? (
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-emerald-500/20 border border-emerald-400/60 text-emerald-300 font-mono text-[10px] font-bold">
                                  ✓
                                </span>
                              ) : (
                                <span className="text-slate-700 font-mono text-xs">·</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] font-mono text-slate-500 mt-2">
              Astuce : cliquez sur n’importe quelle cellule pour activer/désactiver une relation SysML «satisfy».
            </p>
          </div>
        )}
      </div>

      {/* Right Live Requirement Editor */}
      <aside className="w-full xl:w-[340px] shrink-0 glass-panel border-y-0 border-r-0 overflow-y-auto p-4 space-y-3.5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <span className="text-[11px] font-mono uppercase tracking-widest text-[#00F5D4]">
            Éditeur d’Exigence SysML
          </span>
          {selectedReq && (
            <button
              onClick={() => deleteReq(selectedReq.id)}
              className="p-1 rounded text-slate-500 hover:text-rose-400 cursor-pointer"
              title="Supprimer cette exigence"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {selectedReq ? (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-mono text-slate-400 block mb-1">ID</label>
                <input
                  value={selectedReq.id}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    updateReq(selectedReq.id, { id: nextId });
                    setSelectedReqId(nextId);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#060A12] border border-slate-700 font-mono text-[#00F5D4] focus:border-[#00F5D4] focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-mono text-slate-400 block mb-1">Type</label>
                <select
                  value={selectedReq.type}
                  onChange={(e) => updateReq(selectedReq.id, { type: e.target.value as ReqType })}
                  className="w-full px-2 py-1.5 rounded-lg bg-[#060A12] border border-slate-700 text-slate-200 focus:border-[#00F5D4] focus:outline-none"
                >
                  {(['Fonctionnelle', 'Performance', 'Contrainte', 'Sécurité'] as ReqType[]).map(
                    (t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="text-[10px] font-mono text-slate-400 block mb-1">Titre</label>
              <input
                value={selectedReq.title}
                onChange={(e) => updateReq(selectedReq.id, { title: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#060A12] border border-slate-700 text-white focus:border-[#00F5D4] focus:outline-none"
              />
            </div>

            <div>
              <label className="text-[10px] font-mono text-slate-400 block mb-1">
                Texte normatif (« Le système doit… »)
              </label>
              <textarea
                rows={3}
                value={selectedReq.text}
                onChange={(e) => updateReq(selectedReq.id, { text: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#060A12] border border-slate-700 text-slate-200 resize-none focus:border-[#00F5D4] focus:outline-none leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-mono text-slate-400 block mb-1">Critère</label>
                <input
                  value={selectedReq.criterion}
                  onChange={(e) => updateReq(selectedReq.id, { criterion: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#060A12] border border-slate-700 font-mono text-[11px] text-slate-100 focus:border-[#00F5D4] focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-mono text-slate-400 block mb-1">Statut</label>
                <select
                  value={selectedReq.status}
                  onChange={(e) =>
                    updateReq(selectedReq.id, { status: e.target.value as ReqStatus })
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-[#060A12] border border-slate-700 text-slate-100 focus:border-[#00F5D4] focus:outline-none"
                >
                  {(['Vérifié', 'Partiel', 'À vérifier', 'Non conforme'] as ReqStatus[]).map(
                    (st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="text-[10px] font-mono text-slate-400 block mb-1">
                Dérivée de («deriveReqt»)
              </label>
              <select
                value={selectedReq.parentId || ''}
                onChange={(e) =>
                  updateReq(selectedReq.id, { parentId: e.target.value || undefined })
                }
                className="w-full px-2 py-1.5 rounded-lg bg-[#060A12] border border-slate-700 font-mono text-slate-200"
              >
                <option value="">— Racine —</option>
                {project.requirements
                  .filter((x) => x.id !== selectedReq.id)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.id} · {x.title}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-mono text-slate-400 block mb-1">
                Vérifiée par («verify»)
              </label>
              <input
                value={selectedReq.verifiedBy}
                onChange={(e) => updateReq(selectedReq.id, { verifiedBy: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#060A12] border border-slate-700 font-mono text-[11px] text-slate-200"
              />
            </div>

            <div>
              <label className="text-[10px] font-mono text-slate-400 block mb-1.5">
                Satisfaite par blocs BDD («satisfy»)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {project.bddBlocks.map((b) => {
                  const active = selectedReq.satisfiedBy.includes(b.id);
                  return (
                    <button
                      key={b.id}
                      onClick={() => toggleSatisfy(selectedReq.id, b.id)}
                      className={`px-2 py-1 rounded-md text-[10px] font-mono border transition-colors cursor-pointer ${
                        active
                          ? 'bg-emerald-500/18 border-emerald-400/60 text-emerald-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {b.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-400">Cliquez sur une exigence pour l’éditer.</div>
        )}
      </aside>
    </div>
  );
};
