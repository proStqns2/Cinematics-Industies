import type {
  ExtractedFrame,
  MotionAnalysisSummary,
  MotionEventKind,
  MotionProfilePoint,
  TrackedPointSeries,
  TrackedSample,
  TrajectoryGeometryHint,
} from '../types/mecha';
import { captureVideoFrame, formatTime } from './mediaPipeline';

const HEAT_W = 128;
const HEAT_H = 72;

export const EVENT_TAG_LABELS: Record<
  MotionEventKind,
  { short: string; label: string; color: string }
> = {
  start: { short: 'DÉBUT', label: 'Début de course', color: '#38BDF8' },
  peak_velocity: { short: 'PIC V', label: 'Pic de vitesse', color: '#F43F5E' },
  reversal: { short: 'INVERSION', label: 'Changement de sens', color: '#F59E0B' },
  stop_limit: { short: 'BUTÉE', label: 'Fin de course / butée', color: '#10B981' },
  sample: { short: 'CLÉ', label: 'Instant intermédiaire', color: '#00F5D4' },
};

export const TRACKER_COLORS = ['#00F5D4', '#F59E0B', '#F43F5E', '#A78BFA', '#10B981', '#38BDF8'];

function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve) => {
    const onSeeked = () => {
      video.removeEventListener('seeked', onSeeked);
      clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(() => {
      video.removeEventListener('seeked', onSeeked);
      resolve();
    }, 1500);
    video.addEventListener('seeked', onSeeked, { once: true });
    video.currentTime = timeSec;
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Impossible de charger la frame image.'));
    img.src = src;
  });
}

/** Cyber-engineering thermal colormap: 0 -> transparent, 0.25 -> cyan, 0.55 -> emerald/amber, 1 -> magenta */
function heatColorRGBA(norm: number): [number, number, number, number] {
  if (norm < 0.08) return [0, 0, 0, 0];
  const t = Math.min(1, Math.max(0, (norm - 0.08) / 0.92));
  const alpha = Math.round(Math.min(220, 45 + t * 185));
  if (t < 0.35) {
    const k = t / 0.35;
    return [0, Math.round(180 + k * 65), Math.round(220 - k * 8), alpha]; // cyan
  }
  if (t < 0.7) {
    const k = (t - 0.35) / 0.35;
    return [Math.round(k * 245), Math.round(245 - k * 87), Math.round(212 - k * 201), alpha]; // cyan -> amber
  }
  const k = (t - 0.7) / 0.3;
  return [244, Math.round(158 - k * 95), Math.round(11 + k * 83), alpha]; // amber -> magenta
}

/** Render normalized Float32Array heatmap into a smooth semi-transparent PNG DataURL */
function renderHeatmapDataUrl(acc: Float32Array, w: number, h: number): {
  dataUrl: string;
  hotspotPct: { x: number; y: number; w: number; h: number };
} {
  let maxVal = 0;
  for (let i = 0; i < acc.length; i++) {
    if (acc[i] > maxVal) maxVal = acc[i];
  }
  const safeMax = maxVal > 1e-4 ? maxVal : 1;

  // Box-blur 3x3 for smooth visual heatmap
  const smooth = new Float32Array(w * h);
  let minX = w, maxX = 0, minY = h, maxY = 0;
  let hasHot = false;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      let cnt = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
            s += acc[ny * w + nx];
            cnt++;
          }
        }
      }
      const norm = s / (cnt * safeMax);
      smooth[y * w + x] = norm;
      if (norm > 0.35) {
        hasHot = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: '', hotspotPct: { x: 20, y: 20, w: 60, h: 60 } };
  }
  const imgData = ctx.createImageData(w, h);
  for (let i = 0; i < smooth.length; i++) {
    const [r, g, b, a] = heatColorRGBA(smooth[i]);
    imgData.data[i * 4] = r;
    imgData.data[i * 4 + 1] = g;
    imgData.data[i * 4 + 2] = b;
    imgData.data[i * 4 + 3] = a;
  }
  ctx.putImageData(imgData, 0, 0);

  const hotspotPct = hasHot
    ? {
        x: Math.max(0, Number((((minX - 2) / w) * 100).toFixed(1))),
        y: Math.max(0, Number((((minY - 2) / h) * 100).toFixed(1))),
        w: Math.min(100, Number((((maxX - minX + 4) / w) * 100).toFixed(1))),
        h: Math.min(100, Number((((maxY - minY + 4) / h) * 100).toFixed(1))),
      }
    : { x: 15, y: 15, w: 70, h: 70 };

  return { dataUrl: canvas.toDataURL('image/png'), hotspotPct };
}

