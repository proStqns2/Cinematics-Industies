import * as Comlink from 'comlink';
import type {
  MediaFrameInput,
  MediaKeyframeScore,
  MediaWorkerResult,
} from '../types/liveWorkers';

/**
 * Compute Shannon luminance entropy (0..8 bits) to reward crisp/informative frames
 * over blank or heavily blurred video frames.
 */
function computeLuminanceEntropy(rgba: Uint8ClampedArray, stride = 4): number {
  const bins = new Uint32Array(32);
  let samples = 0;
  for (let i = 0; i < rgba.length; i += 4 * stride) {
    const lum = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
    bins[lum >> 3]++;
    samples++;
  }
  if (samples === 0) return 0;
  let ent = 0;
  for (let b = 0; b < 32; b++) {
    if (bins[b] === 0) continue;
    const p = bins[b] / samples;
    ent -= p * Math.log2(p);
  }
  return Number((ent / 5).toFixed(4)); // normalized 0..1
}

/**
 * Pure frame-differencing + motion centroid tracker (runs smoothly in Worker OR main thread fallback).
 */
export function analyzeVideoFramesCore(
  frames: MediaFrameInput[],
  maxKeyframes = 6,
  executedInWorker = false
): MediaWorkerResult {
  const t0 = performance.now();
  if (frames.length === 0) {
    return {
      totalFrames: 0,
      keyframeIndices: [],
      scores: [],
      avgMotion: 0,
      peakMotion: 0,
      trackedPath: [],
      durationMs: 0,
      executedInWorker,
    };
  }

  const scores: MediaKeyframeScore[] = [];
  const trackedPath: Array<{ x: number; y: number; t: number }> = [];
  let sumMotion = 0;
  let peakMotion = 0;

  for (let i = 0; i < frames.length; i++) {
    const cur = frames[i];
    const ent = computeLuminanceEntropy(cur.rgba, 2);
    if (i === 0) {
      scores.push({
        index: cur.index,
        timestampSec: Number(cur.timestampSec.toFixed(3)),
        motionScore: 0,
        entropyScore: ent,
        centroidX: 0.5,
        centroidY: 0.5,
        isKeyframe: true,
        tag: 'start',
      });
      trackedPath.push({ x: 0.5, y: 0.5, t: cur.timestampSec });
      continue;
    }

    const prev = frames[i - 1];
    const len = Math.min(cur.rgba.length, prev.rgba.length);
    const w = Math.max(1, cur.width);
    const h = Math.max(1, cur.height);

    let diffSum = 0;
    let weightSum = 0;
    let wx = 0;
    let wy = 0;
    let count = 0;

    for (let p = 0; p < len; p += 4) {
      const dr = Math.abs(cur.rgba[p] - prev.rgba[p]);
      const dg = Math.abs(cur.rgba[p + 1] - prev.rgba[p + 1]);
      const db = Math.abs(cur.rgba[p + 2] - prev.rgba[p + 2]);
      const d = (dr + dg + db) / 3;
      diffSum += d;
      count++;
      if (d > 22) {
        const pxIdx = p >> 2;
        const x = (pxIdx % w) / w;
        const y = Math.floor(pxIdx / w) / h;
        wx += x * d;
        wy += y * d;
        weightSum += d;
      }
    }

    const motionScore = count > 0 ? Number(Math.min(1, diffSum / (count * 64)).toFixed(4)) : 0;
    const prevPt = trackedPath[trackedPath.length - 1] ?? { x: 0.5, y: 0.5 };
    const cx = weightSum > 10 ? Number((wx / weightSum).toFixed(4)) : prevPt.x;
    const cy = weightSum > 10 ? Number((wy / weightSum).toFixed(4)) : prevPt.y;

    sumMotion += motionScore;
    if (motionScore > peakMotion) peakMotion = motionScore;

    scores.push({
      index: cur.index,
      timestampSec: Number(cur.timestampSec.toFixed(3)),
      motionScore,
      entropyScore: ent,
      centroidX: cx,
      centroidY: cy,
      isKeyframe: i === frames.length - 1,
      tag: i === frames.length - 1 ? 'end' : 'steady',
    });
    trackedPath.push({ x: cx, y: cy, t: cur.timestampSec });
  }

  // Pick informative peaks & velocity turning points up to maxKeyframes
  const selected = new Set<number>([0, frames.length - 1]);
  const ranked = scores
    .map((s, idx) => {
      const prevM = scores[Math.max(0, idx - 1)].motionScore;
      const nextM = scores[Math.min(scores.length - 1, idx + 1)].motionScore;
      const isPeak = s.motionScore >= prevM && s.motionScore >= nextM && s.motionScore > 0.04;
      const isValley = s.motionScore <= prevM && s.motionScore <= nextM && prevM > 0.04;
      const bonus = isPeak ? 0.45 : isValley ? 0.25 : 0;
      return { idx, score: s.motionScore + s.entropyScore * 0.25 + bonus, isPeak, isValley };
    })
    .filter((r) => r.idx > 0 && r.idx < frames.length - 1)
    .sort((a, b) => b.score - a.score);

  for (const r of ranked) {
    if (selected.size >= Math.max(2, maxKeyframes)) break;
    selected.add(r.idx);
    scores[r.idx].isKeyframe = true;
    scores[r.idx].tag = r.isPeak ? 'peak_motion' : r.isValley ? 'turning_point' : 'steady';
  }

  const keyframeIndices = Array.from(selected)
    .sort((a, b) => a - b)
    .map((idx) => scores[idx].index);

  return {
    totalFrames: frames.length,
    keyframeIndices,
    scores,
    avgMotion: frames.length > 1 ? Number((sumMotion / (frames.length - 1)).toFixed(4)) : 0,
    peakMotion: Number(peakMotion.toFixed(4)),
    trackedPath,
    durationMs: Number((performance.now() - t0).toFixed(2)),
    executedInWorker,
  };
}

