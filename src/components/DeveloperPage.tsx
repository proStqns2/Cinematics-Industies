import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Sparkles, X } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { DeveloperAtmosphere } from './DeveloperAtmosphere';

interface DeveloperPageProps {
  onClose: () => void;
}

type IntroPhase = 'playing' | 'fading' | 'revealed';
const INTRO_FADE_MS = 720;
const INTRO_FALLBACK_MS = 7000;
const INTRO_STARTUP_TIMEOUT_MS = 12000;
const INTRO_PLAYBACK_RATE = 1.08;
const INTRO_VIDEO = '/videos/MMM.mp4';

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getIntroVideoSource() {
  if (typeof window === 'undefined') return INTRO_VIDEO;

  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  const slowConnection = ['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '');
  const useCompactVideo = window.matchMedia('(max-width: 640px)').matches || connection?.saveData || slowConnection;

  return useCompactVideo ? '/videos/MMM-mobile.mp4' : INTRO_VIDEO;
}

export const DeveloperPage: React.FC<DeveloperPageProps> = ({ onClose }) => {
  const shouldReduceMotion = useReducedMotion();
  const [introPhase, setIntroPhase] = useState<IntroPhase>(() =>
    prefersReducedMotion() ? 'revealed' : 'playing',
  );
  const videoRef = useRef<HTMLVideoElement>(null);
  const bufferingTimerRef = useRef<number | null>(null);
  const [videoBuffering, setVideoBuffering] = useState(() => !prefersReducedMotion());
  const [videoProgress, setVideoProgress] = useState(0);
  const [introVideoSource] = useState(getIntroVideoSource);
  const introIsVisible = introPhase !== 'revealed';

  useEffect(() => {
    if (introPhase !== 'playing') return;
    const video = videoRef.current;
    if (!video) return;

    // Never leave the visitor staring at a poster if autoplay or the network stalls.
    bufferingTimerRef.current = window.setTimeout(() => setIntroPhase('fading'), INTRO_STARTUP_TIMEOUT_MS);
    void video.play().catch(() => setIntroPhase('fading'));

    return () => {
      if (bufferingTimerRef.current !== null) {
        window.clearTimeout(bufferingTimerRef.current);
        bufferingTimerRef.current = null;
      }
    };
  }, [introPhase]);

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
      setVideoBuffering(false);
      beginReveal();
    }, INTRO_FALLBACK_MS);
  };
  const handleVideoError = () => {
    if (bufferingTimerRef.current !== null) {
      window.clearTimeout(bufferingTimerRef.current);
      bufferingTimerRef.current = null;
    }
    beginReveal();
  };
  const handleVideoProgress = () => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0 || video.buffered.length === 0) return;
    const bufferedEnd = video.buffered.end(video.buffered.length - 1);
    setVideoProgress(Math.min(100, Math.round((bufferedEnd / video.duration) * 100)));
  };
  const handleVideoLoadedMetadata = () => {
    if (videoRef.current) videoRef.current.playbackRate = INTRO_PLAYBACK_RATE;
    handleVideoProgress();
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
            transition={{ duration: shouldReduceMotion ? 0 : 0.68, ease: [0.19, 1, 0.22, 1] }}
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
        <motion.div
          className={`fixed inset-0 z-30 grid place-items-center bg-[#020303]/50 ${introPhase === 'fading' ? 'pointer-events-none' : ''}`}
          initial={false}
          animate={{ opacity: introPhase === 'fading' ? 0 : 1 }}
          transition={{ duration: shouldReduceMotion ? 0 : INTRO_FADE_MS / 1000, ease: [0.22, 0.61, 0.36, 1] }}
          role="status"
          aria-label="Introduction vidéo MMM"
          aria-live="polite"
        >
          <video
            ref={videoRef}
            className="h-full w-full bg-transparent object-contain object-center"
            src={introVideoSource}
            poster="/videos/MMM-poster.jpg"
            autoPlay
            muted
            playsInline
            preload="metadata"
            onLoadedMetadata={handleVideoLoadedMetadata}
            onLoadedData={handleVideoProgress}
            onProgress={handleVideoProgress}
            onPlaying={handleVideoPlaying}
            onWaiting={handleVideoWaiting}
            onStalled={handleVideoWaiting}
            onEnded={beginReveal}
            onError={handleVideoError}
            aria-hidden="true"
          />
          {videoBuffering && introPhase === 'playing' && (
            <motion.div
              className="absolute left-1/2 top-1/2 w-[min(21rem,calc(100%-3rem))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-3xl border border-white/20 bg-[#080b0a]/75 px-7 py-6 text-center shadow-[0_24px_90px_-28px_rgba(0,0,0,0.9)] backdrop-blur-xl"
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: [0, -3, 0], scale: 1 }}
              transition={{ opacity: { duration: 0.35 }, y: { duration: 2.4, repeat: Infinity, ease: 'easeInOut' }, scale: { duration: 0.35 } }}
              role="status"
            >
              <span className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-full border border-amber-100/25 bg-amber-100/10 text-amber-100 shadow-[0_0_30px_rgba(255,220,150,0.12)]">
                <Sparkles className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
              </span>
              <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber-100/70">SI-STUDIO présente</p>
              <p className="mt-2 text-lg font-medium tracking-wide text-white">Les étoiles s’alignent…</p>
              <p className="mt-1 text-xs text-white/65">Le voyage commence dans un instant</p>
              <div className="mt-5 flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.14em] text-white/55" aria-hidden="true">
                <span>Préparation de la scène</span>
                <span>{videoProgress}%</span>
              </div>
              <div
                className="mt-2 h-1 overflow-hidden rounded-full bg-white/15"
                role="progressbar"
                aria-label="Chargement de la vidéo"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={videoProgress}
              >
                <motion.div
                  className="h-full origin-left rounded-full bg-gradient-to-r from-amber-200/50 via-amber-100 to-teal-100"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: Math.max(videoProgress / 100, 0.06) }}
                  transition={{ duration: 0.3, ease: 'easeOut' }}
                />
              </div>
            </motion.div>
          )}
          <button
            type="button"
            onClick={beginReveal}
            disabled={introPhase === 'fading'}
            className="absolute bottom-6 right-6 rounded-full border border-white/25 bg-black/45 px-4 py-2 text-xs font-medium tracking-wide text-white/85 shadow-lg backdrop-blur-md transition hover:border-amber-100/60 hover:bg-black/70 hover:text-white focus:outline-none focus:ring-2 focus:ring-amber-300 disabled:opacity-0 sm:bottom-8 sm:right-8 sm:px-5 sm:py-2.5 sm:text-sm"
          >
            Passer l’intro
          </button>
        </motion.div>
      )}
    </section>
  );
};