/** Pick most informative timestamps from a motion profile (start, peak_velocity, reversals, stop_limit) */
export function selectInformativeIndices(
  profile: MotionProfilePoint[],
  targetCount: number
): Array<{ index: number; tag: MotionEventKind }> {
  const n = profile.length;
  if (n === 0) return [];
  const k = Math.max(2, Math.min(n, targetCount));

  const chosen = new Map<number, MotionEventKind>();
  chosen.set(0, 'start');
  chosen.set(n - 1, 'stop_limit');

  // 1. Global peak velocity
  let bestPeakIdx = -1;
  let bestPeakScore = -1;
  for (let i = 1; i < n - 1; i++) {
    if (profile[i].motionScore > bestPeakScore) {
      bestPeakScore = profile[i].motionScore;
      bestPeakIdx = i;
    }
  }
  if (bestPeakIdx > 0 && chosen.size < k) {
    chosen.set(bestPeakIdx, 'peak_velocity');
  }

  // 2. Direction reversals (dot product of consecutive centroid motion vectors < 0) or local minima between peaks
  const reversalCandidates: Array<{ idx: number; strength: number }> = [];
  for (let i = 2; i < n - 2; i++) {
    const pPrev = profile[i - 1];
    const pCur = profile[i];
    const pNext = profile[i + 1];
    const dot = pPrev.velX * pNext.velX + pPrev.velY * pNext.velY;
    const isValley = pCur.motionScore <= pPrev.motionScore && pCur.motionScore <= pNext.motionScore;
    if (dot < -0.8 || (isValley && pPrev.motionScore - pCur.motionScore >= 6)) {
      reversalCandidates.push({
        idx: i,
        strength: Math.abs(Math.min(0, dot)) + Math.max(0, pPrev.motionScore - pCur.motionScore),
      });
    }
  }
  reversalCandidates.sort((a, b) => b.strength - a.strength);
  const minGap = Math.max(1, Math.floor(n / (k * 1.45)));
  for (const cand of reversalCandidates) {
    if (chosen.size >= k) break;
    const tooClose = Array.from(chosen.keys()).some((idx) => Math.abs(idx - cand.idx) < minGap);
    if (!tooClose) chosen.set(cand.idx, 'reversal');
  }

  // 3. Secondary velocity peaks
  const peakCandidates = profile
    .map((p, idx) => ({ idx, score: p.motionScore }))
    .filter((c) => c.idx > 0 && c.idx < n - 1 && !chosen.has(c.idx))
    .sort((a, b) => b.score - a.score);

  for (const cand of peakCandidates) {
    if (chosen.size >= k) break;
    const tooClose = Array.from(chosen.keys()).some((idx) => Math.abs(idx - cand.idx) < minGap);
    if (!tooClose) chosen.set(cand.idx, cand.score >= bestPeakScore * 0.65 ? 'peak_velocity' : 'sample');
  }

  // 4. Fill remaining slots with widest temporal gaps
  while (chosen.size < k) {
    const sorted = Array.from(chosen.keys()).sort((a, b) => a - b);
    let maxSpan = -1;
    let midBest = -1;
    for (let i = 0; i < sorted.length - 1; i++) {
      const span = sorted[i + 1] - sorted[i];
      if (span > maxSpan) {
        maxSpan = span;
        midBest = Math.floor((sorted[i] + sorted[i + 1]) / 2);
      }
    }
    if (midBest < 0 || chosen.has(midBest)) break;
    chosen.set(midBest, 'sample');
  }

  return Array.from(chosen.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([index, tag]) => ({ index, tag }));
}

/**
 * Full client-side video motion detection (frame differencing + accumulated spatial Motion Heatmap
 * + velocity/reversal/limit-stop event detector + HD informative keyframe extraction).
 */
