import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Sparkles, X } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { DeveloperAtmosphere } from './DeveloperAtmosphere';
import { getIntroVideoSources } from '../config/intro';
import { creatorVideos } from '../config/creatorVideos';
import { CreatorVideoSplitOrb } from './CreatorVideoSplitOrb';
import { CreatorVideoOverlay } from './CreatorVideoOverlay';
import { SiButton } from '../extensions/design-system/SiPrimitives';
import { playIntroWithSound, setVideoMuted } from '../utils/introPlayback';

interface DeveloperPageProps {
  onClose: () => void;
}

type IntroPhase = 'playing' | 'fading' | 'revealed';
const INTRO_FADE_MS = 720;
const INTRO_FALLBACK_MS = 7000;
const INTRO_STARTUP_TIMEOUT_MS = 4000;
const INTRO_PLAYBACK_RATE = 1.08;
const SESSION_INTRO_KEY = 'si-studio-intro-seen';

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function shouldPlayIntro() {
  if (typeof window === 'undefined') return false;
  const force = new URLSearchParams(window.location.search).get('intro') === '1';
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (prefersReducedMotion() || connection?.saveData) return false;
  try { return force || window.sessionStorage.getItem(SESSION_INTRO_KEY) !== '1'; } catch { return force; }
}

export const DeveloperPage: React.FC<DeveloperPageProps> = ({ onClose }) => {
  const shouldReduceMotion = useReducedMotion();
  const [introPhase, setIntroPhase] = useState<IntroPhase>(() => shouldPlayIntro() ? 'playing' : 'revealed');
  const videoRef = useRef<HTMLVideoElement>(null);
  const bufferingTimerRef = useRef<number | null>(null);
  const [videoBuffering, setVideoBuffering] = useState(() => shouldPlayIntro());
  const [firstFrameVisible, setFirstFrameVisible] = useState(false);
  // Sound is the default for the Doom intro; an explicit mute choice is still remembered.
  const [isMuted, setIsMuted] = useState(() => {
    try { return window.localStorage.getItem('si-intro-muted') === 'true'; } catch { return false; }
  });
  const mutePreferenceRef = useRef(isMuted);
  const [lastVideoFrame, setLastVideoFrame] = useState<string | null>(null);
  const [videoProgress, setVideoProgress] = useState(0);
  const [atmosphereEnabled, setAtmosphereEnabled] = useState<boolean>(() => {
    try { return window.localStorage.getItem('ci-atmosphere-enabled') !== 'false'; } catch { return true; }
  });
  const toggleAtmosphere = () => {
    setAtmosphereEnabled((v) => {
      const nv = !v;
      try { window.localStorage.setItem('ci-atmosphere-enabled', String(nv)); } catch { /* ignore */ }
      return nv;
    });
  };
  const sources = getIntroVideoSources();
  const [introPoster, setIntroPoster] = useState(sources.fallbackPoster);
  const [introVideoSource, setIntroVideoSource] = useState(sources.primary);
  const usedLegacyFallback = useRef(false);
  const touchStartY = useRef<number | null>(null);
  const introIsVisible = introPhase !== 'revealed';
  const [activeVideo, setActiveVideo] = useState<'ironman' | 'doom' | null>(null);

  const playIntro = async (video: HTMLVideoElement) => {
    const result = await playIntroWithSound(video, mutePreferenceRef.current);
    // The utility can fall back to mute; never claim sound is on when it is not.
    setIsMuted(video.muted);
    if (result === 'failed') beginReveal();
  };

  useEffect(() => {
    if (introPhase !== 'playing') return;
    const posterProbe = new Image();
    posterProbe.onload = () => setIntroPoster(sources.poster);
    posterProbe.onerror = () => setIntroPoster(sources.fallbackPoster);
    posterProbe.src = sources.poster;
    const video = videoRef.current;
    if (!video) return;

    // Do not start decoding until the media can actually play; fail open after four seconds.
    bufferingTimerRef.current = window.setTimeout(() => beginReveal(), INTRO_STARTUP_TIMEOUT_MS);
    const onFrame = () => {
      setFirstFrameVisible(true);
      if (bufferingTimerRef.current !== null) { window.clearTimeout(bufferingTimerRef.current); bufferingTimerRef.current = null; }
    };
    let playbackStarted = false;
    const onCanPlay = () => {
      if (playbackStarted) return;
      playbackStarted = true;
      void playIntro(video);
    };
    video.addEventListener('canplay', onCanPlay, { once: true });
    let frameCallback = 0;
    if ('requestVideoFrameCallback' in video) {
      frameCallback = (video as HTMLVideoElement & { requestVideoFrameCallback: (cb: () => void) => number }).requestVideoFrameCallback(onFrame);
    }
    const onPlayingFrameFallback = () => onFrame();
    video.addEventListener('playing', onPlayingFrameFallback, { once: true });
    if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) onCanPlay();

    return () => {
      if (bufferingTimerRef.current !== null) {
        window.clearTimeout(bufferingTimerRef.current);
        bufferingTimerRef.current = null;
      }
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('playing', onPlayingFrameFallback);
      if (frameCallback && 'cancelVideoFrameCallback' in video) (video as HTMLVideoElement & { cancelVideoFrameCallback: (id: number) => void }).cancelVideoFrameCallback(frameCallback);
    };
  }, [introPhase, introVideoSource]);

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
      if (event.key === 'Escape') { if (introPhase === 'playing') beginReveal(); else onClose(); }
      else if (introPhase === 'playing' && [' ', 'Enter'].includes(event.key)) { event.preventDefault(); beginReveal(); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, introPhase]);

  const beginReveal = () => {
    if (bufferingTimerRef.current !== null) {
      window.clearTimeout(bufferingTimerRef.current);
      bufferingTimerRef.current = null;
    }
    videoRef.current?.pause();
    setVideoBuffering(false);
    if (typeof window !== 'undefined') {
      try { window.sessionStorage.setItem(SESSION_INTRO_KEY, '1'); } catch { /* storage may be unavailable */ }
      const video = videoRef.current;
      if (video?.videoWidth && video.videoHeight) {
        try { const canvas = document.createElement('canvas'); canvas.width = video.videoWidth; canvas.height = video.videoHeight; canvas.getContext('2d')?.drawImage(video, 0, 0); setLastVideoFrame(canvas.toDataURL('image/jpeg', 0.82)); } catch { /* keep the existing atmospheric backdrop */ }
      }
    }
    setIntroPhase((phase) => (phase === 'playing' ? 'fading' : phase));
  };
  const toggleSound = () => {
    const video = videoRef.current;
    const nextMuted = video ? !video.muted : !isMuted;
    mutePreferenceRef.current = nextMuted;
    if (video) setVideoMuted(video, nextMuted);
    setIsMuted(nextMuted);
    try { window.localStorage.setItem('si-intro-muted', String(nextMuted)); } catch { /* storage may be unavailable */ }
    // If autoplay was blocked, this click is also the gesture needed to resume with sound.
    if (video && !nextMuted && video.paused && introPhase === 'playing') void playIntro(video);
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
    if (!usedLegacyFallback.current && introVideoSource === sources.primary) {
      usedLegacyFallback.current = true;
      setIntroPoster(sources.fallbackPoster);
      setIntroVideoSource(sources.fallback);
      return;
    }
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
    setFirstFrameVisible(true);
    if (bufferingTimerRef.current !== null) {
      window.clearTimeout(bufferingTimerRef.current);
      bufferingTimerRef.current = null;
    }
  };

  return (
    <section
      className="fixed inset-0 z-overlay min-h-[100dvh] overflow-y-auto bg-[#050608] text-white [--intro-video-offset-y:-4vh]"
      aria-label="Qui a développé ce site ?"
    >
      <img
        src={lastVideoFrame ?? '/images/developer-doom-background-4k.webp'}
        alt=""
        className="absolute inset-0 z-0 h-full w-full object-cover"
        style={{ objectPosition: 'center 58%', filter: 'brightness(1.48) contrast(1.09) saturate(1.12)' }}
        fetchPriority={lastVideoFrame ? 'low' : 'high'}
        aria-hidden="true"
      />
      <div className="absolute inset-0 z-10 bg-[linear-gradient(180deg,rgba(3,7,8,0.16)_0%,rgba(3,7,8,0.04)_44%,rgba(2,5,7,0.45)_100%)]" aria-hidden="true" />
      <div className="absolute inset-0 z-10 bg-[radial-gradient(ellipse_at_52%_52%,transparent_28%,rgba(0,0,0,0.28)_100%)]" aria-hidden="true" />
      {introPhase === 'revealed' && (
        <div className="absolute inset-0 z-20 mix-blend-screen" aria-hidden="true">
          <DeveloperAtmosphere enabled={atmosphereEnabled} />
        </div>
      )}

      {introPhase === 'revealed' && (
        <>
          <SiButton
            variant="cathedral"
            size="md"
            icon={<X className="h-4 w-4" strokeWidth={1.6} />}
            className="absolute right-5 top-5 z-20 rounded-full px-4 py-2 text-sm shadow-lg shadow-black/20 backdrop-blur-md"
            onClick={onClose}
            aria-label="Fermer la page développeur"
          >
            Fermer
          </SiButton>

          <SiButton
            variant="ghost"
            size="sm"
            className="absolute left-5 top-5 z-20 rounded-full bg-black/35 px-4 py-2 text-white/75 backdrop-blur-md hover:text-white"
            onClick={() => { usedLegacyFallback.current = false; setFirstFrameVisible(false); setVideoBuffering(true); setIntroPoster(sources.fallbackPoster); setIntroVideoSource(sources.primary); setIntroPhase('playing'); const video = videoRef.current; if (video) { video.currentTime = 0; void playIntro(video); } }}
            aria-label="Rejouer l’introduction"
          >
            Rejouer l’intro
          </SiButton>
          <SiButton
            variant="ghost"
            size="sm"
            className="absolute left-5 top-[3.4rem] z-20 rounded-full bg-black/35 px-4 py-2 text-white/75 backdrop-blur-md hover:text-white"
            onClick={toggleAtmosphere}
            aria-pressed={atmosphereEnabled}
            aria-label={atmosphereEnabled ? "Désactiver le fond animé de la cathédrale" : "Activer le fond animé de la cathédrale"}
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.6} />
            {atmosphereEnabled ? 'Fond animé : activé' : 'Fond animé : désactivé'}
          </SiButton>
          <motion.main
            className="relative z-10 flex min-h-[100dvh] flex-col items-center justify-center gap-7 px-5 py-24 text-center sm:px-8 lg:flex-row lg:gap-12"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 26, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.68, ease: [0.19, 1, 0.22, 1] }}
          >
            <CreatorVideoSplitOrb
              ironmanSource={creatorVideos.ironman}
              doomSource={creatorVideos.doom}
              ironmanPoster="/images/creator-ironman-1111-poster.jpg"
              doomPoster="/images/creator-doom-2222-poster.jpg"
              onSelect={(character) => setActiveVideo(character)}
              className="order-2 lg:order-1"
            />
            <div className="group/card relative order-1 w-full max-w-4xl overflow-hidden rounded-[2rem] border border-white/15 bg-[#06100f]/20 px-6 py-12 shadow-[0_30px_110px_-45px_rgba(0,0,0,0.85)] backdrop-blur-[3px] transition-shadow duration-500 hover:border-amber-200/30 hover:shadow-[0_0_70px_-12px_rgba(251,191,36,0.30)] sm:px-12 sm:py-16 lg:order-2">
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
                Créateur et développeur de SI-STUDIO, je conçois des outils numériques pour la cinématique et l’ingénierie des systèmes.
              </p>
              <SiButton
                variant="cathedral"
                size="md"
                icon={<ArrowLeft className="h-4 w-4" strokeWidth={1.6} />}
                className="relative mt-8 rounded-full px-5 py-2.5 text-sm font-medium shadow-lg shadow-black/20 backdrop-blur-md sm:mt-10"
                onClick={onClose}
              >
                Retour au site
              </SiButton>
            </div>
          </motion.main>
          {activeVideo && (
            <CreatorVideoOverlay
              character={activeVideo}
              source={activeVideo === 'ironman' ? creatorVideos.ironman : creatorVideos.doom}
              onClose={() => setActiveVideo(null)}
            />
          )}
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
          onTouchStart={(event) => { touchStartY.current = event.touches[0]?.clientY ?? null; }}
          onTouchEnd={(event) => { const start = touchStartY.current; const end = event.changedTouches[0]?.clientY; touchStartY.current = null; if (start !== null && end !== undefined && Math.abs(end - start) > 64) beginReveal(); }}
        >
          <video
            ref={videoRef}
            className="h-[100dvh] w-full bg-transparent object-contain object-center [object-position:center_var(--intro-video-offset-y)]"
            src={introVideoSource}
                poster={introPoster}
            muted={isMuted}
            playsInline
            preload="auto"
            onVolumeChange={(event) => setIsMuted(event.currentTarget.muted)}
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
              <p className="mt-2 text-lg font-medium tracking-wide text-white">{videoProgress > 0 ? 'La scène prend forme…' : 'Les étoiles s’alignent…'}</p>
              <p className="mt-1 text-xs text-white/65">{videoProgress > 0 ? 'Préparation du premier plan' : 'Le voyage commence dans un instant'}</p>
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
          {introPhase === 'playing' && (firstFrameVisible || videoBuffering) && (
            <button
              type="button"
              onClick={toggleSound}
              className="absolute bottom-6 left-6 rounded-full border border-white/20 bg-black/35 px-3 py-2 text-xs text-white/75 backdrop-blur-md sm:bottom-8 sm:left-8"
              aria-label={isMuted ? 'Activer le son' : 'Couper le son'}
              aria-pressed={!isMuted}
            >
              {isMuted ? 'Activer le son' : 'Son activé'}
            </button>
          )}
          <button
            type="button"
            onClick={beginReveal}
            disabled={introPhase === 'fading'}
            className="absolute bottom-[calc(env(safe-area-inset-bottom)+1.5rem)] right-[calc(env(safe-area-inset-right)+1.5rem)] rounded-full border border-white/25 bg-black/45 px-4 py-2 text-xs font-medium tracking-wide text-white/85 shadow-lg backdrop-blur-md transition hover:border-amber-100/60 hover:bg-black/70 hover:text-white focus:outline-none focus:ring-2 focus:ring-amber-300 disabled:opacity-0 sm:bottom-8 sm:right-8 sm:px-5 sm:py-2.5 sm:text-sm"
          >
            Passer l’intro
          </button>
        </motion.div>
      )}
    </section>
  );
};
