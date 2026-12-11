import React, { useState, useRef, useMemo } from 'react';
import {
  Download,
  Image as ImageIcon,
  AlertTriangle,
  CheckCircle2,
  OctagonAlert,
  Minus,
  Plus,
  Sparkles,
  RotateCcw,
  Sigma,
  GitBranch,
  Compass,
  Copy,
  ExternalLink,
} from 'lucide-react';
import { TopologyLabPanel } from '../lab/TopologyLabPanel';
import { AdvancedLiaisonsPanel } from '../../liaisons/AdvancedLiaisonsPanel';
import { JointCatalogAndApiPanel } from '../../liaisons/JointCatalogAndApiPanel';
import { computeComputationalMechanics } from '../../engine/computationalMechanics';
import type {
  AxisName,
  JointType,
  MechanicalAnalysis,
  MechaProject,
} from '../../types/mecha';
import {
  axisToUnicode,
  buildJointWithType,
  buildKinematicTorsorLatex,
  buildStaticTorsorLatex,
  JOINT_CATALOG,
  JOINT_TYPE_LIST,
} from '../../utils/mechanicalCalc';
import { IsoSymbolBadge } from '../../engine/iso3952Symbols';
import { MathFormula } from '../../utils/mathLatex';
import { exportPng4KFromSvg, exportSvgFromElement, slugify } from '../../engine/exportEngine';

interface JointGraphWorkshopProps {
  project: MechaProject;
  analysis: MechanicalAnalysis;
  selectedSolidId: string | null;
  selectedJointId: string | null;
  onSelectSolid: (id: string | null) => void;
  onSelectJoint: (id: string | null) => void;
  onUpdateProject: (updater: (p: MechaProject) => MechaProject) => void;
  onNotify: (msg: string) => void;
}

const GW = 920;
const GH = 520;

