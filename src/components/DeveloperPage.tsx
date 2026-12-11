import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';

interface DeveloperPageProps {
  onClose: () => void;
}

const INTRO_DURATION_MS = 3000;

export const DeveloperPage: React.FC<DeveloperPageProps> = ({ onClose }) => {
  const [showIntro, setShowIntro] = useState(() =>
    typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!showIntro) return;
    const timer = window.setTimeout(() => setShowIntro(false), INTRO_DURATION_MS);
    const video = videoRef.current;
    if (video) {
      video.currentTime = 0;
      void video.play().catch(() => setShowIntro(false));
    }
    return () => window.clearTimeout(timer);
  }, [showIntro]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <section
      className="fixed inset-0 z-[100] overflow-y-auto bg-[#050608] text-white"
      aria-label="Qui a développé ce site ?"
    >
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/images/developer-doom-background.png')" }}
        aria-hidden="true"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-black/45 to-black/85" aria-hidden="true" />

      <button
        type="button"
        onClick={onClose}
        className="absolute right-5 top-5 z-20 inline-flex items-center gap-2 rounded-full border border-white/25 bg-black/55 px-4 py-2 text-sm text-white backdrop-blur transition hover:bg-black/80 focus:outline-none focus:ring-2 focus:ring-amber-300"
        aria-label="Fermer la page développeur"
      >
        <X className="h-4 w-4" /> Fermer
      </button>

      <main className="relative z-10 flex min-h-full items-center justify-center px-6 py-24 text-center">
        <div className="max-w-3xl">
          <p className="mb-4 font-mono text-xs uppercase tracking-[0.45em] text-amber-300 sm:text-sm">SI-STUDIO · CINEMATICS</p>
          <h1 className="text-4xl font-black tracking-tight drop-shadow-[0_4px_24px_rgba(0,0,0,0.9)] sm:text-6xl md:text-7xl">
            Qui a développé ce site ?
          </h1>
          <div className="mx-auto my-7 h-px w-24 bg-gradient-to-r from-transparent via-amber-300 to-transparent" />
          <p className="text-2xl font-semibold text-amber-100 drop-shadow-lg sm:text-3xl">Ryad Yazidi</p>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-slate-100/90 drop-shadow-md sm:text-lg">
            SI-STUDIO, un espace dédié à la conception cinématique et à l’ingénierie système.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="mt-9 inline-flex items-center gap-2 rounded-full border border-amber-300/50 bg-black/45 px-5 py-2.5 text-sm font-medium text-amber-100 backdrop-blur transition hover:bg-amber-300/15 focus:outline-none focus:ring-2 focus:ring-amber-300"
          >
            <ArrowLeft className="h-4 w-4" /> Retour au site
          </button>
        </div>
      </main>

      {showIntro && (
        <div className="fixed inset-0 z-30 bg-black" role="status" aria-label="Introducton Dr Doom">
          <video
            ref={videoRef}
            className="h-full w-full object-cover"
            src="/videos/dr-doom-arrival.mp4"
            autoPlay
            muted
            playsInline
            preload="auto"
            onEnded={() => setShowIntro(false)}
            onError={() => setShowIntro(false)}
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => setShowIntro(false)}
            className="absolute bottom-6 right-6 rounded-full border border-white/30 bg-black/60 px-4 py-2 text-sm text-white backdrop-blur hover:bg-black/80"
          >
            Passer l’intro
          </button>
        </div>
      )}
    </section>
  );
};
