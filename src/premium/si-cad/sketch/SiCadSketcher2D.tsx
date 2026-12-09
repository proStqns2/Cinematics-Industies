import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Circle,
  Hexagon,
  Minus,
  PenTool,
  RotateCw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { SketchPlane, SketchProfile2D } from '../model/siCadSchema';

type SketchTool = 'rect' | 'circle' | 'polygon' | 'slot' | 'polyline';

interface SiCadSketcher2DProps {
  targetPartName?: string | null;
  onExtrudeBoss: (profile: SketchProfile2D, depthMm: number, bevelMm: number, name: string) => void;
  onCutExtrude?: (profile: SketchProfile2D, depthMm: number) => void;
  onRevolve: (profile: SketchProfile2D, angleDeg: number, name: string) => void;
  onClose: () => void;
}

const VIEW_HALF = 110; // ±110 mm CAD sketch board

function buildPresetPoints(
  tool: Exclude<SketchTool, 'polyline'>,
  w: number,
  h: number,
  diameter: number,
  sides: number
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  if (tool === 'rect') {
    const hw = w / 2;
    const hh = h / 2;
    return [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
    ];
  }
  if (tool === 'circle') {
    const r = Math.max(2, diameter / 2);
    const segs = 36;
    for (let i = 0; i < segs; i += 1) {
      const a = (i / segs) * Math.PI * 2;
      pts.push([Number((Math.cos(a) * r).toFixed(2)), Number((Math.sin(a) * r).toFixed(2))]);
    }
    return pts;
  }
  if (tool === 'polygon') {
    const r = Math.max(2, diameter / 2);
    const n = Math.max(3, Math.min(12, Math.round(sides)));
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      pts.push([Number((Math.cos(a) * r).toFixed(2)), Number((Math.sin(a) * r).toFixed(2))]);
    }
    return pts;
  }
  // Oblong / Slot
  const r = Math.max(2, Math.min(h / 2, w / 2 - 1));
  const straightHalf = Math.max(2, w / 2 - r);
  const arcSegs = 12;
  for (let i = 0; i <= arcSegs; i += 1) {
    const a = -Math.PI / 2 + (i / arcSegs) * Math.PI;
    pts.push([
      Number((straightHalf + Math.cos(a) * r).toFixed(2)),
      Number((Math.sin(a) * r).toFixed(2)),
    ]);
  }
  for (let i = 0; i <= arcSegs; i += 1) {
    const a = Math.PI / 2 + (i / arcSegs) * Math.PI;
    pts.push([
      Number((-straightHalf + Math.cos(a) * r).toFixed(2)),
      Number((Math.sin(a) * r).toFixed(2)),
    ]);
  }
  return pts;
}

/**
 * Interactive SolidWorks / Fusion 360 parametric 2D Sketcher.
 * Generates exact closed contours on XY / XZ / YZ planes for Boss Extrude,
 * Cut-Extrude (real three-bvh-csg subtraction), or 360° Revolve.
 */