/**
 * Generates a synthetic animated mechanism frame sequence directly inside the worker
 * so users can benchmark off-thread frame differencing & point tracking with 1 click!
 */
export function runSyntheticVisionBenchmarkCore(
  frameCount = 14,
  width = 48,
  height = 36,
  executedInWorker = false
): MediaWorkerResult {
  const frames: MediaFrameInput[] = [];
  for (let f = 0; f < frameCount; f++) {
    const rgba = new Uint8ClampedArray(width * height * 4);
    const theta = (f / Math.max(1, frameCount - 1)) * Math.PI * 2;
    const bx = width * 0.5 + Math.cos(theta) * width * 0.28;
    const by = height * 0.5 + Math.sin(theta) * height * 0.28;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const d = Math.hypot(x - bx, y - by);
        if (d < 4.5) {
          rgba[i] = 0;
          rgba[i + 1] = 245;
          rgba[i + 2] = 212;
          rgba[i + 3] = 255;
        } else {
          rgba[i] = 8;
          rgba[i + 1] = 14 + ((x + y) % 6);
          rgba[i + 2] = 26;
          rgba[i + 3] = 255;
        }
      }
    }
    frames.push({ index: f, timestampSec: f * 0.1, width, height, rgba });
  }
  return analyzeVideoFramesCore(frames, 5, executedInWorker);
}

/** Compute contrast/brightness histogram metrics for PDF page preparation before Gemini upload. */
export function inspectImageBufferCore(rgba: Uint8ClampedArray, width: number, height: number) {
  let minL = 255;
  let maxL = 0;
  let sumL = 0;
  const pixels = Math.max(1, Math.floor(rgba.length / 4));
  for (let i = 0; i < rgba.length; i += 4) {
    const l = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
    if (l < minL) minL = l;
    if (l > maxL) maxL = l;
    sumL += l;
  }
  const avgL = sumL / pixels;
  const contrastRatio = Number(((maxL - minL) / 255).toFixed(3));
  const entropy = computeLuminanceEntropy(rgba, 2);
  const offscreenSupported = typeof OffscreenCanvas !== 'undefined';
  return {
    width,
    height,
    avgLuminance: Number(avgL.toFixed(1)),
    contrastRatio,
    entropy,
    offscreenSupported,
    recommendedForGemini: contrastRatio > 0.25 && entropy > 0.2,
  };
}

export const mediaWorkerApi = {
  analyzeVideoFrames(frames: MediaFrameInput[], maxKeyframes = 6): MediaWorkerResult {
    return analyzeVideoFramesCore(frames, maxKeyframes, true);
  },
  runSyntheticBenchmark(frameCount = 14): MediaWorkerResult {
    return runSyntheticVisionBenchmarkCore(frameCount, 48, 36, true);
  },
  inspectImageBuffer(rgba: Uint8ClampedArray, width: number, height: number) {
    return inspectImageBufferCore(rgba, width, height);
  },
};

export type MediaWorkerApi = typeof mediaWorkerApi;

if (typeof self !== 'undefined' && typeof (self as unknown as { postMessage?: unknown }).postMessage === 'function' && typeof window === 'undefined') {
  Comlink.expose(mediaWorkerApi);
}
