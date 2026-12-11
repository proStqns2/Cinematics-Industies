import React, { useEffect, useRef, useState } from 'react';

interface SanctumDoomIntroOverlayProps {
  onFinished: () => void;
  replayKey?: number;
}

export const SanctumDoomIntroOverlay: React.FC<SanctumDoomIntroOverlayProps> = ({
  onFinished,
  replayKey = 0,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [fading, setFading] = useState(false);

  const finish = () => {
    if (fading) return;
    setFading(true);
    const video = videoRef.current;
    if (video) video.pause();
    window.setTimeout(onFinished, 650);
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let stopped = false;
    setFading(false);
    setMuted(true);

    const start = () => {
      if (stopped) return;
      try {
        if (Number.isFinite(video.duration) && video.duration > 1.45) {
          video.currentTime = 1.45;
        } else {
          video.currentTime = 0;
        }
        void video.play().catch(() => undefined);
      } catch {
        // The skip control remains available if browser media policy rejects playback.
      }
    };

    const tick = () => {
      if (stopped || !Number.isFinite(video.duration)) return;
      if (video.currentTime >= Math.min(video.duration - 0.2, 8.6)) finish();
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish();
    };

    video.addEventListener('loadedmetadata', start);
    video.addEventListener('timeupdate', tick);
    window.addEventListener('keydown', handleEscape);
    if (video.readyState >= 1) start();

    return () => {
      stopped = true;
      video.removeEventListener('loadedmetadata', start);
      video.removeEventListener('timeupdate', tick);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [replayKey]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (videoRef.current) videoRef.current.muted = next;
  };

  return (
    <div
      role="dialog"
      aria-label="Cinématique d'entrée SI-Spark"
      className={`fixed inset-0 z-[9999] overflow-hidden select-none bg-[#030806] transition-all duration-[650ms] ${
        fading ? 'pointer-events-none opacity-0 scale-[1.03]' : 'opacity-100'
      }`}
    >
      <video
        ref={videoRef}
        src="/assets/doom-descent.mp4"
        muted={muted}
        playsInline
        autoPlay
        preload="auto"
        className="h-full w-full object-cover scale-[1.16] -translate-y-[3.5%] contrast-[1.12] saturate-[1.18] brightness-[0.95]"
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 38% 35%, transparent 32%, rgba(3,8,6,0.72) 72%, #030806 96%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(to top, #030806 0%, rgba(3,8,6,0.92) 18%, transparent 42%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(16,185,129,.75) 0, rgba(16,185,129,.75) 1px, transparent 1px, transparent 4px)',
        }}
      />
      <div className="pointer-events-none absolute left-[3.5%] bottom-[4.5%] font-mono text-[9px] tracking-[0.24em] text-emerald-200/55">
        LATVERIA SANCTUM ENGINE // INITIALISATION DU NOYAU IA...
      </div>
      <div className="pointer-events-none absolute right-[8%] top-[18%] h-40 w-40 rounded-full bg-emerald-400/10 blur-3xl" />
      <div className="absolute bottom-5 right-5 z-[10000] flex items-center gap-2">
        <button
          type="button"
          onClick={toggleMute}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-black/45 px-3 font-mono text-[11px] text-white backdrop-blur-xl"
        >
          <span aria-hidden="true">{muted ? '◉' : '♪'}</span>
          Son {muted ? 'OFF' : 'ON'}
        </button>
        <button
          type="button"
          onClick={finish}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-emerald-300/25 bg-emerald-950/55 px-3 font-mono text-[11px] text-emerald-100 backdrop-blur-xl"
        >
          <span aria-hidden="true">»</span> Passer l&apos;intro [ESC]
        </button>
      </div>
    </div>
  );
};