export async function analyzeVideoMotionAndExtract(
  video: HTMLVideoElement,
  targetKeyframes = 6,
  options?: {
    scanSamples?: number;
    onProgress?: (pct: number, label: string) => void;
  }
): Promise<{
  summary: MotionAnalysisSummary;
  frames: ExtractedFrame[];
}> {
  const duration = video.duration;
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error('Durée vidéo invalide ou métadonnées non chargées.');
  }

  const prevPaused = video.paused;
  const prevTime = video.currentTime;
  video.pause();

  const scanCount = Math.max(12, Math.min(32, options?.scanSamples ?? 24));
  const canvas = document.createElement('canvas');
  canvas.width = HEAT_W;
  canvas.height = HEAT_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Contexte Canvas 2D indisponible pour analyse mouvement.');

  const heatAcc = new Float32Array(HEAT_W * HEAT_H);
  let prevGray: Uint8Array | null = null;
  let prevCx = 50;
  let prevCy = 50;
  const profile: MotionProfilePoint[] = [];

  for (let i = 0; i < scanCount; i++) {
    const ratio = scanCount === 1 ? 0 : i / (scanCount - 1);
    const t = Math.min(Math.max(0, ratio * Math.max(0.01, duration - 0.04)), duration);
    await seekVideo(video, t);
    ctx.drawImage(video, 0, 0, HEAT_W, HEAT_H);
    const rgba = ctx.getImageData(0, 0, HEAT_W, HEAT_H).data;
    const gray = new Uint8Array(HEAT_W * HEAT_H);

    let weightedX = 0;
    let weightedY = 0;
    let totalDiff = 0;
    let activePixels = 0;

    for (let y = 0; y < HEAT_H; y++) {
      for (let x = 0; x < HEAT_W; x++) {
        const p = y * HEAT_W + x;
        const lum = (rgba[p * 4] * 77 + rgba[p * 4 + 1] * 150 + rgba[p * 4 + 2] * 29) >> 8;
        gray[p] = lum;
        if (prevGray) {
          const d = Math.abs(lum - prevGray[p]);
          if (d > 14) {
            heatAcc[p] += d;
            totalDiff += d;
            weightedX += x * d;
            weightedY += y * d;
            activePixels++;
          }
        }
      }
    }

    const score = prevGray
      ? Math.min(100, Math.round((totalDiff / (HEAT_W * HEAT_H * 28)) * 100))
      : 0;
    const cx = activePixels > 8 ? (weightedX / totalDiff / HEAT_W) * 100 : prevCx;
    const cy = activePixels > 8 ? (weightedY / totalDiff / HEAT_H) * 100 : prevCy;
    const velX = prevGray ? cx - prevCx : 0;
    const velY = prevGray ? cy - prevCy : 0;

    profile.push({
      timeSec: Number(t.toFixed(2)),
      motionScore: score,
      centroidXPct: Number(cx.toFixed(1)),
      centroidYPct: Number(cy.toFixed(1)),
      velX: Number(velX.toFixed(2)),
      velY: Number(velY.toFixed(2)),
    });

    prevGray = gray;
    prevCx = cx;
    prevCy = cy;
    options?.onProgress?.(
      Math.round(((i + 1) / scanCount) * 70),
      `Frame differencing & heatmap (${i + 1}/${scanCount})…`
    );
  }

  // Re-normalize score peak if motion is subtle so chart stays crisp
  const rawPeak = Math.max(...profile.map((p) => p.motionScore), 0);
  if (rawPeak > 0 && rawPeak < 35) {
    const boost = 85 / rawPeak;
    profile.forEach((p) => {
      p.motionScore = Math.min(100, Math.round(p.motionScore * boost));
    });
  }

  const picks = selectInformativeIndices(profile, targetKeyframes);
  picks.forEach(({ index, tag }) => {
    profile[index].tag = tag;
  });

  const { dataUrl: heatmapDataUrl, hotspotPct } = renderHeatmapDataUrl(heatAcc, HEAT_W, HEAT_H);

  // Capture HD keyframes at those exact informative events
  const frames: ExtractedFrame[] = [];
  for (let i = 0; i < picks.length; i++) {
    const { index, tag } = picks[i];
    const pt = profile[index];
    await seekVideo(video, pt.timeSec);
    const meta = EVENT_TAG_LABELS[tag];
    const f = captureVideoFrame(video, `${meta.short} · ${formatTime(pt.timeSec)}`);
    f.motionScore = pt.motionScore;
    f.eventTag = tag;
    f.motionCentroidPct = { x: pt.centroidXPct, y: pt.centroidYPct };
    frames.push(f);
    options?.onProgress?.(
      70 + Math.round(((i + 1) / picks.length) * 30),
      `Capture HD instant clé ${i + 1}/${picks.length} (${meta.label})…`
    );
  }

  // Restore cursor
  await seekVideo(video, prevTime);
  if (!prevPaused) video.play().catch(() => {});

  let peakPt = profile[0] ?? { timeSec: 0, motionScore: 0 };
  for (const p of profile) {
    if (p.motionScore > peakPt.motionScore) peakPt = p;
  }

  return {
    summary: {
      profile,
      heatmapDataUrl,
      hotspotPct,
      peakTimeSec: peakPt.timeSec,
      peakScore: peakPt.motionScore,
      reversalCount: picks.filter((p) => p.tag === 'reversal').length,
    },
    frames,
  };
}

/** Decode a DataURL frame into a fixed-size grayscale buffer for fast NCC patch tracking */
async function frameToGray(
  dataUrl: string,
  w = 320,
  h = 180
): Promise<{ gray: Uint8Array; w: number; h: number }> {
  const img = await loadImage(dataUrl);
  const aspect = (img.naturalHeight || h) / Math.max(1, img.naturalWidth || w);
  const tw = w;
  const th = Math.max(40, Math.round(tw * aspect));
  const canvas = document.createElement('canvas');
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D indisponible.');
  ctx.drawImage(img, 0, 0, tw, th);
  const data = ctx.getImageData(0, 0, tw, th).data;
  const gray = new Uint8Array(tw * th);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 150 + data[i * 4 + 2] * 29) >> 8;
  }
  return { gray, w: tw, h: th };
}

