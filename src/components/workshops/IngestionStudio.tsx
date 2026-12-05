import React, { useState, useRef } from 'react';
import {
  UploadCloud,
  Image as ImageIcon,
  FileText,
  Film,
  Sparkles,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Camera,
  Wand2,
  Grid,
  ZoomIn,
  ZoomOut,
  Trash2,
  CheckSquare,
  Square,
  Crosshair,
  FlaskConical,
  Loader2,
  FolderOpen,
  KeyRound,
  ArrowRight,
  Flame,
} from 'lucide-react';
import type {
  ExtractedFrame,
  ImageAnnotation,
  IngestedPayload,
  MotionAnalysisSummary,
  PipelineProgress,
  TrackedPointSeries,
} from '../../types/mecha';
import {
  captureVideoFrame,
  extractSmartVideoKeyframes,
  formatFileSize,
  formatTime,
  processImageFile,
  processPdfFile,
} from '../../engine/mediaPipeline';
import {
  analyzeVideoMotionAndExtract,
  EVENT_TAG_LABELS,
  generateSyntheticSliderCrankSequence,
} from '../../engine/videoTracker';
import { VideoMotionTrackerLab } from '../lab/VideoMotionTrackerLab';
import { DEMO_SYSTEMS } from '../../data/demoSystems';

interface IngestionStudioProps {
  hasApiKey: boolean;
  progress: PipelineProgress;
  activeProjectId: string;
  onRunPipeline: (payload: IngestedPayload) => Promise<void>;
  onSelectDemo: (demoId: string) => void;
  onImportMechaJson: (file: File) => Promise<void>;
  onOpenApiModal: () => void;
  onGoToKinematics: () => void;
}

const ANN_COLORS = ['#00F5D4', '#F59E0B', '#F43F5E', '#A78BFA', '#10B981'];

