import React, { useState, useRef } from 'react';
import { Play, Pause, Download, Image as ImageIcon, Zap, Droplets, Radio } from 'lucide-react';
import type {
  FlowNature,
  MechaProject,
  SysMLIbdPart,
  SysMLIbdPort,
} from '../../types/mecha';
import { exportPng4KFromSvg, exportSvgFromElement, slugify } from '../../engine/exportEngine';

interface SysMLIbdWorkshopProps {
  project: MechaProject;
  selectedSolidId: string | null;
  onSelectSolid: (id: string | null) => void;
  onUpdateProject: (updater: (p: MechaProject) => MechaProject) => void;
  onNotify: (msg: string) => void;
}

const CANVAS_W = 1080;
const CANVAS_H = 540;

const FLOW_STYLE: Record<
  FlowNature,
  { color: string; strokeW: number; dash?: string; label: string; dur: string }
> = {
  energy: {
    color: '#F97316',
    strokeW: 2.8,
    label: 'Flux d’Énergie',
    dur: '2.1s',
  },
  matter: {
    color: '#3B82F6',
    strokeW: 4.2,
    label: 'Flux de Matière',
    dur: '3.1s',
  },
  information: {
    color: '#00F5D4',
    strokeW: 1.9,
    dash: '7 5',
    label: 'Flux d’Information',
    dur: '1.7s',
  },
};

const ROLE_LABELS: Record<string, string> = {
  alimenter: 'ALIMENTER',
  distribuer: 'DISTRIBUER',
  convertir: 'CONVERTIR',
  transmettre: 'TRANSMETTRE',
  agir: 'AGIR',
  acquerir: 'ACQUÉRIR',
  traiter: 'TRAITER',
  communiquer: 'COMMUNIQUER',
};

function getPortCoords(part: SysMLIbdPart, port: SysMLIbdPort): { x: number; y: number } {
  const pct = Math.max(10, Math.min(90, port.offsetPct)) / 100;
  switch (port.side) {
    case 'left':
      return { x: part.x, y: part.y + part.height * pct };
    case 'right':
      return { x: part.x + part.width, y: part.y + part.height * pct };
    case 'top':
      return { x: part.x + part.width * pct, y: part.y };
    case 'bottom':
      return { x: part.x + part.width * pct, y: part.y + part.height };
  }
}

function buildConnectorPath(
  p1: { x: number; y: number },
  side1: SysMLIbdPort['side'],
  p2: { x: number; y: number },
  side2: SysMLIbdPort['side']
): { d: string; labelX: number; labelY: number } {
  const stub = 22;
  const o1 = {
    x: p1.x + (side1 === 'right' ? stub : side1 === 'left' ? -stub : 0),
    y: p1.y + (side1 === 'bottom' ? stub : side1 === 'top' ? -stub : 0),
  };
  const o2 = {
    x: p2.x + (side2 === 'right' ? stub : side2 === 'left' ? -stub : 0),
    y: p2.y + (side2 === 'bottom' ? stub : side2 === 'top' ? -stub : 0),
  };

  if ((side1 === 'right' && side2 === 'left') || (side1 === 'left' && side2 === 'right')) {
    const mx = (p1.x + p2.x) / 2;
    return {
      d: `M ${p1.x} ${p1.y} L ${mx} ${p1.y} L ${mx} ${p2.y} L ${p2.x} ${p2.y}`,
      labelX: mx,
      labelY: (p1.y + p2.y) / 2 - 10,
    };
  }
  if ((side1 === 'top' && side2 === 'bottom') || (side1 === 'bottom' && side2 === 'top')) {
    const my = (p1.y + p2.y) / 2;
    return {
      d: `M ${p1.x} ${p1.y} L ${p1.x} ${my} L ${p2.x} ${my} L ${p2.x} ${p2.y}`,
      labelX: (p1.x + p2.x) / 2,
      labelY: my - 9,
    };
  }
  return {
    d: `M ${p1.x} ${p1.y} L ${o1.x} ${o1.y} L ${o2.x} ${o1.y} L ${o2.x} ${o2.y} L ${p2.x} ${p2.y}`,
    labelX: (o1.x + o2.x) / 2,
    labelY: o1.y - 9,
  };
}