/** Normalized Cross-Correlation (NCC) template patch match between two grayscale frames */
function matchPatchNCC(
  prevGray: Uint8Array,
  nextGray: Uint8Array,
  w: number,
  h: number,
  px: number,
  py: number,
  halfPatch = 9,
  searchRadius = 42
): { x: number; y: number; confidence: number } {
  const cx = Math.max(halfPatch, Math.min(w - halfPatch - 1, Math.round(px)));
  const cy = Math.max(halfPatch, Math.min(h - halfPatch - 1, Math.round(py)));

  const patchSize = (halfPatch * 2 + 1) * (halfPatch * 2 + 1);
  const tpl = new Float32Array(patchSize);
  let tplMean = 0;
  let k = 0;
  for (let dy = -halfPatch; dy <= halfPatch; dy++) {
    const row = (cy + dy) * w;
    for (let dx = -halfPatch; dx <= halfPatch; dx++) {
      const v = prevGray[row + cx + dx];
      tpl[k++] = v;
      tplMean += v;
    }
  }
  tplMean /= patchSize;

  let tplVar = 0;
  for (let i = 0; i < patchSize; i++) {
    tpl[i] -= tplMean;
    tplVar += tpl[i] * tpl[i];
  }
  if (tplVar < 1e-3) {
    return { x: px, y: py, confidence: 25 };
  }
  const tplStd = Math.sqrt(tplVar);

  const evalNcc = (tx: number, ty: number): number => {
    let mean = 0;
    for (let dy = -halfPatch; dy <= halfPatch; dy++) {
      const row = (ty + dy) * w;
      for (let dx = -halfPatch; dx <= halfPatch; dx++) {
        mean += nextGray[row + tx + dx];
      }
    }
    mean /= patchSize;

    let num = 0;
    let den = 0;
    let idx = 0;
    for (let dy = -halfPatch; dy <= halfPatch; dy++) {
      const row = (ty + dy) * w;
      for (let dx = -halfPatch; dx <= halfPatch; dx++) {
        const diff = nextGray[row + tx + dx] - mean;
        num += diff * tpl[idx++];
        den += diff * diff;
      }
    }
    if (den < 1e-3) return -1;
    return num / (tplStd * Math.sqrt(den));
  };

  const xMin = Math.max(halfPatch, cx - searchRadius);
  const xMax = Math.min(w - halfPatch - 1, cx + searchRadius);
  const yMin = Math.max(halfPatch, cy - searchRadius);
  const yMax = Math.min(h - halfPatch - 1, cy + searchRadius);

  // Coarse search (stride 2)
  let bestX = cx;
  let bestY = cy;
  let bestScore = -2;
  for (let ty = yMin; ty <= yMax; ty += 2) {
    for (let tx = xMin; tx <= xMax; tx += 2) {
      const sc = evalNcc(tx, ty);
      if (sc > bestScore) {
        bestScore = sc;
        bestX = tx;
        bestY = ty;
      }
    }
  }

  // Fine 1-px refinement around coarse winner
  const rxMin = Math.max(halfPatch, bestX - 2);
  const rxMax = Math.min(w - halfPatch - 1, bestX + 2);
  const ryMin = Math.max(halfPatch, bestY - 2);
  const ryMax = Math.min(h - halfPatch - 1, bestY + 2);
  for (let ty = ryMin; ty <= ryMax; ty++) {
    for (let tx = rxMin; tx <= rxMax; tx++) {
      const sc = evalNcc(tx, ty);
      if (sc > bestScore) {
        bestScore = sc;
        bestX = tx;
        bestY = ty;
      }
    }
  }

  const confidence = Math.max(10, Math.min(99, Math.round(((bestScore + 1) / 2) * 100)));
  return { x: bestX, y: bestY, confidence };
}

/** Local contrast-weighted centroid tracker (great for bright pins/markers against dark background) */
function matchLocalCentroid(
  prevGray: Uint8Array,
  nextGray: Uint8Array,
  w: number,
  h: number,
  px: number,
  py: number,
  searchRadius = 36
): { x: number; y: number; confidence: number } {
  const cx = Math.max(2, Math.min(w - 3, Math.round(px)));
  const cy = Math.max(2, Math.min(h - 3, Math.round(py)));
  const seedLum = prevGray[cy * w + cx];

  const xMin = Math.max(1, cx - searchRadius);
  const xMax = Math.min(w - 2, cx + searchRadius);
  const yMin = Math.max(1, cy - searchRadius);
  const yMax = Math.min(h - 2, cy + searchRadius);

  let sumW = 0;
  let sumX = 0;
  let sumY = 0;

  for (let y = yMin; y <= yMax; y++) {
    const row = y * w;
    for (let x = xMin; x <= xMax; x++) {
      const lum = nextGray[row + x];
      const sim = Math.max(0, 1 - Math.abs(lum - seedLum) / 55);
      const motion = Math.abs(lum - prevGray[row + x]);
      const dist = Math.hypot(x - cx, y - cy);
      const spatial = Math.exp(-(dist * dist) / (2 * (searchRadius * 0.55) ** 2));
      const weight = sim * sim * (1 + motion / 24) * spatial;
      if (weight > 0.28) {
        sumW += weight;
        sumX += x * weight;
        sumY += y * weight;
      }
    }
  }

  if (sumW < 0.5) return { x: px, y: py, confidence: 35 };
  return {
    x: sumX / sumW,
    y: sumY / sumW,
    confidence: Math.max(40, Math.min(96, Math.round(55 + Math.min(41, sumW * 1.8)))),
  };
}

