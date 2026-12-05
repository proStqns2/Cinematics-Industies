import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ExtractedFrame, ImageAnnotation } from '../types/mecha';

// Configure local bundled pdf.js worker (zero external CDN dependency)
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfProcessResult {
  pageCount: number;
  frames: ExtractedFrame[];
  fullText: string;
}

/** Load an image file and resize cleanly (max 1600px on long side) for fast crisp Gemini vision */
export async function processImageFile(file: File): Promise<ExtractedFrame> {
  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadHtmlImage(dataUrl);
  const maxDim = 1600;
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  if (w > maxDim || h > maxDim) {
    const scale = maxDim / Math.max(w, h);
    w = Math.round(w * scale);
    h = Math.round(h * scale);
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Contexte Canvas 2D indisponible.');
  ctx.fillStyle = '#070B14';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const outUrl = canvas.toDataURL('image/jpeg', 0.9);
  return {
    id: `img-${Date.now()}`,
    label: file.name,
    dataUrl: outUrl,
    mimeType: 'image/jpeg',
    selected: true,
  };
}

/** Burn user ROI annotations onto an image copy right before sending to Gemini */
export async function burnAnnotationsOnImage(
  sourceDataUrl: string,
  annotations: ImageAnnotation[]
): Promise<string> {
  if (annotations.length === 0) return sourceDataUrl;
  const img = await loadHtmlImage(sourceDataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return sourceDataUrl;
  ctx.drawImage(img, 0, 0);

  annotations.forEach((ann, idx) => {
    const x = (ann.xPct / 100) * canvas.width;
    const y = (ann.yPct / 100) * canvas.height;
    const w = (ann.wPct / 100) * canvas.width;
    const h = (ann.hPct / 100) * canvas.height;
    ctx.strokeStyle = ann.color || '#00F5D4';
    ctx.lineWidth = Math.max(3, Math.round(canvas.width / 320));
    ctx.strokeRect(x, y, w, h);

    const tag = `#${idx + 1} ${ann.label}`;
    const fontSize = Math.max(14, Math.round(canvas.width / 64));
    ctx.font = `bold ${fontSize}px monospace`;
    const metrics = ctx.measureText(tag);
    const padX = 8;
    const padY = 4;
    const boxY = Math.max(0, y - fontSize - padY * 2 - 2);
    ctx.fillStyle = 'rgba(7, 11, 20, 0.88)';
    ctx.fillRect(x, boxY, metrics.width + padX * 2, fontSize + padY * 2);
    ctx.fillStyle = ann.color || '#00F5D4';
    ctx.fillText(tag, x + padX, boxY + fontSize + padY - 2);
  });

  return canvas.toDataURL('image/jpeg', 0.9);
}

/** Extract technical text & render high-definition canvas pages from a PDF file using pdf.js */
export async function processPdfFile(
  file: File,
  options?: {
    maxPages?: number;
    renderScale?: number;
    onProgress?: (page: number, total: number) => void;
  }
): Promise<PdfProcessResult> {
  const maxPages = options?.maxPages ?? 24;
  const renderScale = options?.renderScale ?? 1.5;
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const totalToProcess = Math.min(pdf.numPages, maxPages);

  const frames: ExtractedFrame[] = [];
  const textParts: string[] = [];

  for (let pageNum = 1; pageNum <= totalToProcess; pageNum++) {
    const page = await pdf.getPage(pageNum);

    // 1. Text extraction
    const textContent = await page.getTextContent();
    const pageText = textContent.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (pageText) {
      textParts.push(`--- PAGE ${pageNum} ---\n${pageText}`);
    }

    // 2. High-definition Canvas rendering (capped at 1400px max edge for memory safety)
    const baseViewport = page.getViewport({ scale: 1 });
    const cappedScale = Math.min(
      renderScale,
      1400 / Math.max(baseViewport.width, baseViewport.height)
    );
    const viewport = page.getViewport({ scale: Math.max(0.8, cappedScale) });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);

    frames.push({
      id: `pdf-p${pageNum}-${Date.now()}`,
      label: `Page ${pageNum}`,
      dataUrl,
      mimeType: 'image/jpeg',
      // Select first 4 pages by default to keep Gemini token usage smart on 20-page dossiers
      selected: pageNum <= 4,
      pageNumber: pageNum,
      textExcerpt: pageText.slice(0, 280),
    });

    options?.onProgress?.(pageNum, totalToProcess);
  }

  return {
    pageCount: pdf.numPages,
    frames,
    fullText: textParts.join('\n\n'),
  };
}

/** Capture current frame of an HTMLVideoElement onto an HD JPEG DataURL */
export function captureVideoFrame(video: HTMLVideoElement, label?: string): ExtractedFrame {
  const maxDim = 1280;
  let w = video.videoWidth || 640;
  let h = video.videoHeight || 360;
  if (w > maxDim || h > maxDim) {
    const s = maxDim / Math.max(w, h);
    w = Math.round(w * s);
    h = Math.round(h * s);
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Contexte Canvas 2D indisponible pour capture vidéo.');
  ctx.drawImage(video, 0, 0, w, h);
  const t = video.currentTime;
  return {
    id: `vid-${t.toFixed(2)}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    label: label ?? `t = ${formatTime(t)}`,
    dataUrl: canvas.toDataURL('image/jpeg', 0.86),
    mimeType: 'image/jpeg',
    selected: true,
    timestampSec: t,
  };
}

/**
 * Automatic smart keyframe extraction from a loaded <video>:
 * Samples frames along the duration, computes inter-frame grayscale motion score via pixel diff,
 * so extreme poses / high-motion moments are surfaced for Gemini kinematics reasoning!
 */
export async function extractSmartVideoKeyframes(
  video: HTMLVideoElement,
  count: number,
  onProgress?: (idx: number, total: number) => void
): Promise<ExtractedFrame[]> {
  const duration = video.duration;
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error('Durée vidéo invalide ou métadonnées non chargées.');
  }

  const prevPaused = video.paused;
  const prevTime = video.currentTime;
  video.pause();

  const safeCount = Math.max(2, Math.min(12, count));
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = 96;
  diffCanvas.height = 54;
  const diffCtx = diffCanvas.getContext('2d', { willReadFrequently: true });
  let prevGray: Uint8Array | null = null;

  const frames: ExtractedFrame[] = [];
  for (let i = 0; i < safeCount; i++) {
    const ratio = safeCount === 1 ? 0 : i / (safeCount - 1);
    const targetTime = Math.min(Math.max(0, ratio * (duration - 0.05)), duration);
    await seekVideoTo(video, targetTime);

    let motionScore = 0;
    if (diffCtx) {
      diffCtx.drawImage(video, 0, 0, 96, 54);
      const data = diffCtx.getImageData(0, 0, 96, 54).data;
      const gray = new Uint8Array(96 * 54);
      let sumDiff = 0;
      for (let p = 0; p < gray.length; p++) {
        const lum = (data[p * 4] * 77 + data[p * 4 + 1] * 150 + data[p * 4 + 2] * 29) >> 8;
        gray[p] = lum;
        if (prevGray) sumDiff += Math.abs(lum - prevGray[p]);
      }
      if (prevGray) {
        motionScore = Math.min(100, Math.round((sumDiff / (gray.length * 42)) * 100));
      }
      prevGray = gray;
    }

    const frame = captureVideoFrame(video, `KF #${i + 1} · ${formatTime(targetTime)}`);
    frame.motionScore = motionScore;
    frames.push(frame);
    onProgress?.(i + 1, safeCount);
  }

  // Restore user playback cursor
  await seekVideoTo(video, prevTime);
  if (!prevPaused) {
    video.play().catch(() => {});
  }
  return frames;
}

function seekVideoTo(video: HTMLVideoElement, timeSec: number): Promise<void> {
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

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00.0';
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Impossible de lire le fichier.'));
    reader.readAsDataURL(file);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Impossible de décoder l’image.'));
    img.src = src;
  });
}

export function stripDataUrlPrefix(dataUrl: string): string {
  const idx = dataUrl.indexOf(',');
  return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
}
