import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Info, X } from 'lucide-react';
import type { CreatorCharacter } from '../config/creatorVideos';
import { SHARED_INTRO_VIDEO, type VideoSource } from '../config/creatorVideos';

interface CreatorVideoOverlayProps {
  character: CreatorCharacter;
  source: VideoSource;
  onClose: () => void;
}

const THEME: Record<
  CreatorCharacter,
  { badge: string; bar: string; progress: string; label: string; codeVar: string; poster: string }
> = {
  ironman: {
    badge: 'border-red-300/50 bg-red-950/80 text-red-100',
    bar: 'border-red-400/40',
    progress: 'from-red-400 via-amber-300 to-cyan-300',
    label: 'Iron Man — 1111',
    codeVar: 'VITE_VIDEO_IRONMAN_1111_URL',
    poster: '/images/creator-ironman-1111-poster.jpg',
  },
  doom: {
    badge: 'border-emerald-300/50 bg-emerald-950/80 text-emerald-100',
    bar: 'border-emerald-400/40',
    progress: 'from-emerald-400 via-teal-300 to-emerald-200',
    label: 'Dr. Doom — 2222',
    codeVar: 'VITE_VIDEO_DOOM_2222_URL',
    poster: '/images/creator-doom-2222-poster.jpg',
  },
};

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const CreatorVideoOverlay: React.FC<CreatorVideoOverlayProps> = ({ character, source, onClose }) => {
  const theme = THEME[character];
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  // Source effective : bascule sur la cinématique partagée MMM si l'URL configurée échoue (404 / CORS).
  const [effectiveUrl, setEffectiveUrl] = useState(source.type === 'direct' ? source.url : '');
  const isSharedFallback = effectiveUrl === SHARED_INTRO_VIDEO;

  useEffect(() => {
    setEffectiveUrl(source.type === 'direct' ? source.url : '');
  }, [source]);

  const handleDirectError = () => {
    if (effectiveUrl !== SHARED_INTRO_VIDEO) setEffectiveUrl(SHARED_INTRO_VIDEO);
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => undefined);
    else v.pause();
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    const next = !v.muted;
    v.muted = next;
    setMuted(next);
  };

  const handleTimeUpdate = () => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
    setProgress(v.currentTime / v.duration);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration)) return;
    const ratio = Number(e.target.value) / 100;
    v.currentTime = ratio * v.duration;
    setProgress(ratio);
  };

  // Body scroll lock + Escape + (espace = play/pause pour les vidéos directes)
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === ' ' && source.type === 'direct') {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose, source.type]);

  return (
    <div
      className="fixed inset-0 z-[120] flex flex-col bg-black/92 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`Lecteur vidéo ${theme.label}`}
    >
      <div className={`flex items-center justify-between gap-3 border-b ${theme.bar} bg-black/40 px-4 py-3`}>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-3 py-1.5 text-xs text-white/85 backdrop-blur transition hover:border-white/50 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Retour à la carte
        </button>
        <span className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] ${theme.badge}`}>
          {theme.label}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer le lecteur"
          className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-3 py-1.5 text-xs text-white/85 backdrop-blur transition hover:border-white/50 hover:text-white"
        >
          <X className="h-4 w-4" /> Fermer
        </button>
      </div>

      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-4 sm:p-8">
        {source.type === 'none' && (
          <div className="max-w-md rounded-2xl border border-white/15 bg-white/5 px-6 py-8 text-center">
            <p className="text-sm font-semibold text-white/90">
              Vidéo {character === 'ironman' ? '1111' : '2222'} à configurer
            </p>
            <p className="mt-2 text-xs leading-6 text-white/60">
              Renseignez la variable d'environnement{' '}
              <code className="rounded bg-black/40 px-1.5 py-0.5 text-[11px] text-amber-200">{theme.codeVar}</code>{' '}
              (.env local ou Vercel) avec le lien Google Drive ou le .mp4 direct, puis relancez le déploiement.
            </p>
          </div>
        )}

        {source.type === 'direct' && effectiveUrl && (
          <video
            ref={videoRef}
            className="max-h-full w-auto max-w-full rounded-xl bg-black"
            src={effectiveUrl}
            poster={theme.poster}
            muted={muted}
            playsInline
            controls={false}
            onClick={togglePlay}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onTimeUpdate={handleTimeUpdate}
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
            onError={handleDirectError}
            onEnded={onClose}
          />
        )}

        {source.type === 'drive' && (
          <iframe
            title={`Vidéo ${theme.label}`}
            src={source.embedUrl}
            className="h-full w-full rounded-xl border-0"
            allow="autoplay; fullscreen"
            allowFullScreen
          />
        )}
      </div>

      {source.type === 'direct' && isSharedFallback && (
        <div className={`flex items-center gap-2 border-t ${theme.bar} bg-black/30 px-4 py-2 text-[11px] text-white/55`}>
          <Info className="h-3.5 w-3.5 shrink-0" />
          Cinématique partagée (MMM). Configurez <code className="rounded bg-black/40 px-1 text-amber-200">{theme.codeVar}</code> pour la vidéo dédiée 1111 / 2222.
        </div>
      )}

      {source.type === 'direct' && (
        <div className={`flex items-center gap-3 border-t ${theme.bar} bg-black/40 px-4 py-3`}>
          <button
            type="button"
            onClick={togglePlay}
            className="rounded-full border border-white/20 bg-white/5 px-3 py-1.5 text-xs text-white/85 hover:text-white"
            aria-label={playing ? 'Pause' : 'Lecture'}
          >
            {playing ? 'Pause' : 'Lecture'}
          </button>
          <button
            type="button"
            onClick={toggleMute}
            className="rounded-full border border-white/20 bg-white/5 px-3 py-1.5 text-xs text-white/85 hover:text-white"
            aria-label={muted ? 'Activer le son' : 'Couper le son'}
          >
            {muted ? 'Son muet' : 'Son activé'}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(progress * 100)}
            onChange={handleSeek}
            aria-label="Progression de la vidéo"
            className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-white/15 accent-amber-300"
          />
          <span className="font-mono text-[10px] tabular-nums text-white/55">{formatTime(progress * duration)}</span>
        </div>
      )}
    </div>
  );
};