/** Auto-track a user-picked feature point forward (and backward) across all extracted keyframes */
export async function autoTrackPointAcrossFrames(
  frames: ExtractedFrame[],
  seedFrameIndex: number,
  seedXPct: number,
  seedYPct: number,
  method: 'ncc-patch' | 'centroid' = 'ncc-patch'
): Promise<TrackedSample[]> {
  if (frames.length === 0) return [];
  const decoded = await Promise.all(frames.map((f) => frameToGray(f.dataUrl)));
  const results = new Array<TrackedSample>(frames.length);

  const seed = frames[seedFrameIndex];
  results[seedFrameIndex] = {
    frameId: seed.id,
    timeSec: seed.timestampSec ?? seedFrameIndex,
    xPct: Number(seedXPct.toFixed(2)),
    yPct: Number(seedYPct.toFixed(2)),
    method: 'manual',
    confidence: 100,
  };

  // Track forward
  let curX = (seedXPct / 100) * decoded[seedFrameIndex].w;
  let curY = (seedYPct / 100) * decoded[seedFrameIndex].h;
  for (let i = seedFrameIndex + 1; i < frames.length; i++) {
    const prev = decoded[i - 1];
    const next = decoded[i];
    const match =
      method === 'ncc-patch'
        ? matchPatchNCC(prev.gray, next.gray, next.w, next.h, curX, curY)
        : matchLocalCentroid(prev.gray, next.gray, next.w, next.h, curX, curY);
    curX = match.x;
    curY = match.y;
    results[i] = {
      frameId: frames[i].id,
      timeSec: frames[i].timestampSec ?? i,
      xPct: Number(((curX / next.w) * 100).toFixed(2)),
      yPct: Number(((curY / next.h) * 100).toFixed(2)),
      method,
      confidence: match.confidence,
    };
  }

  // Track backward
  curX = (seedXPct / 100) * decoded[seedFrameIndex].w;
  curY = (seedYPct / 100) * decoded[seedFrameIndex].h;
  for (let i = seedFrameIndex - 1; i >= 0; i--) {
    const prev = decoded[i + 1];
    const next = decoded[i];
    const match =
      method === 'ncc-patch'
        ? matchPatchNCC(prev.gray, next.gray, next.w, next.h, curX, curY)
        : matchLocalCentroid(prev.gray, next.gray, next.w, next.h, curX, curY);
    curX = match.x;
    curY = match.y;
    results[i] = {
      frameId: frames[i].id,
      timeSec: frames[i].timestampSec ?? i,
      xPct: Number(((curX / next.w) * 100).toFixed(2)),
      yPct: Number(((curY / next.h) * 100).toFixed(2)),
      method,
      confidence: match.confidence,
    };
  }

  return results;
}

/** Solve a 3x3 linear system A*x = b via Gaussian elimination with partial pivoting */
function solve3x3(A: number[][], b: number[]): [number, number, number] | null {
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < 3; col++) {
    let pivot = col;
    for (let r = col + 1; r < 3; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-10) return null;
    [M[col], M[pivot]] = [M[pivot], M[col]];
    const pv = M[col][col];
    for (let r = col + 1; r < 3; r++) {
      const f = M[r][col] / pv;
      for (let c = col; c < 4; c++) M[r][c] -= f * M[col][c];
    }
  }
  const x = [0, 0, 0];
  for (let r = 2; r >= 0; r--) {
    let s = M[r][3];
    for (let c = r + 1; c < 3; c++) s -= M[r][c] * x[c];
    x[r] = s / M[r][r];
  }
  return [x[0], x[1], x[2]];
}

/**
 * Pure TypeScript algebraic geometry trajectory analyzer:
 * - Total Least Squares (PCA) line fit
 * - Algebraic Kåsa circle fit (x² + y² + Dx + Ey + F = 0)
 * - Kinematics speed estimation (average & peak speed between samples)
 */