export const SiCadSketcher2D: React.FC<SiCadSketcher2DProps> = ({
  targetPartName,
  onExtrudeBoss,
  onCutExtrude,
  onRevolve,
  onClose,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [plane, setPlane] = useState<SketchPlane>('xz');
  const [tool, setTool] = useState<SketchTool>('rect');
  const [snapMm, setSnapMm] = useState<number>(5);
  const [sketchName, setSketchName] = useState('Esquisse_1');

  // Parametric sketch dimensions (mm)
  const [widthMm, setWidthMm] = useState(72);
  const [heightMm, setHeightMm] = useState(44);
  const [diameterMm, setDiameterMm] = useState(48);
  const [polySides, setPolySides] = useState(6);
  const [centerHoleDia, setCenterHoleDia] = useState(0);

  // 3D Feature conversion parameters
  const [depthMm, setDepthMm] = useState(20);
  const [bevelMm, setBevelMm] = useState(1.5);
  const [revolveDeg, setRevolveDeg] = useState(360);

  // Freehand polyline points
  const [freePts, setFreePts] = useState<Array<[number, number]>>([
    [-30, -20],
    [35, -20],
    [35, 5],
    [5, 5],
    [5, 30],
    [-30, 30],
  ]);
  const [cursorMm, setCursorMm] = useState<[number, number]>([0, 0]);

  const activePoints = useMemo<Array<[number, number]>>(() => {
    if (tool === 'polyline') return freePts;
    return buildPresetPoints(tool, widthMm, heightMm, diameterMm, polySides);
  }, [tool, freePts, widthMm, heightMm, diameterMm, polySides]);

  // Exact polygon area via shoelace formula (mm²)
  const contourAreaMm2 = useMemo(() => {
    if (activePoints.length < 3) return 0;
    let sum = 0;
    for (let i = 0; i < activePoints.length; i += 1) {
      const [x1, y1] = activePoints[i];
      const [x2, y2] = activePoints[(i + 1) % activePoints.length];
      sum += x1 * y2 - x2 * y1;
    }
    const holeArea = centerHoleDia > 0 ? Math.PI * Math.pow(centerHoleDia / 2, 2) : 0;
    return Math.max(0, Math.abs(sum) * 0.5 - holeArea);
  }, [activePoints, centerHoleDia]);

  const toSketchCoords = (e: React.MouseEvent<SVGSVGElement>): [number, number] => {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const rect = svg.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * (VIEW_HALF * 2) - VIEW_HALF;
    const ny = -(((e.clientY - rect.top) / rect.height) * (VIEW_HALF * 2) - VIEW_HALF);
    const snap = (v: number) => Math.round(v / snapMm) * snapMm;
    return [snap(nx), snap(ny)];
  };

  const buildProfile = (): SketchProfile2D => ({
    plane,
    points: activePoints,
    holeRadiusMm: centerHoleDia > 0 ? centerHoleDia / 2 : 0,
    shapeLabel: tool,
  });

  const pathD = useMemo(() => {
    if (activePoints.length === 0) return '';
    return (
      activePoints
        .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x} ${-y}`)
        .join(' ') + (activePoints.length >= 3 ? ' Z' : '')
    );
  }, [activePoints]);

  const gridLines = useMemo(() => {
    const arr: number[] = [];
    for (let v = -100; v <= 100; v += 10) arr.push(v);
    return arr;
  }, []);

  const canBuild = activePoints.length >= 3;

  return (
    <div className="flex h-[540px] flex-col overflow-hidden rounded-2xl border border-[#00F0FF]/35 bg-[#030508] xl:h-[600px]">
      {/* Sketcher Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#060a14] px-3.5 py-2 font-mono text-[10px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded border border-[#00F0FF]/45 bg-[#00F0FF]/10 px-2 py-0.5 font-bold text-[#00F0FF]">
            <PenTool className="h-3 w-3" /> ESQUISSE 2D PARAMÉTRIQUE
          </span>
          <input
            type="text"
            value={sketchName}
            onChange={(e) => setSketchName(e.target.value)}
            className="w-32 rounded border border-white/10 bg-black/50 px-2 py-0.5 text-white outline-none focus:border-[#00F0FF]"
          />
          <div className="flex items-center gap-1 rounded border border-white/10 bg-black/40 p-0.5">
            {(['xz', 'xy', 'yz'] as const).map((pl) => (
              <button
                key={pl}
                type="button"
                onClick={() => setPlane(pl)}
                className={`rounded px-2 py-0.5 uppercase transition cursor-pointer ${
                  plane === pl
                    ? 'bg-[#00F0FF]/20 font-bold text-[#00F0FF]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Plan {pl}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 text-slate-400">
            Snap:
            <select
              value={snapMm}
              onChange={(e) => setSnapMm(Number(e.target.value))}
              className="rounded border border-white/10 bg-black/60 px-1.5 py-0.5 text-white cursor-pointer"
            >
              <option value={1}>1 mm</option>
              <option value={2}>2 mm</option>
              <option value={5}>5 mm</option>
              <option value={10}>10 mm</option>
            </select>
          </label>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 p-1 text-slate-400 hover:border-white/25 hover:text-white cursor-pointer"
            title="Fermer l'esquisse"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Split: SVG Board + Dimensions/Extrude Controls */}
      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-12">
        {/* Interactive SVG Drafting Board */}
        <div className="relative flex flex-col border-b border-white/[0.08] bg-[#04070f] md:col-span-8 md:border-b-0 md:border-r">
          {/* Sketch Geometry Tools */}
          <div className="flex flex-wrap items-center gap-1 border-b border-white/[0.06] bg-black/40 px-2.5 py-1.5 font-mono text-[10px]">
            {(
              [
                ['rect', 'Rectangle', Square],
                ['circle', 'Cercle', Circle],
                ['polygon', 'Polygone', Hexagon],
                ['slot', 'Oblong', Minus],
                ['polyline', 'Contour libre', PenTool],
              ] as const
            ).map(([id, lbl, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTool(id)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 transition cursor-pointer ${
                  tool === id
                    ? 'border-[#00F0FF]/60 bg-[#00F0FF]/15 font-bold text-white'
                    : 'border-transparent text-slate-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="h-3 w-3" /> {lbl}
              </button>
            ))}
            {tool === 'polyline' && (
              <button
                type="button"
                onClick={() => setFreePts([])}
                className="ml-auto inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2 py-1 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" /> Vider
              </button>
            )}
          </div>

          <div className="relative min-h-0 flex-1">
            <svg
              ref={svgRef}
              viewBox={`${-VIEW_HALF} ${-VIEW_HALF} ${VIEW_HALF * 2} ${VIEW_HALF * 2}`}
              onMouseMove={(e) => setCursorMm(toSketchCoords(e))}
              onClick={(e) => {
                if (tool !== 'polyline') return;
                const pt = toSketchCoords(e);
                setFreePts((prev) => [...prev, pt]);
              }}
              className={`h-full w-full select-none ${
                tool === 'polyline' ? 'cursor-crosshair' : 'cursor-default'
              }`}
            >
              {/* Blueprint grid */}
              {gridLines.map((v) => (
                <React.Fragment key={v}>
                  <line
                    x1={v}
                    y1={-VIEW_HALF}
                    x2={v}
                    y2={VIEW_HALF}
                    stroke={v === 0 ? 'rgba(0,240,255,0.45)' : v % 50 === 0 ? 'rgba(255,255,255,0.11)' : 'rgba(255,255,255,0.04)'}
                    strokeWidth={v === 0 ? 0.6 : 0.35}
                  />
                  <line
                    x1={-VIEW_HALF}
                    y1={v}
                    x2={VIEW_HALF}
                    y2={v}
                    stroke={v === 0 ? 'rgba(112,0,255,0.55)' : v % 50 === 0 ? 'rgba(255,255,255,0.11)' : 'rgba(255,255,255,0.04)'}
                    strokeWidth={v === 0 ? 0.6 : 0.35}
                  />
                </React.Fragment>
              ))}

              {/* Revolve symmetry axis hint */}
              <line
                x1={0}
                y1={-VIEW_HALF}
                x2={0}
                y2={VIEW_HALF}
                stroke="#7000FF"
                strokeWidth="0.5"
                strokeDasharray="3 3"
                opacity={0.7}
              />

              {/* Closed profile fill & stroke */}
              {pathD && (
                <path
                  d={pathD}
                  fill="rgba(0, 240, 255, 0.14)"
                  stroke="#00F0FF"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
              )}

              {/* Optional concentric bore hole */}
              {centerHoleDia > 0 && (
                <circle
                  cx={0}
                  cy={0}
                  r={centerHoleDia / 2}
                  fill="#04070f"
                  stroke="#f59e0b"
                  strokeWidth="0.9"
                  strokeDasharray="2 1.5"
                />
              )}

              {/* Polyline vertices */}
              {tool === 'polyline' &&
                freePts.map(([x, y], idx) => (
                  <g key={idx}>
                    <circle cx={x} cy={-y} r={2.2} fill="#00F0FF" stroke="#030508" strokeWidth={0.6} />
                    <text
                      x={x + 3}
                      y={-y - 2}
                      fill="#94a3b8"
                      fontSize="4.2"
                      fontFamily="monospace"
                    >
                      P{idx + 1}({x},{y})
                    </text>
                  </g>
                ))}

              {/* Origin mark */}
              <circle cx={0} cy={0} r={1.8} fill="#f59e0b" />
            </svg>

            <div className="pointer-events-none absolute bottom-2 left-2.5 flex items-center gap-3 rounded-lg border border-white/10 bg-black/80 px-2.5 py-1 font-mono text-[9.5px] text-slate-300">
              <span>
                U: <strong className="text-[#00F0FF]">{cursorMm[0]} mm</strong> · V:{' '}
                <strong className="text-violet-300">{cursorMm[1]} mm</strong>
              </span>
              <span>|</span>
              <span>
                Aire: <strong className="text-white">{contourAreaMm2.toFixed(0)} mm²</strong>
              </span>
              {tool === 'polyline' && (
                <span className="text-amber-300">Clic sur grille = ajouter sommet ({freePts.length})</span>
              )}
            </div>
          </div>
        </div>

        {/* Right Parametric Constraints & 3D Feature Actions */}
        <div className="flex flex-col justify-between gap-3 overflow-y-auto bg-[#050811] p-3.5 font-mono text-[10.5px] md:col-span-4">
          <div className="space-y-3">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#00F0FF]">
              Cotes d’esquisse (mm)
            </div>

            {(tool === 'rect' || tool === 'slot') && (
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[9px] text-slate-400">Largeur (mm)</span>
                  <input
                    type="number"
                    min={4}
                    max={200}
                    value={widthMm}
                    onChange={(e) => setWidthMm(Math.max(4, Number(e.target.value) || 4))}
                    className="mt-0.5 w-full rounded-lg border border-white/12 bg-black/60 px-2 py-1 text-white outline-none focus:border-[#00F0FF]"
                  />
                </label>
                <label className="block">
                  <span className="text-[9px] text-slate-400">Hauteur (mm)</span>
                  <input
                    type="number"
                    min={4}
                    max={200}
                    value={heightMm}
                    onChange={(e) => setHeightMm(Math.max(4, Number(e.target.value) || 4))}
                    className="mt-0.5 w-full rounded-lg border border-white/12 bg-black/60 px-2 py-1 text-white outline-none focus:border-[#00F0FF]"
                  />
                </label>
              </div>
            )}

            {(tool === 'circle' || tool === 'polygon') && (
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[9px] text-slate-400">Diamètre Ø (mm)</span>
                  <input
                    type="number"
                    min={4}
                    max={200}
                    value={diameterMm}
                    onChange={(e) => setDiameterMm(Math.max(4, Number(e.target.value) || 4))}
                    className="mt-0.5 w-full rounded-lg border border-white/12 bg-black/60 px-2 py-1 text-white outline-none focus:border-[#00F0FF]"
                  />
                </label>
                {tool === 'polygon' && (
                  <label className="block">
                    <span className="text-[9px] text-slate-400">Côtés (N)</span>
                    <input
                      type="number"
                      min={3}
                      max={12}
                      value={polySides}
                      onChange={(e) =>
                        setPolySides(Math.max(3, Math.min(12, Math.round(Number(e.target.value) || 6))))
                      }
                      className="mt-0.5 w-full rounded-lg border border-white/12 bg-black/60 px-2 py-1 text-white outline-none focus:border-[#00F0FF]"
                    />
                  </label>
                )}
              </div>
            )}

            {tool === 'polyline' && (
              <div className="rounded-lg border border-white/10 bg-black/40 p-2 text-[9.5px] text-slate-400">
                {freePts.length} sommets tracés. Cliquez sur la grille pour dessiner un profil fermé (L, T, came, gousset…).
                {freePts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setFreePts((prev) => prev.slice(0, -1))}
                    className="mt-1.5 block text-amber-300 underline cursor-pointer"
                  >
                    Annuler dernier point
                  </button>
                )}
              </div>
            )}

            <label className="block">
              <span className="text-[9px] text-slate-400">Alésage central Ø (0 = plein)</span>
              <input
                type="number"
                min={0}
                max={160}
                value={centerHoleDia}
                onChange={(e) => setCenterHoleDia(Math.max(0, Number(e.target.value) || 0))}
                className="mt-0.5 w-full rounded-lg border border-white/12 bg-black/60 px-2 py-1 text-white outline-none focus:border-amber-400"
              />
            </label>

            <div className="border-t border-white/[0.08] pt-2.5 text-[9.5px] font-bold uppercase tracking-wider text-violet-300">
              Fonction 3D (SolidWorks / Fusion)
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-[9px] text-slate-400">Profondeur (mm)</span>
                <input
                  type="number"
                  min={1}
                  max={400}
                  value={depthMm}
                  onChange={(e) => setDepthMm(Math.max(1, Number(e.target.value) || 1))}
                  className="mt-0.5 w-full rounded-lg border border-white/12 bg-black/60 px-2 py-1 text-white outline-none focus:border-violet-400"
                />
              </label>
              <label className="block">
                <span className="text-[9px] text-slate-400">Chanfrein (mm)</span>
                <input
                  type="number"
                  min={0}
                  max={12}
                  step={0.5}
                  value={bevelMm}
                  onChange={(e) => setBevelMm(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-0.5 w-full rounded-lg border border-white/12 bg-black/60 px-2 py-1 text-white outline-none focus:border-violet-400"
                />
              </label>
            </div>

            <label className="block">
              <span className="text-[9px] text-slate-400">Angle révolution (°)</span>
              <input
                type="range"
                min={30}
                max={360}
                step={15}
                value={revolveDeg}
                onChange={(e) => setRevolveDeg(Number(e.target.value))}
                className="mt-1 h-1 w-full accent-[#7000FF] cursor-pointer"
              />
              <div className="text-right text-[9px] text-violet-300">{revolveDeg}°</div>
            </label>
          </div>

          <div className="space-y-1.5 border-t border-white/[0.08] pt-3">
            <button
              type="button"
              disabled={!canBuild}
              onClick={() => onExtrudeBoss(buildProfile(), depthMm, bevelMm, sketchName)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00b4d8] to-[#00F0FF] px-3 py-2 font-bold text-[#030508] transition hover:brightness-110 disabled:opacity-40 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" /> Extruder (Bossage 3D)
            </button>

            {onCutExtrude && targetPartName && (
              <button
                type="button"
                disabled={!canBuild}
                onClick={() => onCutExtrude(buildProfile(), depthMm)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-400/55 bg-rose-500/15 px-3 py-2 font-bold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-40 cursor-pointer"
                title={`Soustraire cette esquisse de « ${targetPartName} » par booléen CSG réel`}
              >
                <Minus className="h-3.5 w-3.5" /> Couper CSG ({targetPartName.slice(0, 14)})
              </button>
            )}

            <button
              type="button"
              disabled={!canBuild}
              onClick={() => onRevolve(buildProfile(), revolveDeg, `${sketchName}_Rev`)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-violet-400/55 bg-violet-500/15 px-3 py-2 font-bold text-violet-200 transition hover:bg-violet-500/25 disabled:opacity-40 cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" /> Révolution {revolveDeg}°
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