export const IngestionStudio: React.FC<IngestionStudioProps> = ({
  hasApiKey,
  progress,
  activeProjectId,
  onRunPipeline,
  onSelectDemo,
  onImportMechaJson,
  onOpenApiModal,
  onGoToKinematics,
}) => {
  const [kind, setKind] = useState<'image' | 'pdf' | 'video' | null>(null);
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [frames, setFrames] = useState<ExtractedFrame[]>([]);
  const [extractedText, setExtractedText] = useState('');
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [processingMsg, setProcessingMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // Image studio controls
  const [imgZoom, setImgZoom] = useState(1);
  const [showGrid, setShowGrid] = useState(true);
  const [annotateMode, setAnnotateMode] = useState(false);
  const [annotations, setAnnotations] = useState<ImageAnnotation[]>([]);
  const [draftBox, setDraftBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [pendingLabel, setPendingLabel] = useState('Liaison / Zone clé');
  const imgContainerRef = useRef<HTMLDivElement>(null);

  // Video studio controls
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoTime, setVideoTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [autoKfCount, setAutoKfCount] = useState(6);
  const [videoTab, setVideoTab] = useState<'standard' | 'lab'>('standard');
  const [trackedSeries, setTrackedSeries] = useState<TrackedPointSeries[]>([]);
  const [motionSummary, setMotionSummary] = useState<MotionAnalysisSummary | null>(null);
  const [scaleMmPerWidthPct, setScaleMmPerWidthPct] = useState<number | undefined>(2.2);
  const videoRef = useRef<HTMLVideoElement>(null);

  // PDF text preview toggle
  const [showPdfText, setShowPdfText] = useState(false);

  // Extra prompt context
  const [contextPrompt, setContextPrompt] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const resetMedia = () => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setKind(null);
    setFileName('');
    setFileSize(0);
    setFrames([]);
    setExtractedText('');
    setPdfPageCount(0);
    setAnnotations([]);
    setVideoUrl(null);
    setVideoTime(0);
    setVideoDuration(0);
    setVideoTab('standard');
    setTrackedSeries([]);
    setMotionSummary(null);
    setErrorMsg(null);
    setProcessingMsg(null);
  };

  const handleLoadSyntheticSequence = () => {
    resetMedia();
    setProcessingMsg('Génération de 8 keyframes synthétiques (Bielle-Manivelle)…');
    try {
      const { frames: synthFrames, summary } = generateSyntheticSliderCrankSequence();
      setKind('video');
      setFileName('sequence_labo_bielle_manivelle.synth');
      setFileSize(synthFrames.reduce((a, f) => a + f.dataUrl.length, 0));
      setFrames(synthFrames);
      setMotionSummary(summary);
      setVideoTab('lab');
      setScaleMmPerWidthPct(2.1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur génération séquence labo.');
    } finally {
      setProcessingMsg(null);
    }
  };

  const handleRunMotionScan = async () => {
    const v = videoRef.current;
    if (!v) return;
    setErrorMsg(null);
    setProcessingMsg('Analyse flux optique / frame-differencing & heatmap…');
    try {
      const { summary, frames: smartFrames } = await analyzeVideoMotionAndExtract(
        v,
        Math.max(4, autoKfCount),
        {
          scanSamples: 22,
          onProgress: (pct, label) => setProcessingMsg(`${label} (${pct}%)`),
        }
      );
      setMotionSummary(summary);
      setFrames(smartFrames);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Échec scan mouvement vidéo.');
    } finally {
      setProcessingMsg(null);
    }
  };

  const handleFile = async (file: File) => {
    setErrorMsg(null);
    if (file.name.endsWith('.mecha.json') || file.name.endsWith('.json')) {
      try {
        await onImportMechaJson(file);
      } catch (e) {
        setErrorMsg(e instanceof Error ? e.message : 'Erreur import JSON.');
      }
      return;
    }

    resetMedia();
    setFileName(file.name);
    setFileSize(file.size);

    try {
      if (file.type.startsWith('image/')) {
        setProcessingMsg('Décodage haute résolution de l’image…');
        const frame = await processImageFile(file);
        setKind('image');
        setFrames([frame]);
        setImgZoom(1);
      } else if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        setKind('pdf');
        setProcessingMsg('Initialisation du moteur pdf.js…');
        const res = await processPdfFile(file, {
          maxPages: 24,
          renderScale: 1.4,
          onProgress: (p, tot) =>
            setProcessingMsg(`Extraction texte & rendu HD : page ${p} / ${tot}…`),
        });
        setPdfPageCount(res.pageCount);
        setFrames(res.frames);
        setExtractedText(res.fullText);
      } else if (file.type.startsWith('video/')) {
        setKind('video');
        const url = URL.createObjectURL(file);
        setVideoUrl(url);
      } else {
        setErrorMsg(
          'Format non supporté. Importez une image (PNG/JPG/WEBP), un dossier PDF, une vidéo (MP4/WEBM/MOV) ou un projet .mecha.json.'
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors du traitement du fichier.');
    } finally {
      setProcessingMsg(null);
    }
  };

  /* --- Image ROI box annotation drawing --- */
  const getRelPct = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = imgContainerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)),
    };
  };

  const handleImgPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!annotateMode) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getRelPct(e);
    setDraftBox({ x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y });
  };

  const handleImgPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draftBox) return;
    const pt = getRelPct(e);
    setDraftBox({ ...draftBox, x1: pt.x, y1: pt.y });
  };

  const handleImgPointerUp = () => {
    if (!draftBox) return;
    const xPct = Math.min(draftBox.x0, draftBox.x1);
    const yPct = Math.min(draftBox.y0, draftBox.y1);
    const wPct = Math.abs(draftBox.x1 - draftBox.x0);
    const hPct = Math.abs(draftBox.y1 - draftBox.y0);
    setDraftBox(null);
    if (wPct < 2 || hPct < 2) return;
    const label = pendingLabel.trim() || `Zone ${annotations.length + 1}`;
    setAnnotations((prev) => [
      ...prev,
      {
        id: `ann-${Date.now()}`,
        xPct,
        yPct,
        wPct,
        hPct,
        label,
        color: ANN_COLORS[prev.length % ANN_COLORS.length],
      },
    ]);
  };

  /* --- Video helpers --- */
  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
      setVideoPlaying(true);
    } else {
      v.pause();
      setVideoPlaying(false);
    }
  };

  const stepFrame = (delta: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.pause();
    setVideoPlaying(false);
    const nextT = Math.max(0, Math.min(v.duration || 0, v.currentTime + delta / 30));
    v.currentTime = nextT;
    setVideoTime(nextT);
  };

  const handleCaptureNow = () => {
    const v = videoRef.current;
    if (!v) return;
    const frame = captureVideoFrame(v, `Manuel · ${formatTime(v.currentTime)}`);
    setFrames((prev) => [...prev, frame]);
  };

  const handleAutoKeyframes = async () => {
    const v = videoRef.current;
    if (!v) return;
    setErrorMsg(null);
    try {
      setProcessingMsg(`Extraction intelligente de ${autoKfCount} keyframes…`);
      const kfs = await extractSmartVideoKeyframes(v, autoKfCount, (i, tot) =>
        setProcessingMsg(`Analyse mouvement & capture keyframe ${i} / ${tot}…`)
      );
      setFrames(kfs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Échec extraction keyframes.');
    } finally {
      setProcessingMsg(null);
    }
  };

  const toggleFrameSelect = (id: string) => {
    setFrames((prev) => prev.map((f) => (f.id === id ? { ...f, selected: !f.selected } : f)));
  };

  const removeFrame = (id: string) => {
    setFrames((prev) => prev.filter((f) => f.id !== id));
  };

  const selectedCount = frames.filter((f) => f.selected).length;

  const launchAnalysis = async () => {
    if (!kind) return;
    if (!hasApiKey) {
      onOpenApiModal();
      return;
    }
    if (kind === 'video' && selectedCount === 0 && videoRef.current) {
      // Automatically extract 4 keyframes if user clicked Launch right away
      const kfs = await extractSmartVideoKeyframes(videoRef.current, 4);
      setFrames(kfs);
      await onRunPipeline({
        kind,
        fileName,
        fileSizeBytes: fileSize,
        frames: kfs,
        extractedText,
        annotations,
        userContextPrompt: contextPrompt,
        trackedSeries: trackedSeries.length > 0 ? trackedSeries : undefined,
        motionSummary: motionSummary ?? undefined,
        scaleMmPerWidthPct,
      });
      return;
    }
    await onRunPipeline({
      kind,
      fileName,
      fileSizeBytes: fileSize,
      frames,
      extractedText,
      annotations,
      userContextPrompt: contextPrompt,
      trackedSeries: trackedSeries.length > 0 ? trackedSeries : undefined,
      motionSummary: motionSummary ?? undefined,
      scaleMmPerWidthPct,
    });
  };

  return (
    <div className="h-full overflow-y-auto hud-grid-bg p-4 lg:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Hero Strip */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.2em] text-[#00F5D4] bg-[#00F5D4]/10 border border-[#00F5D4]/30 px-2.5 py-1 rounded-full mb-2">
              <Sparkles className="w-3 h-3" />
              Atelier 00 // Studio d’Ingestion Multimodale
            </div>
            <h1 className="font-display font-bold text-2xl lg:text-3xl text-white tracking-tight">
              Reconstruire un mécanisme depuis vos fichiers
            </h1>
            <p className="text-sm text-slate-400 mt-1 max-w-2xl">
              Importez une <strong className="text-slate-200">photo / plan CAO</strong>, un{' '}
              <strong className="text-slate-200">dossier technique PDF</strong> ou une{' '}
              <strong className="text-slate-200">vidéo en mouvement</strong>. Le traitement est 100 % côté navigateur avant orchestration Gemini 4-agents.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => jsonInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#00F5D4]" />
              Charger .mecha.json
            </button>
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json,.mecha.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {/* Main Dropzone or Active Media Workbench */}
        {!kind ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleFile(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`relative rounded-2xl border-2 border-dashed p-8 lg:p-12 text-center transition-all cursor-pointer overflow-hidden ${
              dragOver
                ? 'border-[#00F5D4] bg-[#00F5D4]/10 scale-[1.005]'
                : 'border-slate-700/90 bg-[#0B1120]/75 hover:border-[#00F5D4]/55 hover:bg-[#0B1120]/95'
            }`}
          >
            <div className="w-14 h-14 rounded-2xl bg-[#00F5D4]/12 border border-[#00F5D4]/40 flex items-center justify-center mx-auto mb-4 shadow-[0_0_24px_-6px_rgba(0,245,212,0.5)]">
              <UploadCloud className="w-7 h-7 text-[#00F5D4]" />
            </div>
            <h2 className="font-display font-bold text-lg text-white">
              Déposez un fichier mécanique ici ou cliquez pour parcourir
            </h2>
            <p className="text-xs text-slate-400 mt-1.5">
              Rendu local Canvas 2D · Extraction texte PDF.js · Échantillonnage intelligent de keyframes vidéo
            </p>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl mx-auto text-left">
              {[
                {
                  Icon: ImageIcon,
                  title: 'Image / Plan 2D',
                  desc: 'PNG, JPG, WEBP · Zoom, grille & annotations ROI',
                  color: 'text-[#00F5D4]',
                },
                {
                  Icon: FileText,
                  title: 'Dossier PDF',
                  desc: 'pdf.js · Texte + pages HD sélectionnables',
                  color: 'text-amber-400',
                },
                {
                  Icon: Film,
                  title: 'Vidéo Mouvement',
                  desc: 'MP4, WEBM · Keyframes + Heatmap & Tracker 2D (Labo)',
                  color: 'text-rose-400',
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="p-3 rounded-xl bg-[#060A12]/80 border border-slate-800 flex items-start gap-2.5"
                >
                  <item.Icon className={`w-4.5 h-4.5 ${item.color} shrink-0 mt-0.5`} />
                  <div>
                    <div className="text-xs font-semibold text-slate-100">{item.title}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">{item.desc}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 flex justify-center">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleLoadSyntheticSequence();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-500/12 hover:bg-rose-500/22 border border-rose-400/40 text-rose-200 text-[11px] font-mono font-semibold cursor-pointer transition-colors"
              >
                <Flame className="w-3.5 h-3.5 text-amber-400" />
                Essayer le Labo Vidéo (Heatmap + Tracker 2D) sur séquence synthétique
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf,.pdf,video/*,.json,.mecha.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = '';
              }}
            />
          </div>
        ) : (
          <div className="rounded-2xl glass-panel-cyan overflow-hidden">
            {/* Loaded Media Header */}
            <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-[#060A12]/80">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="px-2 py-0.5 rounded bg-[#00F5D4]/15 border border-[#00F5D4]/40 text-[#00F5D4] font-mono text-[10px] font-bold uppercase">
                  {kind}
                </span>
                <span className="text-sm font-semibold text-white truncate">{fileName}</span>
                <span className="text-xs font-mono text-slate-400 shrink-0">
                  ({formatFileSize(fileSize)})
                </span>
              </div>
              <button
                onClick={resetMedia}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-xs text-slate-300 hover:text-rose-200 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Changer de fichier
              </button>
            </div>

            {processingMsg && (
              <div className="px-4 py-2.5 bg-[#00F5D4]/10 border-b border-[#00F5D4]/30 flex items-center gap-2 text-xs font-mono text-[#00F5D4]">
                <Loader2 className="w-4 h-4 animate-spin" />
                {processingMsg}
              </div>
            )}

            {/* 1. IMAGE WORKBENCH */}
            {kind === 'image' && frames[0] && (
              <div className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() => setImgZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                      className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
                      title="Dézoomer"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-xs font-mono text-slate-300 px-1.5">
                      {Math.round(imgZoom * 100)}%
                    </span>
                    <button
                      onClick={() => setImgZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                      className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
                      title="Zoomer"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setShowGrid((g) => !g)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono cursor-pointer ${
                        showGrid
                          ? 'bg-[#00F5D4]/15 border-[#00F5D4]/45 text-[#00F5D4]'
                          : 'bg-slate-900 border-slate-700 text-slate-400'
                      }`}
                    >
                      <Grid className="w-3.5 h-3.5" />
                      Grille
                    </button>
                    <button
                      onClick={() => setAnnotateMode((a) => !a)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono cursor-pointer ${
                        annotateMode
                          ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                          : 'bg-slate-900 border-slate-700 text-slate-300'
                      }`}
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      {annotateMode ? 'Dessiner ROI (actif)' : 'Annoter zone'}
                    </button>
                  </div>

                  {annotateMode && (
                    <input
                      type="text"
                      value={pendingLabel}
                      onChange={(e) => setPendingLabel(e.target.value)}
                      placeholder="Nom de la zone à tracer…"
                      className="px-2.5 py-1 rounded-lg bg-[#060A12] border border-amber-400/50 text-xs font-mono text-amber-200 focus:outline-none"
                    />
                  )}
                </div>

                <div className="relative overflow-auto max-h-[420px] rounded-xl bg-[#050810] border border-slate-800 flex items-center justify-center p-2">
                  <div
                    ref={imgContainerRef}
                    onPointerDown={handleImgPointerDown}
                    onPointerMove={handleImgPointerMove}
                    onPointerUp={handleImgPointerUp}
                    className={`relative inline-block select-none ${
                      annotateMode ? 'cursor-crosshair' : 'cursor-default'
                    }`}
                    style={{ width: `${imgZoom * 100}%`, maxWidth: `${imgZoom * 760}px` }}
                  >
                    <img
                      src={frames[0].dataUrl}
                      alt={fileName}
                      draggable={false}
                      className="w-full h-auto block rounded-lg"
                    />
                    {showGrid && (
                      <div
                        className="absolute inset-0 pointer-events-none rounded-lg"
                        style={{
                          backgroundImage:
                            'linear-gradient(to right, rgba(0,245,212,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,245,212,0.2) 1px, transparent 1px)',
                          backgroundSize: '40px 40px',
                        }}
                      />
                    )}
                    {annotations.map((ann, i) => (
                      <div
                        key={ann.id}
                        className="absolute border-2 pointer-events-none"
                        style={{
                          left: `${ann.xPct}%`,
                          top: `${ann.yPct}%`,
                          width: `${ann.wPct}%`,
                          height: `${ann.hPct}%`,
                          borderColor: ann.color,
                          backgroundColor: `${ann.color}18`,
                        }}
                      >
                        <span
                          className="absolute -top-5 left-0 px-1.5 py-0.5 text-[10px] font-mono font-bold rounded bg-[#070B14]/90 whitespace-nowrap"
                          style={{ color: ann.color }}
                        >
                          #{i + 1} {ann.label}
                        </span>
                      </div>
                    ))}
                    {draftBox && (
                      <div
                        className="absolute border-2 border-dashed border-amber-400 bg-amber-400/15 pointer-events-none"
                        style={{
                          left: `${Math.min(draftBox.x0, draftBox.x1)}%`,
                          top: `${Math.min(draftBox.y0, draftBox.y1)}%`,
                          width: `${Math.abs(draftBox.x1 - draftBox.x0)}%`,
                          height: `${Math.abs(draftBox.y1 - draftBox.y0)}%`,
                        }}
                      />
                    )}
                  </div>
                </div>

                {annotations.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {annotations.map((ann, i) => (
                      <span
                        key={ann.id}
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-900 border text-[11px] font-mono"
                        style={{ borderColor: ann.color, color: ann.color }}
                      >
                        #{i + 1} {ann.label}
                        <button
                          onClick={() => setAnnotations((prev) => prev.filter((a) => a.id !== ann.id))}
                          className="text-slate-400 hover:text-white cursor-pointer"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 2. PDF WORKBENCH */}
            {kind === 'pdf' && (
              <div className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-mono text-slate-300">
                    <span className="text-[#00F5D4] font-bold">{selectedCount}</span> /{' '}
                    {frames.length} page(s) sélectionnée(s)
                    {pdfPageCount > frames.length && (
                      <span className="text-slate-500"> (sur {pdfPageCount} au total, max 8 envoyées)</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() =>
                        setFrames((prev) => prev.map((f, i) => ({ ...f, selected: i < 8 })))
                      }
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-slate-200 cursor-pointer"
                    >
                      8 premières
                    </button>
                    <button
                      onClick={() =>
                        setFrames((prev) => prev.map((f) => ({ ...f, selected: false })))
                      }
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-slate-400 cursor-pointer"
                    >
                      Aucune
                    </button>
                    <button
                      onClick={() => setShowPdfText((v) => !v)}
                      className="px-2.5 py-1 rounded bg-[#00F5D4]/12 border border-[#00F5D4]/35 text-[11px] font-mono text-[#00F5D4] cursor-pointer"
                    >
                      {showPdfText ? 'Masquer texte' : `Texte extrait (${extractedText.length} car.)`}
                    </button>
                  </div>
                </div>

                {showPdfText && (
                  <pre className="max-h-40 overflow-y-auto p-3 rounded-xl bg-[#050810] border border-slate-800 text-[11px] font-mono text-slate-300 whitespace-pre-wrap">
                    {extractedText || 'Aucun texte sélectionnable détecté (PDF scanné : Gemini lira les rendus HD).'}
                  </pre>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
                  {frames.map((f) => (
                    <button
                      key={f.id}
                      onClick={() => toggleFrameSelect(f.id)}
                      className={`group relative rounded-xl overflow-hidden border text-left transition-all cursor-pointer ${
                        f.selected
                          ? 'border-[#00F5D4] ring-1 ring-[#00F5D4]/50 bg-[#00F5D4]/10'
                          : 'border-slate-800 opacity-55 hover:opacity-90 bg-slate-900'
                      }`}
                    >
                      <img src={f.dataUrl} alt={f.label} className="w-full h-28 object-cover bg-white" />
                      <div className="p-1.5 flex items-center justify-between text-[10px] font-mono">
                        <span className="text-slate-200">{f.label}</span>
                        {f.selected ? (
                          <CheckSquare className="w-3.5 h-3.5 text-[#00F5D4]" />
                        ) : (
                          <Square className="w-3.5 h-3.5 text-slate-500" />
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 3. VIDEO WORKBENCH */}
            {kind === 'video' && (videoUrl || frames.length > 0) && (
              <div className="p-4 space-y-3">
                {/* Progressive-disclosure switcher: Standard vs Avancé / Labo */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-800/80">
                  <div className="inline-flex rounded-lg bg-[#050810] border border-slate-800 p-0.5">
                    {videoUrl && (
                      <button
                        onClick={() => setVideoTab('standard')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-mono font-semibold cursor-pointer ${
                          videoTab === 'standard'
                            ? 'bg-[#00F5D4]/18 text-[#00F5D4]'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Film className="w-3.5 h-3.5" />
                        Lecteur & Keyframes
                      </button>
                    )}
                    <button
                      onClick={() => setVideoTab('lab')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-mono font-semibold cursor-pointer ${
                        videoTab === 'lab' || !videoUrl
                          ? 'bg-rose-500/18 text-rose-200'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Flame className="w-3.5 h-3.5 text-amber-400" />
                      Avancé / Labo (Heatmap & Tracker 2D)
                      {trackedSeries.length > 0 && (
                        <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-[#00F5D4]/20 text-[#00F5D4] text-[9px]">
                          {trackedSeries.length}
                        </span>
                      )}
                    </button>
                  </div>
                  {trackedSeries.some((s) => s.samples.length >= 2) && (
                    <span className="text-[10px] font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                      ✓ Trajectoires 2D injectées dans Gemini Vision
                    </span>
                  )}
                </div>

                {/* Keep <video> mounted when videoUrl exists (hidden in Labo tab so ref stays valid) */}
                {videoUrl && (
                  <div className={videoTab === 'standard' ? 'space-y-3' : 'hidden'}>
                    <div className="rounded-xl overflow-hidden bg-black border border-slate-800">
                      <video
                        ref={videoRef}
                        src={videoUrl}
                        className="w-full max-h-[340px] mx-auto"
                        onLoadedMetadata={(e) => setVideoDuration(e.currentTarget.duration || 0)}
                        onTimeUpdate={(e) => setVideoTime(e.currentTarget.currentTime)}
                        onEnded={() => setVideoPlaying(false)}
                        playsInline
                      />
                    </div>

                {/* Scrubber + Controls */}
                <div className="p-3 rounded-xl bg-[#060A12] border border-slate-800 space-y-2.5">
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-mono text-[#00F5D4] w-16">
                      {formatTime(videoTime)}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={videoDuration || 1}
                      step={0.033}
                      value={videoTime}
                      onChange={(e) => {
                        const t = Number(e.target.value);
                        if (videoRef.current) videoRef.current.currentTime = t;
                        setVideoTime(t);
                      }}
                      className="hud-slider flex-1"
                    />
                    <span className="text-[11px] font-mono text-slate-400 w-16 text-right">
                      {formatTime(videoDuration)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => stepFrame(-1)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                        title="Image précédente (-1/30 s)"
                      >
                        <SkipBack className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={togglePlay}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00F5D4] text-[#070B14] text-xs font-bold cursor-pointer"
                      >
                        {videoPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        {videoPlaying ? 'Pause' : 'Lecture'}
                      </button>
                      <button
                        onClick={() => stepFrame(1)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                        title="Image suivante (+1/30 s)"
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                      </button>
                      <select
                        value={playbackRate}
                        onChange={(e) => {
                          const r = Number(e.target.value);
                          setPlaybackRate(r);
                          if (videoRef.current) videoRef.current.playbackRate = r;
                        }}
                        className="ml-1 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-mono text-slate-200"
                      >
                        {[0.25, 0.5, 1, 1.5, 2].map((r) => (
                          <option key={r} value={r}>
                            {r}x
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={handleCaptureNow}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 text-xs font-medium cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        Capturer cet instant clé
                      </button>
                      <div className="inline-flex items-center gap-1 bg-slate-900 border border-slate-700 rounded-lg p-0.5">
                        <select
                          value={autoKfCount}
                          onChange={(e) => setAutoKfCount(Number(e.target.value))}
                          className="bg-transparent px-1.5 text-[11px] font-mono text-slate-200 focus:outline-none"
                        >
                          <option value={4}>4 KF</option>
                          <option value={6}>6 KF</option>
                          <option value={8}>8 KF</option>
                        </select>
                        <button
                          onClick={handleAutoKeyframes}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#00F5D4]/15 hover:bg-[#00F5D4]/25 text-[#00F5D4] text-[11px] font-mono font-semibold cursor-pointer"
                        >
                          <Wand2 className="w-3 h-3" />
                          Auto-extraire
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Keyframe strip */}
                {frames.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
                    {frames.map((f) => (
                      <div
                        key={f.id}
                        className={`relative rounded-lg overflow-hidden border ${
                          f.selected ? 'border-[#00F5D4]' : 'border-slate-800 opacity-50'
                        }`}
                      >
                        <img
                          src={f.dataUrl}
                          alt={f.label}
                          onClick={() => toggleFrameSelect(f.id)}
                          className="w-full h-20 object-cover cursor-pointer"
                        />
                        <div className="px-1.5 py-1 bg-[#060A12] flex items-center justify-between text-[9px] font-mono">
                          <span className="truncate text-slate-200">{f.label}</span>
                          <button
                            onClick={() => removeFrame(f.id)}
                            className="text-slate-500 hover:text-rose-400 ml-1 cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                        {typeof f.motionScore === 'number' && f.motionScore > 0 && (
                          <span className="absolute top-1 left-1 px-1 py-0.2 rounded bg-black/75 text-[9px] font-mono text-amber-300">
                            Δ{f.motionScore}%
                          </span>
                        )}
                        {f.eventTag && f.eventTag !== 'sample' && (
                          <span
                            className="absolute top-1 right-1 px-1 py-0.2 rounded text-[8px] font-mono font-bold text-[#070B14]"
                            style={{ backgroundColor: EVENT_TAG_LABELS[f.eventTag].color }}
                            title={EVENT_TAG_LABELS[f.eventTag].label}
                          >
                            {EVENT_TAG_LABELS[f.eventTag].short}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                  </div>
                )}

                {/* Avancé / Labo Video Motion Heatmap & Tracker 2D */}
                {(videoTab === 'lab' || !videoUrl) && (
                  <VideoMotionTrackerLab
                    hasVideoElement={Boolean(videoUrl)}
                    frames={frames}
                    motionSummary={motionSummary}
                    trackedSeries={trackedSeries}
                    scaleMmPerWidthPct={scaleMmPerWidthPct}
                    busyLabel={processingMsg}
                    onChangeTrackedSeries={setTrackedSeries}
                    onChangeScale={setScaleMmPerWidthPct}
                    onRunMotionScan={handleRunMotionScan}
                  />
                )}
              </div>
            )}

            {/* Context prompt + Launch 4-Agent Pipeline */}
            <div className="px-4 py-3.5 border-t border-slate-800 bg-[#060A12]/80 flex flex-col md:flex-row items-stretch md:items-end gap-3">
              <div className="flex-1">
                <label className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block mb-1">
                  Indices mécaniques optionnels pour Gemini (bâti, pas de vis, cotes, cahier des charges…)
                </label>
                <input
                  type="text"
                  value={contextPrompt}
                  onChange={(e) => setContextPrompt(e.target.value)}
                  placeholder="Ex : Le carter gris est fixe (S0), moteur électrique 24V en entrée, course attendue 50 mm…"
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700/80 focus:border-[#00F5D4] focus:outline-none text-xs text-slate-100 placeholder:text-slate-500"
                />
              </div>

              <button
                onClick={launchAnalysis}
                disabled={progress.running || (kind !== 'video' && selectedCount === 0)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#00F5D4] hover:bg-[#22ffe0] disabled:opacity-45 text-[#070B14] font-display font-bold text-xs tracking-wide transition-all glow-cyan cursor-pointer shrink-0"
              >
                {progress.running ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {progress.stepLabel.split('—')[0]} ({progress.pct}%)
                  </>
                ) : hasApiKey ? (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Lancer le Pipeline 4 Agents
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    Configurer clé API Gemini
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/12 border border-rose-500/40 text-xs text-rose-200 font-mono">
            {errorMsg}
          </div>
        )}

        {/* 4-Agent Pipeline Visual Architecture Overview */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { num: '01', name: 'Vision & Extraction', desc: 'Identifie pièces, bâti, actionneurs, capteurs & mouvement sur keyframes.', accent: 'border-sky-500/35 text-sky-300' },
            { num: '02', name: 'Cinématicien ISO', desc: 'Regroupe Sᵢ, liaisons ISO 3952, torseurs & hyperstatisme h = m − Ic + 6γ.', accent: 'border-[#00F5D4]/35 text-[#00F5D4]' },
            { num: '03', name: 'Architecte SysML', desc: 'Modélise req, bdd et ibd (flux MEI) avec traçabilité 100 % cohérente.', accent: 'border-violet-500/35 text-violet-300' },
            { num: '04', name: 'Auditeur Critique', desc: 'Signale les ambiguïtés et recalcule tout sur correction naturelle.', accent: 'border-amber-500/35 text-amber-300' },
          ].map((ag, idx) => {
            const st = progress.steps[idx]?.status;
            return (
              <div
                key={ag.num}
                className={`p-3 rounded-xl glass-panel border transition-all ${
                  st === 'active'
                    ? 'border-[#00F5D4] bg-[#00F5D4]/10'
                    : st === 'done'
                    ? 'border-emerald-500/45 bg-emerald-500/8'
                    : 'border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border ${ag.accent}`}>
                    AGENT {ag.num}
                  </span>
                  {st === 'active' && <Loader2 className="w-3.5 h-3.5 text-[#00F5D4] animate-spin" />}
                  {st === 'done' && <span className="text-[10px] font-mono text-emerald-400">OK ✓</span>}
                </div>
                <div className="text-xs font-semibold text-white">{ag.name}</div>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{ag.desc}</p>
              </div>
            );
          })}
        </div>

        {/* Demo Test Bench Section */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-[#00F5D4]" />
              <h2 className="font-display font-bold text-sm uppercase tracking-wider text-slate-200">
                Banc d’Essai Démo — 3 Systèmes Complets Pré-Chargés
              </h2>
            </div>
            <span className="text-[11px] font-mono text-slate-500">
              100 % fonctionnels sans clé API
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            {DEMO_SYSTEMS.map((demo, i) => {
              const isActive = demo.id === activeProjectId;
              const tags = [
                'h = 0 · Isostatique 3D',
                'h = 4 · 3 Boucles (γ=3)',
                'Willis r = 1/4 · Audit Z',
                'Grashof · h = 0 · Labo 4B',
              ];
              return (
                <div
                  key={demo.id}
                  className={`p-4 rounded-2xl border transition-all flex flex-col justify-between ${
                    isActive
                      ? 'glass-panel-cyan'
                      : 'glass-panel border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[10px] font-mono text-[#00F5D4] bg-[#00F5D4]/10 border border-[#00F5D4]/30 px-2 py-0.5 rounded-full">
                        DÉMO #0{i + 1}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">{tags[i]}</span>
                    </div>
                    <h3 className="font-display font-bold text-sm text-white">{demo.name}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">{demo.subtitle}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5 text-[10px] font-mono text-slate-300">
                      <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800">
                        {demo.solids.length} solides
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800">
                        {demo.joints.length} liaisons ISO
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800">
                        {demo.requirements.length} req
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      onSelectDemo(demo.id);
                      onGoToKinematics();
                    }}
                    className={`mt-4 w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[#00F5D4] text-[#070B14] font-bold'
                        : 'bg-slate-800/90 hover:bg-[#00F5D4]/20 hover:text-[#00F5D4] text-slate-200 border border-slate-700'
                    }`}
                  >
                    {isActive ? 'Ouvrir le simulateur' : 'Charger & Simuler'}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