export function fitTrajectoryGeometry(
  rawSamples: TrackedSample[],
  scaleMmPerWidthPct?: number
): TrajectoryGeometryHint | undefined {
  if (rawSamples.length < 2) return undefined;
  const samples = [...rawSamples].sort((a, b) => a.timeSec - b.timeSec);

  // Path length & instantaneous velocities
  let totalPath = 0;
  let maxSpeed = 0;
  for (let i = 1; i < samples.length; i++) {
    const dist = Math.hypot(
      samples[i].xPct - samples[i - 1].xPct,
      samples[i].yPct - samples[i - 1].yPct
    );
    totalPath += dist;
    const dt = Math.max(1e-3, samples[i].timeSec - samples[i - 1].timeSec);
    const v = dist / dt;
    if (v > maxSpeed) maxSpeed = v;
  }
  const totalDt = Math.max(1e-3, samples[samples.length - 1].timeSec - samples[0].timeSec);
  const avgSpeed = totalPath / totalDt;
  const avgSpeedMm =
    scaleMmPerWidthPct && scaleMmPerWidthPct > 0
      ? Number((avgSpeed * scaleMmPerWidthPct).toFixed(1))
      : undefined;

  // Mean & covariance for PCA line fit
  const n = samples.length;
  const mx = samples.reduce((s, p) => s + p.xPct, 0) / n;
  const my = samples.reduce((s, p) => s + p.yPct, 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of samples) {
    const dx = p.xPct - mx;
    const dy = p.yPct - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const spread = Math.sqrt((sxx + syy) / n);
  if (spread < 0.7 && totalPath < 1.8) {
    return {
      kind: 'static',
      r2: 1,
      summary: `Déplacement négligeable (Δ ≈ ${totalPath.toFixed(1)}%) — point quasi fixe.`,
      jointHypothesis: 'Appartient probablement au bâti S₀ ou à un centre de pivot fixe.',
      avgSpeedPctPerSec: Number(avgSpeed.toFixed(2)),
      maxSpeedPctPerSec: Number(maxSpeed.toFixed(2)),
      totalPathPct: Number(totalPath.toFixed(1)),
      avgSpeedMmPerSec: avgSpeedMm,
    };
  }

  // Eigenvalues of 2x2 covariance matrix
  const trace = sxx + syy;
  const det = sxx * syy - sxy * sxy;
  const disc = Math.sqrt(Math.max(0, trace * trace - 4 * det));
  const lambdaMax = (trace + disc) / 2;
  const lambdaMin = Math.max(0, (trace - disc) / 2);
  const lineR2 = lambdaMax > 1e-9 ? Math.max(0, 1 - lambdaMin / lambdaMax) : 0;
  const lineAngleRad = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const lineAngleDeg = Number(((lineAngleRad * 180) / Math.PI).toFixed(1));

  if (n < 3 || lineR2 >= 0.965) {
    return {
      kind: 'linear',
      r2: Number(lineR2.toFixed(3)),
      lineAngleDeg,
      summary: `Trajectoire rectiligne (R² = ${lineR2.toFixed(3)}, direction ${lineAngleDeg}°).`,
      jointHypothesis: `Confirme une liaison Glissière ou Pivot Glissant d'inclinaison ≈ ${lineAngleDeg}°.`,
      avgSpeedPctPerSec: Number(avgSpeed.toFixed(2)),
      maxSpeedPctPerSec: Number(maxSpeed.toFixed(2)),
      totalPathPct: Number(totalPath.toFixed(1)),
      avgSpeedMmPerSec: avgSpeedMm,
    };
  }

  // Kåsa algebraic circle fit in centered coordinates (u = x - mx, v = y - my)
  let suu = 0, svv = 0, suv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0;
  for (const p of samples) {
    const u = p.xPct - mx;
    const v = p.yPct - my;
    suu += u * u;
    svv += v * v;
    suv += u * v;
    suuu += u * u * u;
    svvv += v * v * v;
    suvv += u * v * v;
    svuu += v * u * u;
  }

  const sol = solve3x3(
    [
      [suu, suv, 0],
      [suv, svv, 0],
      [0, 0, n],
    ],
    [0.5 * (suuu + suvv), 0.5 * (svvv + svuu), suu + svv]
  );

  if (sol) {
    const [uc, vc] = sol;
    const cx = mx + uc;
    const cy = my + vc;
    const radii = samples.map((p) => Math.hypot(p.xPct - cx, p.yPct - cy));
    const rMean = radii.reduce((a, b) => a + b, 0) / n;
    const rErrSq = radii.reduce((s, r) => s + (r - rMean) ** 2, 0) / n;
    const circleR2 = rMean > 1e-4 ? Math.max(0, 1 - rErrSq / Math.max(1e-4, spread * spread * 0.45)) : 0;

    // Require finite reasonable radius (not degenerating to a straight line R >> 120%)
    if (rMean >= 1.5 && rMean <= 85 && circleR2 >= 0.88 && circleR2 > lineR2 - 0.02) {
      return {
        kind: 'circular',
        r2: Number(Math.min(0.999, circleR2).toFixed(3)),
        centerPct: { x: Number(cx.toFixed(1)), y: Number(cy.toFixed(1)) },
        radiusPct: Number(rMean.toFixed(1)),
        summary: `Trajectoire circulaire (R² = ${circleR2.toFixed(3)}, centre (${cx.toFixed(1)}%, ${cy.toFixed(1)}%), R ≈ ${rMean.toFixed(1)}%).`,
        jointHypothesis: `Confirme une rotation (liaison Pivot / Rotule) autour de l'axe passant par (${cx.toFixed(0)}%, ${cy.toFixed(0)}%) ⊥ plan image (z⃗).`,
        avgSpeedPctPerSec: Number(avgSpeed.toFixed(2)),
        maxSpeedPctPerSec: Number(maxSpeed.toFixed(2)),
        totalPathPct: Number(totalPath.toFixed(1)),
        avgSpeedMmPerSec: avgSpeedMm,
      };
    }
  }

  return {
    kind: 'curved',
    r2: Number(lineR2.toFixed(3)),
    summary: `Trajectoire curviligne composée (parcours ${totalPath.toFixed(1)}%, v_moy = ${avgSpeed.toFixed(1)} %/s).`,
    jointHypothesis: 'Mouvement plan composé typique d’une bielle, d’un coupleur 4-barres ou d’un satellite.',
    avgSpeedPctPerSec: Number(avgSpeed.toFixed(2)),
    maxSpeedPctPerSec: Number(maxSpeed.toFixed(2)),
    totalPathPct: Number(totalPath.toFixed(1)),
    avgSpeedMmPerSec: avgSpeedMm,
  };
}

/** Burn tracked 2D trajectories, circle/line fits and instant position markers onto a keyframe before sending to Gemini */
export async function burnTrackedTrajectoriesOnFrame(
  sourceDataUrl: string,
  series: TrackedPointSeries[],
  frameId?: string
): Promise<string> {
  const nonEmpty = series.filter((s) => s.samples.length > 0);
  if (nonEmpty.length === 0) return sourceDataUrl;

  const img = await loadImage(sourceDataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return sourceDataUrl;
  ctx.drawImage(img, 0, 0);

  const W = canvas.width;
  const H = canvas.height;

  for (const s of nonEmpty) {
    const sorted = [...s.samples].sort((a, b) => a.timeSec - b.timeSec);

    // Optional fitted circle ghost
    if (s.geometryHint?.kind === 'circular' && s.geometryHint.centerPct && s.geometryHint.radiusPct) {
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = 0.45;
      ctx.setLineDash([8, 6]);
      ctx.lineWidth = Math.max(2, W / 420);
      ctx.beginPath();
      ctx.ellipse(
        (s.geometryHint.centerPct.x / 100) * W,
        (s.geometryHint.centerPct.y / 100) * H,
        (s.geometryHint.radiusPct / 100) * W,
        (s.geometryHint.radiusPct / 100) * H,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
      ctx.restore();
    }

    // Trajectory polyline
    ctx.strokeStyle = s.color;
    ctx.lineWidth = Math.max(2.5, W / 340);
    ctx.beginPath();
    sorted.forEach((pt, idx) => {
      const x = (pt.xPct / 100) * W;
      const y = (pt.yPct / 100) * H;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Points + highlight active frame
    sorted.forEach((pt, idx) => {
      const x = (pt.xPct / 100) * W;
      const y = (pt.yPct / 100) * H;
      const isCur = frameId && pt.frameId === frameId;
      ctx.fillStyle = isCur ? '#FFFFFF' : s.color;
      ctx.beginPath();
      ctx.arc(x, y, isCur ? Math.max(6, W / 140) : Math.max(3.5, W / 240), 0, Math.PI * 2);
      ctx.fill();
      if (idx === 0) {
        const fontSize = Math.max(12, Math.round(W / 68));
        ctx.font = `bold ${fontSize}px monospace`;
        ctx.fillStyle = 'rgba(7,11,20,0.85)';
        const lbl = `${s.label} (${s.geometryHint?.kind ?? 'track'})`;
        const tw = ctx.measureText(lbl).width;
        ctx.fillRect(x + 8, y - fontSize - 6, tw + 10, fontSize + 8);
        ctx.fillStyle = s.color;
        ctx.fillText(lbl, x + 13, y - 5);
      }
    });
  }

  return canvas.toDataURL('image/jpeg', 0.9);
}

/** Generate a crisp synthetic 8-frame slider-crank test sequence right inside the browser (zero external MP4 needed!) */
export function generateSyntheticSliderCrankSequence(): {
  frames: ExtractedFrame[];
  summary: MotionAnalysisSummary;
} {
  const W = 640;
  const H = 360;
  const R = 68;
  const L = 210;
  const ox = 165;
  const oy = 185;
  const count = 8;
  const totalSec = 2.1;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const small = document.createElement('canvas');
  small.width = HEAT_W;
  small.height = HEAT_H;
  const sctx = small.getContext('2d', { willReadFrequently: true })!;
  const heatAcc = new Float32Array(HEAT_W * HEAT_H);
  let prevGray: Uint8Array | null = null;

  const tags: MotionEventKind[] = [
    'start',
    'sample',
    'peak_velocity',
    'sample',
    'reversal',
    'sample',
    'peak_velocity',
    'stop_limit',
  ];

  const frames: ExtractedFrame[] = [];
  const profile: MotionProfilePoint[] = [];

  for (let i = 0; i < count; i++) {
    const t = Number(((i / (count - 1)) * totalSec).toFixed(2));
    const theta = (i / count) * Math.PI * 2;
    const ax = ox + R * Math.cos(theta);
    const ay = oy - R * Math.sin(theta);
    const dy = ay - oy;
    const bx = ax + Math.sqrt(Math.max(100, L * L - dy * dy));
    const by = oy;

    // Background technical test bench
    ctx.fillStyle = '#070B14';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(0,245,212,0.08)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx < W; gx += 32) {
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
    }
    for (let gy = 0; gy < H; gy += 32) {
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
    }

    // Cylinder guide S0
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(ox + L - R - 35, oy - 34);
    ctx.lineTo(ox + L + R + 45, oy - 34);
    ctx.moveTo(ox + L - R - 35, oy + 34);
    ctx.lineTo(ox + L + R + 45, oy + 34);
    ctx.stroke();

    // Crank S1
    ctx.strokeStyle = '#00F5D4';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ax, ay);
    ctx.stroke();

    // Rod S2
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();

    // Piston S3
    ctx.fillStyle = '#F43F5E';
    ctx.fillRect(bx - 28, by - 26, 56, 52);
    ctx.strokeStyle = '#FDA4AF';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx - 28, by - 26, 56, 52);

    // High-contrast pins for crisp NCC patch tracking!
    [
      { x: ox, y: oy, c: '#94A3B8' },
      { x: ax, y: ay, c: '#FFFFFF' },
      { x: bx, y: by, c: '#FFFFFF' },
    ].forEach((pin) => {
      ctx.fillStyle = '#070B14';
      ctx.beginPath(); ctx.arc(pin.x, pin.y, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = pin.c;
      ctx.beginPath(); ctx.arc(pin.x, pin.y, 4.5, 0, Math.PI * 2); ctx.fill();
    });

    // Timestamp watermark
    ctx.fillStyle = '#94A3B8';
    ctx.font = '12px monospace';
    ctx.fillText(`BANC OPTIQUE SYNTHÉTIQUE · θ=${Math.round((theta * 180) / Math.PI)}° · t=${t.toFixed(2)}s`, 16, 24);

    // Accumulate heatmap
    sctx.drawImage(canvas, 0, 0, HEAT_W, HEAT_H);
    const rgba = sctx.getImageData(0, 0, HEAT_W, HEAT_H).data;
    const gray = new Uint8Array(HEAT_W * HEAT_H);
    let diffSum = 0;
    for (let p = 0; p < gray.length; p++) {
      const lum = (rgba[p * 4] * 77 + rgba[p * 4 + 1] * 150 + rgba[p * 4 + 2] * 29) >> 8;
      gray[p] = lum;
      if (prevGray) {
        const d = Math.abs(lum - prevGray[p]);
        if (d > 12) {
          heatAcc[p] += d;
          diffSum += d;
        }
      }
    }
    prevGray = gray;
    const score = i === 0 ? 18 : Math.min(100, Math.round(35 + Math.abs(Math.sin(theta)) * 62 + diffSum / 9000));

    const tag = tags[i];
    profile.push({
      timeSec: t,
      motionScore: score,
      centroidXPct: Number((((ax + bx) / 2 / W) * 100).toFixed(1)),
      centroidYPct: Number((((ay + by) / 2 / H) * 100).toFixed(1)),
      velX: Number((-Math.sin(theta) * 10).toFixed(2)),
      velY: Number((-Math.cos(theta) * 6).toFixed(2)),
      tag,
    });

    frames.push({
      id: `syn-${i}-${Date.now()}`,
      label: `${EVENT_TAG_LABELS[tag].short} · ${formatTime(t)}`,
      dataUrl: canvas.toDataURL('image/jpeg', 0.9),
      mimeType: 'image/jpeg',
      selected: true,
      timestampSec: t,
      motionScore: score,
      eventTag: tag,
    });
  }

  const { dataUrl: heatmapDataUrl, hotspotPct } = renderHeatmapDataUrl(heatAcc, HEAT_W, HEAT_H);
  return {
    frames,
    summary: {
      profile,
      heatmapDataUrl,
      hotspotPct,
      peakTimeSec: profile[2].timeSec,
      peakScore: Math.max(...profile.map((p) => p.motionScore)),
      reversalCount: 1,
    },
  };
}
