import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { DeveloperAtmosphere } from './DeveloperAtmosphere';

interface DeveloperPageProps {
  onClose: () => void;
}

type IntroPhase = 'playing' | 'fading' | 'revealed';
const INTRO_FADE_MS = 720;

function selectIntroVideo() {
  if (typeof window === 'undefined') return '/videos/dr-doom-arrival.mp4';
  const has4kViewport = window.matchMedia('(min-width: 1600px)').matches && window.devicePixelRatio >= 1.75;
  return has4kViewport ? '/videos/dr-doom-arrival-4k.mp4' : '/videos/dr-doom-arrival.mp4';
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const DeveloperPage: React.FC<DeveloperPageProps> = ({ onClose }) => {
  const shouldReduceMotion = useReducedMotion();
  const [introPhase, setIntroPhase] = useState<IntroPhase>(() =>
    prefersReducedMotion() ? 'revealed' : 'playing',
  );
  const videoRef = useRef<HTMLVideoElement>(null);
  const bufferingTimerRef = useRef<number | null>(null);
  const [videoBuffering, setVideoBuffering] = useState(false);
  const [videoSource, setVideoSource] = useState(selectIntroVideo);
  const introIsVisible = introPhase !== 'revealed';

  useEffect(() => {
    if (introPhase !== 'playing') return;
    const video = videoRef.current;
    if (video) {
      void video.play().catch(() => setIntroPhase('fading'));
    }
  }, [introPhase, videoSource]);

  useEffect(() => {
    if (introPhase !== 'fading') return;
    const timer = window.setTimeout(() => setIntroPhase('revealed'), INTRO_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [introPhase]);

  useEffect(() => () => {
    if (bufferingTimerRef.current !== null) window.clearTimeout(bufferingTimerRef.current);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const beginReveal = () => {
    if (bufferingTimerRef.current !== null) {
      window.clearTimeout(bufferingTimerRef.current);
      bufferingTimerRef.current = null;
    }
    setVideoBuffering(false);
    setIntroPhase((phase) => (phase === 'playing' ? 'fading' : phase));
  };
  const handleVideoWaiting = () => {
    setVideoBuffering(true);
    if (bufferingTimerRef.current !== null) window.clearTimeout(bufferingTimerRef.current);
    bufferingTimerRef.current = window.setTimeout(() => {
      bufferingTimerRef.current = null;
      if (videoSource.includes('-4k')) {
        setVideoSource('/videos/dr-doom-arrival.mp4');
        return;
      }
      setVideoBuffering(false);
      beginReveal();
    }, 10000);
  };
  const handleVideoError = () => {
    if (bufferingTimerRef.current !== null) {
      window.clearTimeout(bufferingTimerRef.current);
      bufferingTimerRef.current = null;
    }
    if (videoSource.includes('-4k')) {
      setVideoSource('/videos/dr-doom-arrival.mp4');
      setVideoBuffering(true);
      return;
    }
    beginReveal();
  };
  const handleVideoPlaying = () => {
    setVideoBuffering(false);
    if (bufferingTimerRef.current !== null) {
      window.clearTimeout(bufferingTimerRef.current);
      bufferingTimerRef.current = null;
    }
  };

  return (
    <section
      className="fixed inset-0 z-[100] overflow-y-auto bg-[#050608] text-white"
      aria-label="Qui a développé ce site ?"
    >
      <img
        src="/images/developer-doom-background-4k.webp"
        alt=""
        className="absolute inset-0 z-0 h-full w-full object-cover"
        style={{ objectPosition: 'center 58%', filter: 'brightness(1.48) contrast(1.09) saturate(1.12)' }}
        fetchPriority="high"
        aria-hidden="true"
      />
      <div className="absolute inset-0 z-[1] bg-[linear-gradient(180deg,rgba(3,7,8,0.16)_0%,rgba(3,7,8,0.04)_44%,rgba(2,5,7,0.45)_100%)]" aria-hidden="true" />
      <div className="absolute inset-0 z-[1] bg-[radial-gradient(ellipse_at_52%_52%,transparent_28%,rgba(0,0,0,0.28)_100%)]" aria-hidden="true" />
      {introPhase === 'revealed' && (
        <div className="absolute inset-0 z-[2] mix-blend-screen" aria-hidden="true">
          <DeveloperAtmosphere />
        </div>
      )}

      {introPhase === 'revealed' && (
        <>
          <button
            type="button"
            onClick={onClose}
            className="absolute right-5 top-5 z-20 inline-flex items-center gap-2 rounded-full border border-white/25 bg-[#07100f]/45 px-4 py-2 text-sm text-white/90 shadow-lg shadow-black/20 backdrop-blur-md transition duration-300 hover:border-amber-200/60 hover:bg-[#07100f]/75 focus:outline-none focus:ring-2 focus:ring-amber-300"
            aria-label="Fermer la page développeur"
          >
            <X className="h-4 w-4" strokeWidth={1.6} /> Fermer
          </button>

          <motion.main
            className="relative z-10 flex min-h-screen items-center justify-center px-5 py-24 text-center sm:px-8"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 26, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.9, ease: [0.19, 1, 0.22, 1] }}
          >
            <div className="relative w-full max-w-4xl overflow-hidden rounded-[2rem] border border-white/15 bg-[#06100f]/20 px-6 py-12 shadow-[0_30px_110px_-45px_rgba(0,0,0,0.85)] backdrop-blur-[3px] sm:px-12 sm:py-16">
              <div className="pointer-events-none absolute inset-x-[18%] top-0 h-px bg-gradient-to-r from-transparent via-amber-200/90 to-transparent" aria-hidden="true" />
              <div className="pointer-events-none absolute -left-24 -top-24 h-64 w-64 rounded-full bg-teal-300/10 blur-[90px]" aria-hidden="true" />
              <div className="pointer-events-none absolute -bottom-32 -right-24 h-72 w-72 rounded-full bg-amber-300/10 blur-[100px]" aria-hidden="true" />

              <p className="relative font-mono text-[10px] font-medium uppercase tracking-[0.48em] text-amber-100/80 sm:text-xs">
                SI-STUDIO <span className="mx-2 text-white/35">/</span> CINEMATICS
              </p>
              <h1 className="relative mt-6 text-balance text-4xl font-semibold leading-[1.04] tracking-[-0.045em] text-white [text-shadow:0_4px_35px_rgba(0,0,0,0.85)] sm:mt-8 sm:text-6xl md:text-7xl">
                Qui a développé
                <span className="mt-1 block bg-gradient-to-r from-white via-amber-50 to-amber-200 bg-clip-text text-transparent">ce site&nbsp;?</span>
              </h1>
              <div className="relative mx-auto my-7 flex w-full max-w-xs items-center gap-3 sm:my-9" aria-hidden="true">
                <span className="h-px flex-1 bg-gradient-to-r from-transparent to-amber-100/60" />
                <span className="h-1.5 w-1.5 rotate-45 border border-amber-100/80 shadow-[0_0_16px_rgba(255,196,120,0.8)]" />
                <span className="h-px flex-1 bg-gradient-to-l from-transparent to-amber-100/60" />
              </div>
              <p className="relative text-2xl font-medium tracking-[0.025em] text-amber-50 [text-shadow:0_2px_20px_rgba(0,0,0,0.9)] sm:text-4xl">
                Ryad Yazidi
              </p>
              <p className="relative mx-auto mt-4 max-w-xl text-sm leading-7 text-white/90 [text-shadow:0_2px_12px_rgba(0,0,0,0.95)] sm:mt-5 sm:text-base sm:leading-8">
                SI-STUDIO, un espace dédié à la conception cinématique et à l’ingénierie système.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="relative mt-8 inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/[0.07] px-5 py-2.5 text-sm font-medium text-white/90 shadow-lg shadow-black/20 backdrop-blur-md transition duration-300 hover:border-amber-200/70 hover:bg-amber-100/10 hover:text-amber-50 focus:outline-none focus:ring-2 focus:ring-amber-300 sm:mt-10"
              >
                <ArrowLeft className="h-4 w-4" strokeWidth={1.6} /> Retour au site
              </button>
            </div>
          </motion.main>
        </>
      )}

      {introIsVisible && (
        <div
          className={`fixed inset-0 z-30 grid place-items-center bg-[#020303] transition-opacity duration-[720ms] ease-out ${introPhase === 'fading' ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
          role="status"
          aria-label="Introduction vidéo Dr Doom"
          aria-live="polite"
        >
          <video
            ref={videoRef}
            className="h-full w-full object-cover object-center"
            src={videoSource}
            autoPlay
            muted
            playsInline
            preload="auto"
            onPlaying={handleVideoPlaying}
            onWaiting={handleVideoWaiting}
            onStalled={handleVideoWaiting}
            onEnded={beginReveal}
            onError={handleVideoError}
            aria-hidden="true"
          />
          {videoBuffering && introPhase === 'playing' && (
            <div className="absolute left-6 top-6 flex items-center gap-3 rounded-full border border-white/15 bg-black/55 px-4 py-2 text-xs text-white/85 shadow-lg backdrop-blur-md" role="status">
              <span className="h-3.5 w-3.5 animate-spin rounded-full border border-white/35 border-t-amber-200" aria-hidden="true" />
              Chargement de la vidéo…
            </div>
          )}
          <button
            type="button"
            onClick={beginReveal}
            disabled={introPhase === 'fading'}
            className="absolute bottom-6 right-6 rounded-full border border-white/25 bg-black/45 px-4 py-2 text-xs font-medium tracking-wide text-white/85 shadow-lg backdrop-blur-md transition hover:border-amber-100/60 hover:bg-black/70 hover:text-white focus:outline-none focus:ring-2 focus:ring-amber-300 disabled:opacity-0 sm:bottom-8 sm:right-8 sm:px-5 sm:py-2.5 sm:text-sm"
          >
            Passer l’intro
          </button>
        </div>
      )}
    </section>
  );
};