export const JointGraphWorkshop: React.FC<JointGraphWorkshopProps> = ({
  project,
  analysis,
  selectedSolidId,
  selectedJointId,
  onSelectSolid,
  onSelectJoint,
  onUpdateProject,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'graph' | 'lab' | 'engine' | 'catalog'>('graph');
  const [torsorTab, setTorsorTab] = useState<'cinematique' | 'statique'>('cinematique');
  const [draggingSolidId, setDraggingSolidId] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const compMech = useMemo(
    () => (viewMode === 'lab' ? computeComputationalMechanics(project) : null),
    [viewMode, project]
  );

  // Selected joint defaults to first joint so technical sheet is rich immediately
  const activeJoint =
    project.joints.find((j) => j.id === selectedJointId) ?? project.joints[0] ?? null;

  const nodePositions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const count = Math.max(1, project.solids.length);
    project.solids.forEach((s, i) => {
      if (s.graphPos) {
        map.set(s.id, s.graphPos);
      } else {
        const a = (i / count) * 2 * Math.PI - Math.PI;
        map.set(s.id, {
          x: Math.round(GW / 2 + Math.cos(a) * 280),
          y: Math.round(GH / 2 + Math.sin(a) * 165),
        });
      }
    });
    return map;
  }, [project.solids]);

  // Compute parallel edge curvature offsets so multiple joints between the same pair never overlap
  const edgeCurvature = useMemo(() => {
    const groups = new Map<string, string[]>();
    project.joints.forEach((j) => {
      const key = [j.solid1, j.solid2].sort().join('::');
      const arr = groups.get(key) || [];
      arr.push(j.id);
      groups.set(key, arr);
    });
    const out = new Map<string, number>();
    groups.forEach((ids) => {
      ids.forEach((id, idx) => {
        if (ids.length === 1) {
          out.set(id, 0);
        } else {
          const offset = (idx - (ids.length - 1) / 2) * 58;
          out.set(id, offset);
        }
      });
    });
    return out;
  }, [project.joints]);

  const toSvgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * GW,
      y: ((clientY - rect.top) / rect.height) * GH,
    };
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingSolidId) return;
    const pt = toSvgCoords(e.clientX, e.clientY);
    const clampedX = Math.max(70, Math.min(GW - 70, Math.round(pt.x)));
    const clampedY = Math.max(58, Math.min(GH - 58, Math.round(pt.y)));
    onUpdateProject((p) => ({
      ...p,
      solids: p.solids.map((s) =>
        s.id === draggingSolidId ? { ...s, graphPos: { x: clampedX, y: clampedY } } : s
      ),
    }));
  };

  const resetLayout = () => {
    const count = Math.max(1, project.solids.length);
    onUpdateProject((p) => ({
      ...p,
      solids: p.solids.map((s, i) => {
        const a = (i / count) * 2 * Math.PI - Math.PI;
        return {
          ...s,
          graphPos: {
            x: Math.round(GW / 2 + Math.cos(a) * 290),
            y: Math.round(GH / 2 + Math.sin(a) * 165),
          },
        };
      }),
    }));
  };

  const copyGraphPfnClone = async () => {
    try {
      await navigator.clipboard.writeText('git@github.com:yandex-research/graphpfn.git');
      onNotify('Commande GraphPFN copiée. Le moteur nécessite un worker GPU et des nœuds étiquetés pour l’inférence supervisée.');
    } catch {
      onNotify('Copie bloquée par le navigateur. Référence : git@github.com:yandex-research/graphpfn.git');
    }
  };

  const handleChangeJointType = (jointId: string, newType: JointType) => {
    onUpdateProject((p) => ({
      ...p,
      updatedAt: new Date().toISOString(),
      joints: p.joints.map((j) =>
        j.id === jointId ? { ...buildJointWithType(j, newType), isAssumed: false, confidence: 99 } : j
      ),
    }));
    onNotify(`Liaison ${jointId} modifiée → ${JOINT_CATALOG[newType].label} (bilan h recalculé).`);
  };

  const handleChangeJointAxis = (jointId: string, newAxis: AxisName) => {
    onUpdateProject((p) => ({
      ...p,
      updatedAt: new Date().toISOString(),
      joints: p.joints.map((j) =>
        j.id === jointId ? buildJointWithType(j, j.type, newAxis) : j
      ),
    }));
  };

  const statusMeta =
    analysis.status === 'isostatique'
      ? { label: 'ISOSTATIQUE', cls: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10', Icon: CheckCircle2 }
      : analysis.status === 'hyperstatique_critique' || analysis.status === 'bloque'
      ? {
          label: analysis.status === 'bloque' ? 'BLOQUÉ' : 'HYPERSTATIQUE CRITIQUE',
          cls: 'text-rose-300 border-rose-500/40 bg-rose-500/10',
          Icon: OctagonAlert,
        }
      : {
          label: analysis.status === 'hypostatique' ? 'HYPOSTATIQUE (m sous-estimé)' : 'HYPERSTATIQUE MODÉRÉ',
          cls: 'text-amber-300 border-amber-500/40 bg-amber-500/10',
          Icon: AlertTriangle,
        };
  const StatusIcon = statusMeta.Icon;

  const solid1Obj = activeJoint ? project.solids.find((s) => s.id === activeJoint.solid1) : null;
  const solid2Obj = activeJoint ? project.solids.find((s) => s.id === activeJoint.solid2) : null;

  return (
    <div className="h-full flex flex-col xl:flex-row overflow-hidden bg-[#060A12]">
      {/* Left/Center: Interactive Draggable Nodal Graph + CPGE Calculation Deck */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Toolbar */}
        <div className="px-3.5 py-2 glass-panel border-x-0 border-t-0 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            {/* Segmented Mode Switcher: Standard Nodal Graph vs Avancé / Labo */}
            <div className="inline-flex rounded-lg bg-[#050810] border border-slate-800 p-0.5">
              <button
                onClick={() => setViewMode('graph')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10.5px] font-mono font-semibold cursor-pointer transition-colors ${
                  viewMode === 'graph'
                    ? 'bg-[#00F5D4]/18 text-[#00F5D4]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <GitBranch className="w-3 h-3" />
                Graphe Nodal
              </button>
              <button
                onClick={() => setViewMode('lab')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10.5px] font-mono font-semibold cursor-pointer transition-colors ${
                  viewMode === 'lab'
                    ? 'bg-violet-500/20 text-violet-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sigma className="w-3 h-3" />
                Avancé / Labo (DDL & Rang)
              </button>
              <button
                onClick={() => setViewMode('engine')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10.5px] font-mono font-semibold cursor-pointer transition-colors ${
                  viewMode === 'engine'
                    ? 'bg-emerald-500/20 text-emerald-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Compass className="w-3 h-3" />
                Torseurs P &amp; Newton
              </button>
              <button
                onClick={() => setViewMode('catalog')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10.5px] font-mono font-semibold cursor-pointer transition-colors ${
                  viewMode === 'catalog'
                    ? 'bg-amber-500/20 text-amber-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                Catalogue 20 ISO &amp; API
              </button>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
              {analysis.chainType === 'chaine_ouverte'
                ? 'Chaîne ouverte'
                : analysis.chainType === 'chaine_fermee_simple'
                ? 'Chaîne fermée simple'
                : `Chaîne complexe (${analysis.gamma} boucles)`}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <a
              href="https://github.com/yandex-research/graphpfn"
              target="_blank"
              rel="noreferrer"
              title="GraphPFN est un modèle supervisé de nœuds; l’analyse exige des exemples étiquetés et un worker GPU actif."
              className="inline-flex items-center gap-1 rounded-lg border border-violet-500/35 bg-violet-950/25 px-2 py-1 text-[10px] font-mono text-violet-200 hover:border-violet-300/70 cursor-pointer"
            >
              GraphPFN <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              onClick={() => void copyGraphPfnClone()}
              title="Copier git@github.com:yandex-research/graphpfn.git"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-mono text-slate-300 hover:text-white cursor-pointer"
            >
              <Copy className="w-3 h-3" /> Clone
            </button>
            <button
              onClick={resetLayout}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-300 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Auto-layout
            </button>
            <button
              onClick={() => {
                if (svgRef.current) {
                  exportSvgFromElement(svgRef.current, `${slugify(project.name)}_graphe_liaisons.svg`);
                  onNotify('Graphe des liaisons SVG exporté.');
                }
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-200 cursor-pointer"
            >
              <Download className="w-3 h-3 text-[#00F5D4]" />
              SVG
            </button>
            <button
              onClick={async () => {
                if (svgRef.current) {
                  await exportPng4KFromSvg(svgRef.current, `${slugify(project.name)}_graphe_liaisons_4K.png`);
                  onNotify('Graphe des liaisons PNG 4K exporté.');
                }
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-200 cursor-pointer"
            >
              <ImageIcon className="w-3 h-3 text-amber-400" />
              4K
            </button>
          </div>
        </div>

        {/* Main Canvas: Nodal Graph OR Topology Lab OR Advanced ISO 3952 Torsors & Newton Solver */}
        {viewMode === 'catalog' ? (
          <JointCatalogAndApiPanel
            project={project}
            analysis={analysis}
            onUpdateProject={onUpdateProject}
            onSelectJoint={(jid) => onSelectJoint(jid)}
            onNotify={onNotify}
          />
        ) : viewMode === 'engine' ? (
          <div className="flex-1 overflow-y-auto p-4">
            <AdvancedLiaisonsPanel
              project={project}
              selectedJointId={selectedJointId}
              onSelectJoint={(jid) => onSelectJoint(jid)}
              onNotify={onNotify}
            />
          </div>
        ) : viewMode === 'lab' && compMech ? (
          <TopologyLabPanel
            report={compMech}
            analysis={analysis}
            selectedJointId={activeJoint?.id ?? null}
            onSelectJoint={(jid) => onSelectJoint(jid)}
          />
        ) : (
        <div className="flex-1 min-h-[260px] overflow-hidden hud-canvas-grid">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${GW} ${GH}`}
            className="w-full h-full select-none"
            onPointerMove={handleSvgPointerMove}
            onPointerUp={() => setDraggingSolidId(null)}
            onPointerLeave={() => setDraggingSolidId(null)}
          >
            <defs>
              <filter id="graph-glow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="4" result="b" />
                <feMerge>
                  <feMergeNode in="b" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Joint Edges */}
            {project.joints.map((j) => {
              const p1 = nodePositions.get(j.solid1);
              const p2 = nodePositions.get(j.solid2);
              if (!p1 || !p2) return null;
              const curve = edgeCurvature.get(j.id) ?? 0;
              const mx = (p1.x + p2.x) / 2;
              const my = (p1.y + p2.y) / 2;
              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              const len = Math.max(1, Math.hypot(dx, dy));
              const nx = -dy / len;
              const ny = dx / len;
              const cx = mx + nx * curve;
              const cy = my + ny * curve;
              // Midpoint of quadratic bezier at t=0.5
              const lx = 0.25 * p1.x + 0.5 * cx + 0.25 * p2.x;
              const ly = 0.25 * p1.y + 0.5 * cy + 0.25 * p2.y;

              const isSel = activeJoint?.id === j.id;
              const related =
                !selectedSolidId || j.solid1 === selectedSolidId || j.solid2 === selectedSolidId;
              const strokeCol = isSel
                ? '#00F5D4'
                : j.isAssumed
                ? '#F59E0B'
                : 'rgba(148, 163, 184, 0.58)';

              return (
                <g
                  key={j.id}
                  opacity={related ? 1 : 0.2}
                  className="cursor-pointer"
                  onClick={() => onSelectJoint(j.id)}
                >
                  {/* Wide hit target */}
                  <path
                    d={`M ${p1.x} ${p1.y} Q ${cx} ${cy} ${p2.x} ${p2.y}`}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={18}
                  />
                  <path
                    d={`M ${p1.x} ${p1.y} Q ${cx} ${cy} ${p2.x} ${p2.y}`}
                    fill="none"
                    stroke={strokeCol}
                    strokeWidth={isSel ? 3 : 2}
                    strokeDasharray={j.isAssumed ? '6 4' : undefined}
                    filter={isSel ? 'url(#graph-glow)' : undefined}
                  />
                  {/* Label Pill */}
                  <g transform={`translate(${lx}, ${ly})`}>
                    <rect
                      x={-68}
                      y={-18}
                      width={136}
                      height={36}
                      rx={8}
                      fill={isSel ? '#082026' : '#0B1120'}
                      stroke={isSel ? '#00F5D4' : j.isAssumed ? '#F59E0B' : 'rgba(148,163,184,0.35)'}
                      strokeWidth={isSel ? 1.8 : 1}
                    />
                    <text
                      x={0}
                      y={-3}
                      textAnchor="middle"
                      fontSize={10}
                      fontWeight={700}
                      fill={isSel ? '#00F5D4' : '#F8FAFC'}
                    >
                      {j.id} · {JOINT_CATALOG[j.type].shortLabel}
                    </text>
                    <text
                      x={0}
                      y={11}
                      textAnchor="middle"
                      fontSize={9}
                      fill={j.isAssumed ? '#FBBF24' : '#94A3B8'}
                    >
                      ({j.centerLabel}, {axisToUnicode(j.axis)}) · {j.ddl} DDL
                    </text>
                  </g>
                </g>
              );
            })}

            {/* Solid Class Nodes */}
            {project.solids.map((s) => {
              const pos = nodePositions.get(s.id);
              if (!pos) return null;
              const isSel = selectedSolidId === s.id;
              const dimmed = Boolean(selectedSolidId && !isSel);
              return (
                <g
                  key={s.id}
                  transform={`translate(${pos.x}, ${pos.y})`}
                  opacity={dimmed ? 0.32 : 1}
                  className="cursor-grab active:cursor-grabbing"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDraggingSolidId(s.id);
                    onSelectSolid(isSel ? null : s.id);
                  }}
                >
                  {s.isGround && (
                    <circle
                      r={48}
                      fill="none"
                      stroke={s.color}
                      strokeWidth={1.6}
                      strokeDasharray="5 3"
                      strokeOpacity={0.7}
                    />
                  )}
                  <circle
                    r={41}
                    fill="#070B14"
                    stroke={s.color}
                    strokeWidth={isSel ? 3.5 : 2.3}
                    filter={isSel ? 'url(#graph-glow)' : undefined}
                  />
                  <circle r={36} fill={s.color} fillOpacity={0.12} />
                  <text
                    x={0}
                    y={-5}
                    textAnchor="middle"
                    fontSize={15}
                    fontWeight={700}
                    fill={s.color}
                  >
                    {s.id}
                  </text>
                  <text
                    x={0}
                    y={11}
                    textAnchor="middle"
                    fontSize={9.5}
                    fontWeight={600}
                    fill="#E2E8F0"
                  >
                    {s.shortName.slice(0, 11)}
                  </text>
                  {s.isGround && (
                    <text x={0} y={24} textAnchor="middle" fontSize={8} fill="#94A3B8">
                      BÂTI
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
        )}

        {/* Bottom CPGE Hyperstatism Calculation Panel */}
        <div className="p-3.5 glass-panel border-x-0 border-b-0 shrink-0 overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#00F5D4]" />
              <span className="text-xs font-display font-bold uppercase tracking-wider text-white">
                Bilan Mécanique & Hyperstatisme
              </span>
              <span className="hidden sm:inline text-xs">
                <MathFormula
                  latex={`h = m - I_c + 6\\gamma = ${analysis.m} - ${analysis.Ic} + 6\\times ${analysis.gamma} = ${analysis.h}`}
                />
              </span>
            </div>
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-mono font-bold ${statusMeta.cls}`}>
              <StatusIcon className="w-3.5 h-3.5" />
              {statusMeta.label}
            </span>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-7 gap-2">
            {[
              { sym: 'N', label: 'Solides', val: analysis.N, col: 'text-white' },
              { sym: 'L', label: 'Liaisons', val: analysis.L, col: 'text-white' },
              { sym: 'γ', label: 'L − N + 1', val: analysis.gamma, col: 'text-sky-300' },
              { sym: 'Ic', label: 'Σ ddl', val: analysis.Ic, col: 'text-[#00F5D4]' },
            ].map((k) => (
              <div
                key={k.sym}
                className="p-2 rounded-xl bg-[#060A12] border border-slate-800 text-center"
              >
                <div className="text-[10px] font-mono text-slate-400">
                  {k.sym} · {k.label}
                </div>
                <div className={`text-lg font-mono font-bold ${k.col}`}>{k.val}</div>
              </div>
            ))}

            {/* Editable m_u */}
            <div className="p-2 rounded-xl bg-[#060A12] border border-slate-800 text-center">
              <div className="text-[10px] font-mono text-slate-400">mᵤ · Utile</div>
              <div className="flex items-center justify-center gap-1.5 mt-0.5">
                <button
                  onClick={() =>
                    onUpdateProject((p) => ({ ...p, mu: Math.max(0, p.mu - 1) }))
                  }
                  className="p-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="text-base font-mono font-bold text-emerald-300 w-4">
                  {analysis.mu}
                </span>
                <button
                  onClick={() => onUpdateProject((p) => ({ ...p, mu: p.mu + 1 }))}
                  className="p-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Editable m_i */}
            <div className="p-2 rounded-xl bg-[#060A12] border border-slate-800 text-center">
              <div className="text-[10px] font-mono text-slate-400">mᵢ · Interne</div>
              <div className="flex items-center justify-center gap-1.5 mt-0.5">
                <button
                  onClick={() =>
                    onUpdateProject((p) => ({ ...p, mi: Math.max(0, p.mi - 1) }))
                  }
                  className="p-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="text-base font-mono font-bold text-violet-300 w-4">
                  {analysis.mi}
                </span>
                <button
                  onClick={() => onUpdateProject((p) => ({ ...p, mi: p.mi + 1 }))}
                  className="p-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Final h */}
            <div
              className={`p-2 rounded-xl border text-center ${
                analysis.h === 0
                  ? 'bg-emerald-500/12 border-emerald-500/45'
                  : analysis.h > 2 || analysis.h < 0
                  ? 'bg-rose-500/12 border-rose-500/45'
                  : 'bg-amber-500/12 border-amber-500/45'
              }`}
            >
              <div className="text-[10px] font-mono text-slate-300">
                h (plan: {analysis.hPlanar})
              </div>
              <div className="text-lg font-mono font-bold text-white">{analysis.h}</div>
            </div>
          </div>

          <p className="mt-2 text-[11px] text-slate-300 leading-relaxed">
            {analysis.pedagogicalSummary}
          </p>
        </div>
      </div>

      {/* Right Technical Sheet Inspector for Clicked Joint */}
      <aside className="w-full xl:w-[375px] shrink-0 glass-panel border-y-0 border-r-0 overflow-y-auto p-4 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <span className="text-[11px] font-mono uppercase tracking-widest text-[#00F5D4]">
            Fiche Technique Liaison ISO
          </span>
          <span className="text-[10px] font-mono text-slate-400">
            {project.joints.length} liaisons
          </span>
        </div>

        {/* Quick joint selector pills */}
        <div className="flex flex-wrap gap-1">
          {project.joints.map((j) => (
            <button
              key={j.id}
              onClick={() => onSelectJoint(j.id)}
              className={`px-2 py-0.5 rounded-md text-[10px] font-mono border cursor-pointer transition-colors ${
                activeJoint?.id === j.id
                  ? 'bg-[#00F5D4] text-[#070B14] border-[#00F5D4] font-bold'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
              }`}
            >
              {j.id}
            </button>
          ))}
        </div>

        {activeJoint && (
          <>
            {/* Symbol Preview Card */}
            <div className="p-3 rounded-xl bg-[#060A12] border border-slate-800 flex items-center gap-3">
              <div className="flex flex-col items-center gap-1 bg-slate-900/90 border border-slate-800 rounded-lg p-1.5">
                <IsoSymbolBadge
                  type={activeJoint.type}
                  color1={solid1Obj?.color}
                  color2={solid2Obj?.color}
                  size={54}
                  orientation="axial"
                />
                <span className="text-[8px] font-mono text-slate-500">
                  {JOINT_CATALOG[activeJoint.type].isoCode}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-xs font-bold text-[#00F5D4]">
                    {activeJoint.id}
                  </span>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                      activeJoint.isAssumed
                        ? 'bg-amber-500/15 text-amber-300 border border-amber-500/35'
                        : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                    }`}
                  >
                    {activeJoint.isAssumed ? 'Hypothèse IA' : 'Validée'} · {activeJoint.confidence}%
                  </span>
                </div>
                <h3 className="font-display font-bold text-sm text-white mt-0.5">
                  {JOINT_CATALOG[activeJoint.type].label}
                </h3>
                <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                  <span style={{ color: solid1Obj?.color }}>{activeJoint.solid1}</span> /{' '}
                  <span style={{ color: solid2Obj?.color }}>{activeJoint.solid2}</span> · Centre{' '}
                  <strong className="text-slate-200">{activeJoint.centerLabel}</strong> · Axe{' '}
                  <strong className="text-slate-200">{axisToUnicode(activeJoint.axis)}</strong>
                </div>
              </div>
            </div>

            {/* Torsors (KaTeX) */}
            <div className="rounded-xl bg-[#060A12] border border-slate-800 overflow-hidden">
              <div className="flex border-b border-slate-800 text-[10px] font-mono">
                <button
                  onClick={() => setTorsorTab('cinematique')}
                  className={`flex-1 py-1.5 font-semibold cursor-pointer ${
                    torsorTab === 'cinematique'
                      ? 'bg-[#00F5D4]/15 text-[#00F5D4]'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Torseur Cinématique
                </button>
                <button
                  onClick={() => setTorsorTab('statique')}
                  className={`flex-1 py-1.5 font-semibold cursor-pointer ${
                    torsorTab === 'statique'
                      ? 'bg-rose-500/15 text-rose-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Torseur Statique (idéal)
                </button>
              </div>
              <div className="p-3 overflow-x-auto flex items-center justify-center min-h-[96px]">
                <MathFormula
                  displayMode
                  latex={
                    torsorTab === 'cinematique'
                      ? buildKinematicTorsorLatex(activeJoint)
                      : buildStaticTorsorLatex(activeJoint)
                  }
                />
              </div>
              {JOINT_CATALOG[activeJoint.type].coupledNote && (
                <div className="px-3 py-1.5 bg-amber-500/10 border-t border-amber-500/25 text-[10px] font-mono text-amber-200">
                  {JOINT_CATALOG[activeJoint.type].coupledNote}
                </div>
              )}
            </div>

            {/* 6-DOF Table */}
            <div>
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 uppercase mb-1.5">
                <span>Tableau des 6 Degrés de Liberté</span>
                <span className="text-emerald-300 font-bold">
                  {activeJoint.ddl} DDL · {6 - activeJoint.ddl} inc. stat.
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {(
                  [
                    ['Tx', activeJoint.dof.tx],
                    ['Ty', activeJoint.dof.ty],
                    ['Tz', activeJoint.dof.tz],
                    ['Rx', activeJoint.dof.rx],
                    ['Ry', activeJoint.dof.ry],
                    ['Rz', activeJoint.dof.rz],
                  ] as const
                ).map(([lbl, val]) => (
                  <div
                    key={lbl}
                    className={`py-2 rounded-lg border text-center font-mono ${
                      val === 1
                        ? 'bg-[#00F5D4]/15 border-[#00F5D4]/55 text-[#00F5D4]'
                        : 'bg-slate-900/70 border-slate-800 text-slate-600'
                    }`}
                  >
                    <div className="text-[10px]">{lbl}</div>
                    <div className="text-xs font-bold mt-0.5">{val}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Inline Editor (Recalculates h instantly!) */}
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                Modifier la liaison (recalcul direct de h)
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="text-[10px] text-slate-400 block mb-1">Type ISO 3952</label>
                  <select
                    value={activeJoint.type}
                    onChange={(e) =>
                      handleChangeJointType(activeJoint.id, e.target.value as JointType)
                    }
                    className="w-full px-2 py-1.5 rounded-lg bg-[#060A12] border border-slate-700 text-xs text-slate-100 focus:border-[#00F5D4] focus:outline-none"
                  >
                    {JOINT_TYPE_LIST.map((jt) => (
                      <option key={jt.type} value={jt.type}>
                        {jt.label} ({jt.ddl} DDL)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 block mb-1">Axe / Norm.</label>
                  <select
                    value={activeJoint.axis}
                    onChange={(e) =>
                      handleChangeJointAxis(activeJoint.id, e.target.value as AxisName)
                    }
                    className="w-full px-2 py-1.5 rounded-lg bg-[#060A12] border border-slate-700 text-xs font-mono text-[#00F5D4] focus:border-[#00F5D4] focus:outline-none"
                  >
                    {(['x', 'y', 'z', '-x', '-y', '-z'] as AxisName[]).map((a) => (
                      <option key={a} value={a}>
                        {axisToUnicode(a)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Geometric conditions & loop notes */}
            <div className="space-y-2 text-xs">
              <div className="p-2.5 rounded-lg bg-[#060A12] border border-slate-800">
                <div className="text-[10px] font-mono uppercase text-slate-400 mb-0.5">
                  Condition géométrique
                </div>
                <p className="text-slate-200 leading-relaxed text-[11px]">
                  {activeJoint.geometricCondition}
                </p>
                {activeJoint.notes && (
                  <p className="text-slate-400 text-[11px] mt-1.5 italic">{activeJoint.notes}</p>
                )}
              </div>

              {analysis.loopExplanations.length > 0 && (
                <div className="p-2.5 rounded-lg bg-[#060A12] border border-slate-800">
                  <div className="text-[10px] font-mono uppercase text-slate-400 mb-1">
                    Équations & Boucles ({analysis.gamma})
                  </div>
                  <ul className="space-y-1 text-[10.5px] font-mono text-slate-300 leading-relaxed">
                    {analysis.loopExplanations.map((line, idx) => (
                      <li key={idx}>• {line}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </>
        )}
      </aside>
    </div>
  );
};