export const SysMLIbdWorkshop: React.FC<SysMLIbdWorkshopProps> = ({
  project,
  selectedSolidId,
  onSelectSolid,
  onUpdateProject,
  onNotify,
}) => {
  const [animateMei, setAnimateMei] = useState(true);
  const [activeFilters, setActiveFilters] = useState<Record<FlowNature, boolean>>({
    energy: true,
    matter: true,
    information: true,
  });
  const [selectedConnId, setSelectedConnId] = useState<string | null>(null);
  const [dragPartId, setDragPartId] = useState<string | null>(null);
  const dragOffset = useRef({ dx: 0, dy: 0 });
  const svgRef = useRef<SVGSVGElement>(null);

  const ibd = project.ibd;
  const partMap = new Map(ibd.parts.map((p) => [p.id, p]));

  const toSvg = (cx: number, cy: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((cx - rect.left) / rect.width) * CANVAS_W,
      y: ((cy - rect.top) / rect.height) * CANVAS_H,
    };
  };

  const selectedConn = ibd.connectors.find((c) => c.id === selectedConnId) ?? null;

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#060A12]">
      {/* Toolbar */}
      <div className="px-3.5 py-2 glass-panel border-x-0 border-t-0 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setAnimateMei((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-display font-bold transition-all cursor-pointer ${
              animateMei
                ? 'bg-[#00F5D4] text-[#070B14] glow-cyan'
                : 'bg-slate-800 border border-slate-700 text-slate-200 hover:border-[#00F5D4]'
            }`}
          >
            {animateMei ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            Animer les flux MEI
          </button>

          {/* Flow filters */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setActiveFilters((f) => ({ ...f, energy: !f.energy }))}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-mono cursor-pointer transition-all ${
                activeFilters.energy
                  ? 'bg-orange-500/15 border-orange-500/55 text-orange-300'
                  : 'bg-slate-900 border-slate-800 text-slate-500'
              }`}
            >
              <Zap className="w-3 h-3" />
              Énergie
            </button>
            <button
              onClick={() => setActiveFilters((f) => ({ ...f, matter: !f.matter }))}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-mono cursor-pointer transition-all ${
                activeFilters.matter
                  ? 'bg-blue-500/15 border-blue-500/55 text-blue-300'
                  : 'bg-slate-900 border-slate-800 text-slate-500'
              }`}
            >
              <Droplets className="w-3 h-3" />
              Matière
            </button>
            <button
              onClick={() => setActiveFilters((f) => ({ ...f, information: !f.information }))}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-mono cursor-pointer transition-all ${
                activeFilters.information
                  ? 'bg-[#00F5D4]/15 border-[#00F5D4]/55 text-[#00F5D4]'
                  : 'bg-slate-900 border-slate-800 text-slate-500'
              }`}
            >
              <Radio className="w-3 h-3" />
              Information
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              if (svgRef.current) {
                exportSvgFromElement(svgRef.current, `${slugify(project.name)}_sysml_ibd.svg`);
                onNotify('Diagramme SysML ibd (SVG) exporté.');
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
                await exportPng4KFromSvg(svgRef.current, `${slugify(project.name)}_sysml_ibd_4K.png`);
                onNotify('Diagramme SysML ibd (PNG 4K) exporté.');
              }
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[10px] font-mono text-slate-200 cursor-pointer"
          >
            <ImageIcon className="w-3 h-3 text-amber-400" />
            4K
          </button>
        </div>
      </div>

      {/* Main IBD SVG Stage */}
      <div className="relative flex-1 min-h-0 overflow-hidden hud-canvas-grid">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
          className="w-full h-full select-none"
          onPointerMove={(e) => {
            if (!dragPartId) return;
            const pt = toSvg(e.clientX, e.clientY);
            const target = partMap.get(dragPartId);
            if (!target) return;
            const nx = Math.max(46, Math.min(CANVAS_W - target.width - 46, Math.round(pt.x - dragOffset.current.dx)));
            const ny = Math.max(48, Math.min(CANVAS_H - target.height - 28, Math.round(pt.y - dragOffset.current.dy)));
            onUpdateProject((p) => ({
              ...p,
              ibd: {
                ...p.ibd,
                parts: p.ibd.parts.map((part) =>
                  part.id === dragPartId ? { ...part, x: nx, y: ny } : part
                ),
              },
            }));
          }}
          onPointerUp={() => setDragPartId(null)}
          onPointerLeave={() => setDragPartId(null)}
        >
          <defs>
            <filter id="mei-particle-glow" x="-80%" y="-80%" width="260%" height="260%">
              <feGaussianBlur stdDeviation="3.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            {(Object.keys(FLOW_STYLE) as FlowNature[]).map((nat) => (
              <marker
                key={nat}
                id={`ibd-arrow-${nat}`}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5.5"
                markerHeight="5.5"
                orient="auto"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill={FLOW_STYLE[nat].color} />
              </marker>
            ))}
          </defs>

          {/* Outer System Boundary Frame (with left/right margin for external boundary ports) */}
          <rect
            x={38}
            y={14}
            width={CANVAS_W - 76}
            height={CANVAS_H - 28}
            rx={5}
            fill="rgba(7, 11, 20, 0.45)"
            stroke="rgba(0, 245, 212, 0.35)"
            strokeWidth={1.4}
          />
          <polygon
            points="38,14 480,14 480,30 465,40 38,40"
            fill="#0B1426"
            stroke="rgba(0, 245, 212, 0.45)"
            strokeWidth={1}
          />
          <text x={50} y={31} fontSize={10} fontWeight={700} fill="#E2E8F0">
            <tspan fill="#00F5D4">ibd </tspan>
            {ibd.systemFrameName.replace(/^ibd\s*/i, '').slice(0, 56)}
          </text>

          {/* Subtle Swimlanes: Chaîne d'Information (top) vs Chaîne d'Énergie (bottom) */}
          <rect
            x={52}
            y={48}
            width={CANVAS_W - 104}
            height={144}
            rx={6}
            fill="rgba(0, 245, 212, 0.03)"
            stroke="rgba(0, 245, 212, 0.14)"
            strokeDasharray="6 4"
          />
          <text x={64} y={63} fontSize={8.5} fontWeight={700} fill="rgba(0,245,212,0.58)" letterSpacing="0.12em">
            CHAÎNE D’INFORMATION — ACQUÉRIR → TRAITER → COMMUNIQUER
          </text>

          <rect
            x={52}
            y={222}
            width={CANVAS_W - 104}
            height={280}
            rx={6}
            fill="rgba(249, 115, 22, 0.03)"
            stroke="rgba(249, 115, 22, 0.16)"
            strokeDasharray="6 4"
          />
          <text x={64} y={238} fontSize={8.5} fontWeight={700} fill="rgba(249,115,22,0.68)" letterSpacing="0.12em">
            CHAÎNE D’ÉNERGIE — ALIMENTER → DISTRIBUER → CONVERTIR → TRANSMETTRE → AGIR
          </text>

          {/* External Input Boundary Ports */}
          {ibd.externalInputs.map((ext) => {
            const st = FLOW_STYLE[ext.nature];
            if (!activeFilters[ext.nature]) return null;
            return (
              <g key={ext.id} transform={`translate(38, ${ext.y})`}>
                <rect x={-7} y={-7} width={14} height={14} fill="#070B14" stroke={st.color} strokeWidth={2} />
                <line x1={-32} y1={0} x2={-9} y2={0} stroke={st.color} strokeWidth={st.strokeW} strokeDasharray={st.dash} markerEnd={`url(#ibd-arrow-${ext.nature})`} />
                <text x={12} y={-11} fontSize={8.2} fill={st.color} fontWeight={600}>
                  ▸ {ext.label}
                </text>
              </g>
            );
          })}

          {/* External Output Boundary Ports */}
          {ibd.externalOutputs.map((ext) => {
            const st = FLOW_STYLE[ext.nature];
            if (!activeFilters[ext.nature]) return null;
            return (
              <g key={ext.id} transform={`translate(${CANVAS_W - 38}, ${ext.y})`}>
                <rect x={-7} y={-7} width={14} height={14} fill="#070B14" stroke={st.color} strokeWidth={2} />
                <line x1={9} y1={0} x2={34} y2={0} stroke={st.color} strokeWidth={st.strokeW} strokeDasharray={st.dash} markerEnd={`url(#ibd-arrow-${ext.nature})`} />
                <text x={-12} y={-11} textAnchor="end" fontSize={8.2} fill={st.color} fontWeight={600}>
                  {ext.label} ▸
                </text>
              </g>
            );
          })}

          {/* Typed MEI Connectors + Animated Glowing Particles */}
          {ibd.connectors.map((conn, cIdx) => {
            if (!activeFilters[conn.nature]) return null;
            const fp = partMap.get(conn.fromPartId);
            const tp = partMap.get(conn.toPartId);
            if (!fp || !tp) return null;
            const fPort = fp.ports.find((x) => x.id === conn.fromPortId) ?? fp.ports[0];
            const tPort = tp.ports.find((x) => x.id === conn.toPortId) ?? tp.ports[0];
            if (!fPort || !tPort) return null;

            const p1 = getPortCoords(fp, fPort);
            const p2 = getPortCoords(tp, tPort);
            const rawPath = buildConnectorPath(p1, fPort.side, p2, tPort.side);
            const d = rawPath.d;
            // Offset parallel vertical connector labels left/right to prevent collision
            const isVertical =
              (fPort.side === 'top' && tPort.side === 'bottom') ||
              (fPort.side === 'bottom' && tPort.side === 'top');
            const parallelShift =
              isVertical && fPort.offsetPct < 35
                ? -64
                : isVertical && fPort.offsetPct >= 45 && fp.ports.length > 1 && conn.id === 'PC-2'
                ? 64
                : 0;
            const labelX = rawPath.labelX + parallelShift;
            const labelY = rawPath.labelY;
            const st = FLOW_STYLE[conn.nature];
            const isSel = selectedConnId === conn.id;
            const pathId = `mei-path-${conn.id}`;

            const solidMatch =
              !selectedSolidId ||
              fp.solidIds.includes(selectedSolidId) ||
              tp.solidIds.includes(selectedSolidId);

            return (
              <g
                key={conn.id}
                opacity={solidMatch ? 1 : 0.16}
                className="cursor-pointer"
                onClick={() => setSelectedConnId(isSel ? null : conn.id)}
              >
                <path d={d} fill="none" stroke="transparent" strokeWidth={16} />
                <path
                  id={pathId}
                  d={d}
                  fill="none"
                  stroke={st.color}
                  strokeWidth={isSel ? st.strokeW + 1.4 : st.strokeW}
                  strokeDasharray={st.dash}
                  strokeOpacity={0.86}
                  markerEnd={`url(#ibd-arrow-${conn.nature})`}
                />

                {/* Animated Glowing Flow Particles along SVG path! */}
                {animateMei && (
                  <>
                    <circle
                      r={conn.nature === 'matter' ? 5 : 4}
                      fill="#FFFFFF"
                      stroke={st.color}
                      strokeWidth={2}
                      filter="url(#mei-particle-glow)"
                    >
                      <animateMotion
                        dur={st.dur}
                        repeatCount="indefinite"
                        begin={`${(cIdx * 0.28) % 1.4}s`}
                        path={d}
                      />
                    </circle>
                    <circle
                      r={conn.nature === 'matter' ? 3.5 : 2.8}
                      fill={st.color}
                      opacity={0.85}
                    >
                      <animateMotion
                        dur={st.dur}
                        repeatCount="indefinite"
                        begin={`${((cIdx * 0.28 + 1.05) % 2.1).toFixed(2)}s`}
                        path={d}
                      />
                    </circle>
                  </>
                )}

                {/* Connector mini-label */}
                <rect
                  x={labelX - 56}
                  y={labelY - 10}
                  width={112}
                  height={15}
                  rx={3}
                  fill="rgba(7,11,20,0.88)"
                  stroke={isSel ? st.color : 'rgba(148,163,184,0.18)'}
                  strokeWidth={0.8}
                />
                <text
                  x={labelX}
                  y={labelY + 1}
                  textAnchor="middle"
                  fontSize={7.8}
                  fontWeight={600}
                  fill={st.color}
                >
                  {conn.label.slice(0, 22)}
                </text>
              </g>
            );
          })}

          {/* Internal Parts & Border Ports */}
          {ibd.parts.map((part) => {
            const isInfo = part.chain === 'information';
            const borderCol = isInfo ? '#00F5D4' : '#F97316';
            const matchesSolid =
              !selectedSolidId || part.solidIds.includes(selectedSolidId);
            const isHighlighted = Boolean(
              selectedSolidId && part.solidIds.includes(selectedSolidId)
            );

            return (
              <g
                key={part.id}
                opacity={matchesSolid ? 1 : 0.22}
                className="cursor-grab active:cursor-grabbing"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const pt = toSvg(e.clientX, e.clientY);
                  dragOffset.current = { dx: pt.x - part.x, dy: pt.y - part.y };
                  setDragPartId(part.id);
                  if (part.solidIds.length === 1) {
                    onSelectSolid(
                      selectedSolidId === part.solidIds[0] ? null : part.solidIds[0]
                    );
                  }
                }}
              >
                <rect
                  x={part.x}
                  y={part.y}
                  width={part.width}
                  height={part.height}
                  rx={5}
                  fill="#0B1120"
                  stroke={isHighlighted ? '#00F5D4' : borderCol}
                  strokeWidth={isHighlighted ? 2.5 : 1.5}
                />
                {/* Role tag top */}
                <rect
                  x={part.x + 8}
                  y={part.y + 8}
                  width={Math.min(part.width - 16, 90)}
                  height={16}
                  rx={3}
                  fill={borderCol}
                  fillOpacity={0.18}
                />
                <text
                  x={part.x + 14}
                  y={part.y + 19}
                  fontSize={7.8}
                  fontWeight={700}
                  fill={borderCol}
                >
                  {ROLE_LABELS[part.chainRole] || part.chainRole.toUpperCase()}
                </text>

                {/* UML/SysML part signature: name : Type */}
                <text
                  x={part.x + part.width / 2}
                  y={part.y + part.height / 2 + 4}
                  textAnchor="middle"
                  fontSize={10.5}
                  fontWeight={700}
                  fill="#F8FAFC"
                >
                  {part.name} : {part.typeName.slice(0, 17)}
                </text>
                {part.solidIds.length > 0 && (
                  <text
                    x={part.x + part.width / 2}
                    y={part.y + part.height / 2 + 20}
                    textAnchor="middle"
                    fontSize={8.5}
                    fill="#94A3B8"
                  >
                    Classes : {part.solidIds.join(', ')}
                  </text>
                )}

                {/* Border FlowPorts / ProxyPorts */}
                {part.ports.map((port) => {
                  const pc = getPortCoords(part, port);
                  const pCol = FLOW_STYLE[port.nature].color;
                  return (
                    <g key={port.id} transform={`translate(${pc.x}, ${pc.y})`}>
                      <rect
                        x={-6}
                        y={-6}
                        width={12}
                        height={12}
                        rx={port.kind === 'ProxyPort' ? 2 : 0}
                        fill="#070B14"
                        stroke={pCol}
                        strokeWidth={1.7}
                      />
                      <circle r={2} fill={pCol} />
                      <text
                        x={port.side === 'left' ? 10 : port.side === 'right' ? -10 : 0}
                        y={port.side === 'top' ? 16 : port.side === 'bottom' ? -10 : 3}
                        textAnchor={
                          port.side === 'left'
                            ? 'start'
                            : port.side === 'right'
                            ? 'end'
                            : 'middle'
                        }
                        fontSize={7.2}
                        fill="#94A3B8"
                      >
                        {port.name}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>

        {/* Bottom Legend / Clicked Connector Detail */}
        <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto inline-flex flex-wrap items-center gap-4 px-3 py-1.5 rounded-xl bg-[#070B14]/90 border border-slate-800 text-[10.5px] font-mono">
            <span className="inline-flex items-center gap-1.5 text-orange-300">
              <span className="w-6 h-[2.5px] bg-orange-500 inline-block" />
              Énergie (trait plein)
            </span>
            <span className="inline-flex items-center gap-1.5 text-blue-300">
              <span className="w-6 h-[4px] bg-blue-500 inline-block" />
              Matière (trait épais)
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#00F5D4]">
              <span className="w-6 border-t-2 border-dashed border-[#00F5D4] inline-block" />
              Information (pointillé)
            </span>
          </div>

          {selectedConn && (
            <div className="pointer-events-auto px-3 py-1.5 rounded-xl glass-panel-cyan text-[11px] font-mono flex items-center gap-2">
              <span style={{ color: FLOW_STYLE[selectedConn.nature].color }} className="font-bold">
                {selectedConn.id} · {FLOW_STYLE[selectedConn.nature].label}
              </span>
              <span className="text-slate-200">{selectedConn.label}</span>
              <span className="text-slate-400">({selectedConn.subType})</span>
              <button
                onClick={() => setSelectedConnId(null)}
                className="text-slate-400 hover:text-white ml-1 cursor-pointer"
              >
                ×
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
