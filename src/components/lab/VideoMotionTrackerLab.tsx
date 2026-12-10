import React, { useState, useRef } from 'react';
import {
  Activity,
  Crosshair,
  Flame,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
  Ruler,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type {
  ExtractedFrame,
  MotionAnalysisSummary,
  TrackedPointSeries,
} from '../../types/mecha';
import {
  autoTrackPointAcrossFrames,
  EVENT_TAG_LABELS,
  fitTrajectoryGeometry,
  TRACKER_COLORS,
} from '../../engine/videoTracker';

interface VideoMotionTrackerLabProps {
  frames: ExtractedFrame[];
  motionSummary: MotionAnalysisSummary | null;
  trackedSeries: TrackedPointSeries[];
  scaleMmPerWidthPct?: number;
  busyLabel?: string | null;
  onChangeTrackedSeries: (next: TrackedPointSeries[]) => void;
  onChangeScale: (val: number | undefined) => void;
  onRunMotionScan: () => Promise<void>;
  hasVideoElement: boolean;
}

export const VideoMotionTrackerLab: React.FC<VideoMotionTrackerLabProps> = ({
  frames,
  motionSummary,
  trackedSeries,
  scaleMmPerWidthPct,
  busyLabel,
  onChangeTrackedSeries,
  onChangeScale,
  onRunMotionScan,
  hasVideoElement,
}) => {
  const [activeFrameIdx, setActiveFrameIdx] = useState(0);
  const [activeSeriesId, setActiveSeriesId] = useState<string | null>(
    trackedSeries[0]?.id ?? null
  );
  const [newPointLabel, setNewPointLabel] = useState('Axe maneton A');
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showHotspot, setShowHotspot] = useState(true);
  const [showFit, setShowFit] = useState(true);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [trackMethod, setTrackMethod] = useState<'ncc-patch' | 'centroid'>('ncc-patch');
  const [trackingBusy, setTrackingBusy] = useState(false);
  const [scaleWidthMmInput, setScaleWidthMmInput] = useState(
    scaleMmPerWidthPct ? String(Math.round(scaleMmPerWidthPct * 100)) : ''
  );
  const stageRef = useRef<HTMLDivElement>(null);

  const safeIdx = Math.min(Math.max(0, activeFrameIdx), Math.max(0, frames.length - 1));
  const curFrame = frames[safeIdx] ?? null;

  const currentSeries =
    trackedSeries.find((s) => s.id === activeSeriesId) ?? trackedSeries[0] ?? null;

  const recomputeSeries = (list: TrackedPointSeries[], scale?: number) =>
    list.map((s) => ({
      ...s,
      geometryHint: fitTrajectoryGeometry(s.samples, scale),
    }));

  const handleAddSeries = () => {
    const id = `trk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const color = TRACKER_COLORS[trackedSeries.length % TRACKER_COLORS.length];
    const next: TrackedPointSeries = {
      id,
      label: newPointLabel.trim() || `Point P${trackedSeries.length + 1}`,
      color,
      samples: [],
    };
    onChangeTrackedSeries([...trackedSeries, next]);
    setActiveSeriesId(id);
    setNewPointLabel(`Point P${trackedSeries.length + 2}`);
  };

  const handleDeleteSeries = (id: string) => {
    const filtered = trackedSeries.filter((s) => s.id !== id);
    onChangeTrackedSeries(filtered);
    if (activeSeriesId === id) setActiveSeriesId(filtered[0]?.id ?? null);
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!curFrame || !stageRef.current || trackingBusy) return;
    const rect = stageRef.current.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));

    let targetList = [...trackedSeries];
    let targetId = currentSeries?.id;
    if (!targetId) {
      targetId = `trk-${Date.now()}`;
      targetList.push({
        id: targetId,
        label: newPointLabel.trim() || 'Point P1',
        color: TRACKER_COLORS[0],
        samples: [],
      });
      setActiveSeriesId(targetId);
    }

    targetList = targetList.map((s) => {
      if (s.id !== targetId) return s;
      const others = s.samples.filter((pt) => pt.frameId !== curFrame.id);
      const updated = [
        ...others,
        {
          frameId: curFrame.id,
          timeSec: curFrame.timestampSec ?? safeIdx,
          xPct: Number(xPct.toFixed(2)),
          yPct: Number(yPct.toFixed(2)),
          method: 'manual' as const,
          confidence: 100,
        },
      ].sort((a, b) => a.timeSec - b.timeSec);
      return {
        ...s,
        samples: updated,
        geometryHint: fitTrajectoryGeometry(updated, scaleMmPerWidthPct),
      };
    });

    onChangeTrackedSeries(targetList);
    if (autoAdvance && safeIdx < frames.length - 1) {
      setActiveFrameIdx(safeIdx + 1);
    }
  };

  const handleAutoTrackActive = async () => {
    if (!currentSeries || frames.length < 2) return;
    const seedSample =
      currentSeries.samples.find((p) => p.frameId === curFrame?.id) ??
      currentSeries.samples[0];
    if (!seedSample) return;
    const seedIdx = frames.findIndex((f) => f.id === seedSample.frameId);
    if (seedIdx < 0) return;

    setTrackingBusy(true);
    try {
      const samples = await autoTrackPointAcrossFrames(
        frames,
        seedIdx,
        seedSample.xPct,
        seedSample.yPct,
        trackMethod
      );
      const next = trackedSeries.map((s) =>
        s.id === currentSeries.id
          ? {
              ...s,
              samples,
              geometryHint: fitTrajectoryGeometry(samples, scaleMmPerWidthPct),
            }
          : s
      );
      onChangeTrackedSeries(next);
    } finally {
      setTrackingBusy(false);
    }
  };

  const handleScaleChange = (raw: string) => {
    setScaleWidthMmInput(raw);
    const num = Number(raw);
    const scale = Number.isFinite(num) && num > 0 ? num / 100 : undefined;
    onChangeScale(scale);
    onChangeTrackedSeries(recomputeSeries(trackedSeries, scale));
  };

  const chartW = 540;
  const chartH = 74;
  const profile = motionSummary?.profile ?? [];

  return (
    <div className="space-y-3 rounded-xl bg-[#050912] border border-[#00F5D4]/25 p-3">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#00F5D4]" />
          <div>
            <div className="text-xs font-display font-bold text-white">
              Labo Vidéo — Motion Heatmap & Tracker 2D Rapide
            </div>
            <div className="text-[10px] font-mono text-slate-400">
              Frame differencing + corrélation de patch NCC + ajustement cercle/droite (Kåsa / PCA)
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {hasVideoElement && (
            <button
              onClick={onRunMotionScan}
              disabled={Boolean(busyLabel)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#00F5D4]/15 hover:bg-[#00F5D4]/25 border border-[#00F5D4]/45 text-[#00F5D4] text-[11px] font-mono font-semibold cursor-pointer disabled:opacity-50"
            >
              <Flame className="w-3.5 h-3.5" />
              Scanner Heatmap + Instants clés
            </button>
          )}
          <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[10px] font-mono text-slate-300">
            <Ruler className="w-3 h-3 text-amber-400" />
            <span>Largeur:</span>
            <input
              type="number"
              min={1}
              placeholder="mm"
              value={scaleWidthMmInput}
              onChange={(e) => handleScaleChange(e.target.value)}
              className="w-14 bg-transparent text-[#00F5D4] focus:outline-none text-right"
            />
            <span className="text-slate-500">mm</span>
          </div>
        </div>
      </div>

      {/* Motion Intensity Profile SVG Chart */}
      {profile.length >= 2 && (
        <div className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800/90">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 text-[10px] font-mono">
            <span className="text-slate-300">
              Courbe d’activité cinématique (Δ luminance inter-frames)
            </span>
            <div className="flex items-center gap-3 text-slate-400">
              <span>
                Pic : <strong className="text-rose-300">{motionSummary?.peakScore}%</strong> @{' '}
                {motionSummary?.peakTimeSec}s
              </span>
              <span>
                Inversions :{' '}
                <strong className="text-amber-300">{motionSummary?.reversalCount ?? 0}</strong>
              </span>
            </div>
          </div>
          <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-[74px] select-none">
            <defs>
              <linearGradient id="motion-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#00F5D4" stopOpacity="0.38" />
                <stop offset="100%" stopColor="#00F5D4" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {/* Area + Line */}
            {(() => {
              const pts = profile.map((p, i) => {
                const x = 14 + (i / (profile.length - 1)) * (chartW - 28);
                const y = chartH - 16 - (p.motionScore / 100) * (chartH - 28);
                return { x, y, p };
              });
              const line = pts.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
              const area = `14,${chartH - 16} ${line} ${chartW - 14},${chartH - 16}`;
              return (
                <>
                  <line x1={14} y1={chartH - 16} x2={chartW - 14} y2={chartH - 16} stroke="#1E293B" />
                  <polygon points={area} fill="url(#motion-fill)" />
                  <polyline points={line} fill="none" stroke="#00F5D4" strokeWidth={1.8} />
                  {pts.map(({ x, y, p }, idx) => {
                    if (!p.tag) return null;
                    const meta = EVENT_TAG_LABELS[p.tag];
                    const matchingFrameIdx = frames.findIndex(
                      (f) => Math.abs((f.timestampSec ?? -99) - p.timeSec) < 0.08
                    );
                    const isCur = matchingFrameIdx === safeIdx;
                    return (
                      <g
                        key={idx}
                        className="cursor-pointer"
                        onClick={() => {
                          if (matchingFrameIdx >= 0) setActiveFrameIdx(matchingFrameIdx);
                        }}
                      >
                        <line
                          x1={x}
                          y1={y}
                          x2={x}
                          y2={chartH - 16}
                          stroke={meta.color}
                          strokeWidth={isCur ? 1.8 : 1}
                          strokeDasharray="2 2"
                        />
                        <circle
                          cx={x}
                          cy={y}
                          r={isCur ? 4.8 : 3.4}
                          fill={meta.color}
                          stroke="#070B14"
                          strokeWidth={1.2}
                        />
                        <text
                          x={x}
                          y={chartH - 4}
                          textAnchor="middle"
                          fontSize={7.5}
                          fill={meta.color}
                          fontWeight={700}
                        >
                          {meta.short}
                        </text>
                      </g>
                    );
                  })}
                </>
              );
            })()}
          </svg>
        </div>
      )}

      {frames.length === 0 ? (
        <div className="p-6 rounded-xl bg-[#070B14] border border-dashed border-slate-700 text-center text-xs text-slate-400">
          Cliquez sur <strong className="text-[#00F5D4]">« Scanner Heatmap + Instants clés »</strong> ou capturez au moins 2 keyframes vidéo pour lancer le suivi optique 2D.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {/* Interactive Keyframe Canvas with Heatmap + SVG Track Overlay */}
          <div className="lg:col-span-2 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setActiveFrameIdx((i) => Math.max(0, i - 1))}
                  disabled={safeIdx === 0}
                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[#00F5D4]">
                  Frame {safeIdx + 1}/{frames.length} · {curFrame?.label}
                </span>
                <button
                  onClick={() => setActiveFrameIdx((i) => Math.min(frames.length - 1, i + 1))}
                  disabled={safeIdx >= frames.length - 1}
                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-1">
                {motionSummary?.heatmapDataUrl && (
                  <button
                    onClick={() => setShowHeatmap((v) => !v)}
                    className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer ${
                      showHeatmap
                        ? 'bg-rose-500/15 border-rose-400/50 text-rose-300'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    Heatmap
                  </button>
                )}
                {motionSummary && (
                  <button
                    onClick={() => setShowHotspot((v) => !v)}
                    className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer ${
                      showHotspot
                        ? 'bg-amber-500/15 border-amber-400/50 text-amber-300'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    Zone Δ
                  </button>
                )}
                <button
                  onClick={() => setShowFit((v) => !v)}
                  className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer ${
                    showFit
                      ? 'bg-[#00F5D4]/15 border-[#00F5D4]/50 text-[#00F5D4]'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  Fit géométrique
                </button>
              </div>
            </div>

            {curFrame && (
              <div
                ref={stageRef}
                onClick={handleStageClick}
                className="relative rounded-xl overflow-hidden border border-slate-700 bg-black cursor-crosshair select-none"
                title="Cliquez sur un point caractéristique de la pièce (axe, maneton, mors…) pour le suivre"
              >
                <img
                  src={curFrame.dataUrl}
                  alt={curFrame.label}
                  draggable={false}
                  className="w-full h-auto block max-h-[340px] object-contain mx-auto"
                />

                {/* Motion Heatmap overlay */}
                {showHeatmap && motionSummary?.heatmapDataUrl && (
                  <img
                    src={motionSummary.heatmapDataUrl}
                    alt="Motion heatmap"
                    draggable={false}
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none opacity-60 mix-blend-screen"
                  />
                )}

                {/* SVG overlay: hotspot bbox + tracked trajectories + fitted circle/line + velocity arrows */}
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                >
                  {showHotspot && motionSummary && (
                    <rect
                      x={motionSummary.hotspotPct.x}
                      y={motionSummary.hotspotPct.y}
                      width={motionSummary.hotspotPct.w}
                      height={motionSummary.hotspotPct.h}
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth={0.45}
                      strokeDasharray="1.8 1.2"
                      strokeOpacity={0.75}
                    />
                  )}

                  {trackedSeries.map((s) => {
                    const sorted = [...s.samples].sort((a, b) => a.timeSec - b.timeSec);
                    const poly = sorted.map((p) => `${p.xPct},${p.yPct}`).join(' ');
                    const curSample = sorted.find((p) => p.frameId === curFrame.id);
                    const h = s.geometryHint;
                    return (
                      <g key={s.id}>
                        {/* Fitted algebraic circle preview */}
                        {showFit && h?.kind === 'circular' && h.centerPct && h.radiusPct && (
                          <>
                            <circle
                              cx={h.centerPct.x}
                              cy={h.centerPct.y}
                              r={h.radiusPct}
                              fill="none"
                              stroke={s.color}
                              strokeOpacity={0.45}
                              strokeWidth={0.45}
                              strokeDasharray="1.5 1.2"
                            />
                            <line
                              x1={h.centerPct.x - 1.4}
                              y1={h.centerPct.y}
                              x2={h.centerPct.x + 1.4}
                              y2={h.centerPct.y}
                              stroke={s.color}
                              strokeWidth={0.45}
                            />
                            <line
                              x1={h.centerPct.x}
                              y1={h.centerPct.y - 1.4}
                              x2={h.centerPct.x}
                              y2={h.centerPct.y + 1.4}
                              stroke={s.color}
                              strokeWidth={0.45}
                            />
                          </>
                        )}
                        {/* Trajectory path */}
                        {sorted.length >= 2 && (
                          <polyline
                            points={poly}
                            fill="none"
                            stroke={s.color}
                            strokeWidth={0.65}
                            strokeOpacity={0.92}
                          />
                        )}
                        {/* Samples */}
                        {sorted.map((pt, i) => (
                          <circle
                            key={pt.frameId}
                            cx={pt.xPct}
                            cy={pt.yPct}
                            r={pt.frameId === curFrame.id ? 1.5 : 0.85}
                            fill={pt.frameId === curFrame.id ? '#FFFFFF' : s.color}
                            stroke={s.color}
                            strokeWidth={0.35}
                            opacity={i === sorted.length - 1 || pt.frameId === curFrame.id ? 1 : 0.8}
                          />
                        ))}
                        {curSample && (
                          <circle
                            cx={curSample.xPct}
                            cy={curSample.yPct}
                            r={2.8}
                            fill="none"
                            stroke={s.color}
                            strokeWidth={0.4}
                          />
                        )}
                      </g>
                    );
                  })}
                </svg>

                <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/75 border border-slate-700 text-[10px] font-mono text-slate-200 pointer-events-none flex items-center gap-1">
                  <Crosshair className="w-3 h-3 text-[#00F5D4]" />
                  Cliquer pour pointer{' '}
                  <strong style={{ color: currentSeries?.color ?? '#00F5D4' }}>
                    {currentSeries?.label ?? newPointLabel}
                  </strong>
                </div>
              </div>
            )}

            {/* Quick Frame Strip */}
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {frames.map((f, idx) => {
                const tagMeta = f.eventTag ? EVENT_TAG_LABELS[f.eventTag] : null;
                return (
                  <button
                    key={f.id}
                    onClick={() => setActiveFrameIdx(idx)}
                    className={`relative shrink-0 w-20 rounded-md overflow-hidden border transition-all cursor-pointer ${
                      idx === safeIdx
                        ? 'border-[#00F5D4] ring-1 ring-[#00F5D4]/60'
                        : 'border-slate-800 opacity-60 hover:opacity-100'
                    }`}
                  >
                    <img src={f.dataUrl} alt={f.label} className="w-full h-11 object-cover" />
                    {tagMeta && (
                      <span
                        className="absolute top-0.5 left-0.5 px-1 rounded text-[7.5px] font-mono font-bold bg-black/80"
                        style={{ color: tagMeta.color }}
                      >
                        {tagMeta.short}
                      </span>
                    )}
                    <div className="text-[8px] font-mono text-center bg-[#070B14] text-slate-300 py-0.5">
                      #{idx + 1} · {(f.timestampSec ?? idx).toFixed(1)}s
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Panel: Tracked Points + Auto-Track + Geometric Verdict */}
          <div className="space-y-2.5">
            {/* Add Series */}
            <div className="p-2.5 rounded-xl bg-[#070B14] border border-slate-800 space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                Points suivis ({trackedSeries.length})
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newPointLabel}
                  onChange={(e) => setNewPointLabel(e.target.value)}
                  placeholder="Ex: Axe piston B…"
                  className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-100 focus:border-[#00F5D4] focus:outline-none"
                />
                <button
                  onClick={handleAddSeries}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#00F5D4]/15 border border-[#00F5D4]/45 text-[#00F5D4] text-[11px] font-mono cursor-pointer shrink-0"
                  title="Créer une nouvelle trajectoire"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <label className="flex items-center gap-1.5 text-[10px] text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoAdvance}
                  onChange={(e) => setAutoAdvance(e.target.checked)}
                  className="accent-[#00F5D4]"
                />
                Passer auto à la frame suivante après clic
              </label>

              {/* Auto-tracking algorithm controls */}
              <div className="pt-2 border-t border-slate-800 space-y-1.5">
                <div className="flex items-center gap-1 text-[10px] font-mono text-slate-400">
                  <span>Suivi auto :</span>
                  <select
                    value={trackMethod}
                    onChange={(e) => setTrackMethod(e.target.value as 'ncc-patch' | 'centroid')}
                    className="flex-1 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[10px] text-slate-200"
                  >
                    <option value="ncc-patch">Patch NCC (recommandé)</option>
                    <option value="centroid">Centroïde local</option>
                  </select>
                </div>
                <button
                  onClick={handleAutoTrackActive}
                  disabled={
                    trackingBusy || !currentSeries || currentSeries.samples.length === 0 || frames.length < 2
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-40 border border-amber-400/45 text-amber-200 text-[11px] font-mono font-semibold cursor-pointer"
                >
                  {trackingBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5" />
                  )}
                  Propager le point sur {frames.length} frames
                </button>
              </div>
            </div>

            {/* Tracked Series List + Geometry Fit Cards */}
            <div className="space-y-2 max-h-[250px] overflow-y-auto pr-0.5">
              {trackedSeries.length === 0 && (
                <div className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800 text-[11px] text-slate-400 leading-relaxed">
                  Pointez un axe sur l’image <strong className="text-slate-200">t₀</strong> puis cliquez sur{' '}
                  <strong className="text-amber-200">Propager</strong> (ou pointez manuellement). Les trajectoires et vitesses seront envoyées à Gemini !
                </div>
              )}

              {trackedSeries.map((s) => {
                const isSel = currentSeries?.id === s.id;
                const h = s.geometryHint;
                const kindBadge =
                  h?.kind === 'circular'
                    ? 'CERCLE → PIVOT'
                    : h?.kind === 'linear'
                    ? 'DROITE → GLISS.'
                    : h?.kind === 'static'
                    ? 'FIXE → BÂTI S₀'
                    : h?.kind === 'curved'
                    ? 'CURVILIGNE'
                    : `${s.samples.length} pt`;
                return (
                  <div
                    key={s.id}
                    onClick={() => setActiveSeriesId(s.id)}
                    className={`p-2.5 rounded-xl border transition-all cursor-pointer ${
                      isSel
                        ? 'bg-slate-900/95 border-slate-500'
                        : 'bg-[#070B14] border-slate-800 hover:border-slate-700'
                    }`}
                    style={isSel ? { borderColor: s.color } : undefined}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: s.color }}
                        />
                        <span className="text-xs font-semibold text-white truncate">{s.label}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span
                          className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-950 border"
                          style={{ borderColor: `${s.color}55`, color: s.color }}
                        >
                          {kindBadge}
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteSeries(s.id);
                          }}
                          className="text-slate-500 hover:text-rose-400 p-0.5 cursor-pointer"
                          title="Supprimer ce suivi"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {h ? (
                      <div className="mt-1.5 space-y-1 text-[10.5px] leading-snug">
                        <div className="text-slate-200">{h.summary}</div>
                        <div className="text-[10px] font-mono text-emerald-300 flex items-start gap-1">
                          <Sparkles className="w-3 h-3 shrink-0 mt-0.5" />
                          <span>{h.jointHypothesis}</span>
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1 text-[9.5px] font-mono text-slate-400 border-t border-slate-800/80">
                          <span>
                            v_moy:{' '}
                            <strong className="text-slate-200">
                              {h.avgSpeedMmPerSec !== undefined
                                ? `${h.avgSpeedMmPerSec} mm/s`
                                : `${h.avgSpeedPctPerSec} %/s`}
                            </strong>
                          </span>
                          <span>v_max: {h.maxSpeedPctPerSec} %/s</span>
                          <span>{s.samples.length}/{frames.length} pts</span>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-1 text-[10px] font-mono text-slate-500">
                        {s.samples.length === 0
                          ? 'Cliquez sur l’image pour placer t₀.'
                          : 'Ajoutez ≥ 2 points ou lancez « Propager » pour le calcul.'}
                      </div>
                    )}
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
