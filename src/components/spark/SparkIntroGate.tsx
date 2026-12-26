import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { getIntroVideoSources } from '../../config/intro';
import { playIntroWithSound, setVideoMuted } from '../../utils/introPlayback';

/**
 * SparkIntroGate — introduction vidéo plein écran SI-Spark (Dr Doom) affichée
 * sur /spark UNIQUEMENT, avant la page.
 *
 * Garanties (plan maître SI-STUDIO, Phase 5) :
 *  - Écran « Entrer » : le son démarre uniquement sur un geste utilisateur.
 *  - Aucun octet vidéo avant le clic (le <video> n'est monté qu'après « Entrer »).
 *  - Filigrane « SOUNDAR CUTS » présent (à conserver, ne pas retirer).
 *  - Avertissement photosensibilité (WCAG 2.3.1) autour de la fenêtre ~12,7–13,7 s.
 *  - Repli statique sous prefers-reduced-motion (?intro=1 force une version statique).
 *  - Contrôles : Pause/Reprendre, Son, Passer (Échap) ; barre de progression.
 *  - Une fois par session (sessionStorage) ; ?intro=1 force la relecture.
 *  - Échec ouvert : si la vidéo ne peut pas charger (< 8 s), on révèle la page.
 *  - Accessibilité : role=dialog, aria-modal, focus piégé, jamais bloquant.
 */

type IntroPhase = 'gate' | 'playing' | 'fading' | 'done';

const SESSION_INTRO_KEY = 'si-spark-intro-seen';
const INTRO_FADE_MS = 720;
const INTRO_FALLBACK_MS = 8000;
const PHOTOSENSITIVITY_WARNING_START_S = 12.7;
const PHOTOSENSITIVITY_WARNING_END_S = 13.7;
const WATERMARK_TEXT = 'SOUNDAR CUTS';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function shouldPlayIntro(): boolean {
  if (typeof window === 'undefined') return false;
  const force = new URLSearchParams(window.location.search).get('intro') === '1';
  if (force) return true; // ?intro=1 force la relecture (même en mouvement réduit -> version statique)
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (prefersReducedMotion() || connection?.saveData) return false;
  try {
    return window.sessionStorage.getItem(SESSION_INTRO_KEY) !== '1';
  } catch {
    return false;
  }
}

export const SparkIntroGate: React.FC<{ onComplete?: () => void }> = ({ onComplete }) => {
  const [phase, setPhase] = useState<IntroPhase>(() => (shouldPlayIntro() ? 'gate' : 'done'));
  const [videoSrc, setVideoSrc] = useState<string | null>(null);
  const [poster, setPoster] = useState<string>('');
  const [muted, setMuted] = useState<boolean>(false); // son activé après le geste « Entrer »
  const [paused, setPaused] = useState<boolean>(false);
  const [buffering, setBuffering] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  const [photosensWarning, setPhotosensWarning] = useState<boolean>(false);
  const [reduced, setReduced] = useState<boolean>(prefersReducedMotion());

  const videoRef = useRef<HTMLVideoElement>(null);
  const fallbackTimerRef = useRef<number | null>(null);
  const gateButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  // Notifie App une seule fois quand la séquence est terminée (ou jamais jouée) :
  // /spark enchaîne Doom -> titre « SI-Spark Studio » -> page (entrée SI-Spark unique).
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const notifiedRef = useRef(false);
  useEffect(() => {
    if (phase !== 'done' || notifiedRef.current) return;
    notifiedRef.current = true;
    onCompleteRef.current?.();
  }, [phase]);

  const clearFallback = useCallback(() => {
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
  }, []);

  const finish = useCallback(() => {
    try {
      window.sessionStorage.setItem(SESSION_INTRO_KEY, '1');
    } catch {
      /* storage peut être indisponible */
    }
    clearFallback();
    setPhase('done');
  }, [clearFallback]);

  const beginReveal = useCallback(() => {
    clearFallback();
    videoRef.current?.pause();
    setPhase((p) => (p === 'playing' || p === 'gate' ? 'fading' : p));
  }, [clearFallback]);

  const playIntro = useCallback(async (video: HTMLVideoElement) => {
    const result = await playIntroWithSound(video);
    setMuted(video.muted);
    if (result === 'failed') beginReveal();
  }, [beginReveal]);

  const togglePause = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      if (v.muted) void v.play().catch(() => setPaused(true));
      else void playIntro(v);
    } else {
      v.pause();
    }
  }, [playIntro]);

  // Escape pour passer ; espace/entrée pour pause/reprise.
  useEffect(() => {
    if (phase === 'done') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        beginReveal();
      } else if (phase === 'playing' && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        togglePause();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, beginReveal, togglePause]);

  // Préchargement de l'image poster uniquement (aucun octet vidéo avant clic).
  useEffect(() => {
    if (phase !== 'gate') return;
    const sources = getIntroVideoSources();
    const probe = new Image();
    probe.onload = () => setPoster(sources.poster);
    probe.onerror = () => setPoster(sources.fallbackPoster);
    probe.src = sources.poster;
    gateButtonRef.current?.focus();
  }, [phase]);

  // Fading -> done
  useEffect(() => {
    if (phase !== 'fading') return;
    const t = window.setTimeout(finish, INTRO_FADE_MS);
    return () => window.clearTimeout(t);
  }, [phase, finish]);

  const startIntro = useCallback(() => {
    if (reduced) {
      // Mouvement réduit : pas de séquence animée, on révèle directement (version statique).
      finish();
      return;
    }
    const sources = getIntroVideoSources();
    // Mount the lazy video inside the click, then play before the gesture expires.
    flushSync(() => {
      setVideoSrc(sources.primary);
      setPoster(sources.poster);
      setPhase('playing');
      setBuffering(true);
      setMuted(false);
      setPaused(false);
    });
    clearFallback();
    fallbackTimerRef.current = window.setTimeout(() => beginReveal(), INTRO_FALLBACK_MS);
    const v = videoRef.current;
    if (!v) {
      beginReveal();
      return;
    }
    v.muted = false; // son activé sur geste utilisateur
    void playIntro(v);
  }, [reduced, clearFallback, beginReveal, finish, playIntro]);

  const replay = useCallback(() => {
    try {
      window.sessionStorage.removeItem(SESSION_INTRO_KEY);
    } catch {
      /* ignore */
    }
    setVideoSrc(null);
    setPoster('');
    setProgress(0);
    setPhotosensWarning(false);
    setPaused(false);
    setReduced(prefersReducedMotion());
    setPhase('gate');
  }, []);

  // Avertissement photosensibilité autour de la fenêtre de flash (WCAG 2.3.1).
  useEffect(() => {
    if (phase !== 'playing') {
      setPhotosensWarning(false);
      return;
    }
    let raf = 0;
    const tick = () => {
      const v = videoRef.current;
      if (v) {
        const t = v.currentTime;
        setPhotosensWarning(
          t >= PHOTOSENSITIVITY_WARNING_START_S - 0.5 && t <= PHOTOSENSITIVITY_WARNING_END_S + 0.5,
        );
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  const toggleSound = useCallback(() => {
    const v = videoRef.current;
    const next = v ? !v.muted : !muted;
    if (v) setVideoMuted(v, next);
    setMuted(next);
  }, [muted]);

  const handleWaiting = useCallback(() => {
    setBuffering(true);
    clearFallback();
    fallbackTimerRef.current = window.setTimeout(() => beginReveal(), INTRO_FALLBACK_MS);
  }, [clearFallback, beginReveal]);

  const handleProgress = useCallback(() => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration) || v.duration <= 0 || v.buffered.length === 0) return;
    const end = v.buffered.end(v.buffered.length - 1);
    setProgress(Math.min(100, Math.round((end / v.duration) * 100)));
  }, []);

  const handlePlaying = useCallback(() => {
    setBuffering(false);
    setPaused(false);
    clearFallback();
  }, [clearFallback]);

  const handleError = useCallback(() => {
    // Échec ouvert : on ne bloque jamais l'accès à l'application.
    beginReveal();
  }, [beginReveal]);

  // Piège de focus minimal à l'intérieur du dialogue.
  const handleFocusTrap = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key !== 'Tab' || phase === 'done') return;
      const root = dialogRef.current;
      if (!root) return;
      const focusables = Array.from(
        root.querySelectorAll<HTMLElement>('button:not([disabled]), [href]'),
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    },
    [phase],
  );

  if (phase === 'done') {
    // Portail vers document.body : immunisé contre les ancêtres backdrop-filter/transform
    // qui détournent le position:fixed ; env() avec fallback 0px valide hors iOS.
    return createPortal(
      <button
        type="button"
        onClick={replay}
        className="fixed bottom-4 right-4 z-chrome rounded-full border border-white/25 bg-black/45 px-4 py-2 text-xs font-medium tracking-wide text-white/85 shadow-lg backdrop-blur-md transition hover:border-amber-100/60 hover:bg-black/70 hover:text-white focus:outline-none focus:ring-2 focus:ring-amber-300"
        style={{ bottom: 'max(1rem, env(safe-area-inset-bottom, 0px))', right: 'max(1rem, env(safe-area-inset-right, 0px))' }}
      >
        Revoir l’intro
      </button>,
      document.body,
    );
  }

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Introduction vidéo — Dr Doom"
      onKeyDown={handleFocusTrap}
      className={`fixed inset-0 z-gate flex items-center justify-center bg-black ${phase === 'fading' ? 'pointer-events-none' : ''}`}
      style={{ transition: 'opacity 720ms ease', opacity: phase === 'fading' ? 0 : 1 }}
    >
      {poster && (
        <img
          src={poster}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover"
          style={{ filter: 'brightness(0.5) blur(6px) saturate(1.1)' }}
        />
      )}
      <div
        className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/40 to-black/80"
        aria-hidden="true"
      />

      {phase === 'gate' && (
        reduced ? (
          <div className="relative z-10 mx-4 w-full max-w-lg rounded-3xl border border-white/15 bg-[#070b0a]/85 px-8 py-10 text-center shadow-[0_30px_120px_-30px_rgba(0,0,0,0.9)] backdrop-blur-xl">
            <p className="font-mono text-[10px] uppercase tracking-[0.4em] text-amber-100/80">
              LATVERIA ENGINE · INTRODUCTION
            </p>
            <h2 className="mt-4 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Version statique
            </h2>
            <p className="mt-3 text-sm leading-7 text-white/75">
              Vous avez forcé l’introduction (?intro=1) mais le mouvement réduit est actif.
              Aperçu statique ci-dessous — aucune séquence animée n’est jouée.
            </p>
            {poster && (
              <img
                src={poster}
                alt="Aperçu statique de l’introduction"
                className="mx-auto mt-5 max-h-48 rounded-2xl border border-white/15 object-cover"
              />
            )}
            <button
              ref={gateButtonRef}
              type="button"
              onClick={finish}
              className="mt-7 w-full rounded-full bg-gradient-to-r from-amber-200 to-teal-100 px-6 py-3 text-sm font-semibold text-black shadow-lg transition hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-amber-300"
            >
              Continuer (version statique)
            </button>
            <button
              type="button"
              onClick={beginReveal}
              className="mt-3 w-full rounded-full border border-white/15 px-6 py-2 text-xs font-medium text-white/70 transition hover:text-white focus:outline-none focus:ring-2 focus:ring-white/40"
            >
              Passer l’intro
            </button>
          </div>
        ) : (
          <div className="relative z-10 mx-4 w-full max-w-lg rounded-3xl border border-white/15 bg-[#070b0a]/85 px-8 py-10 text-center shadow-[0_30px_120px_-30px_rgba(0,0,0,0.9)] backdrop-blur-xl">
            <p className="font-mono text-[10px] uppercase tracking-[0.4em] text-amber-100/80">
              LATVERIA ENGINE · INTRODUCTION
            </p>
            <h2 className="mt-4 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Introduction — Dr Doom
            </h2>
            <p className="mt-3 text-sm leading-7 text-white/75">
              Une séquence vidéo plein écran avec musique ouvrira l’atelier SI-Spark. Le son démarre
              à votre clic (geste utilisateur).
            </p>
            <p className="mt-4 rounded-xl border border-amber-200/25 bg-amber-100/5 px-4 py-3 text-left text-xs leading-6 text-amber-50/90">
              <strong>Avertissement photosensibilité :</strong> des variations lumineuses surviennent
              vers 12,7–13,7 s (WCAG 2.3.1). Une version statique est prévue si vous préférez.
            </p>
            <button
              ref={gateButtonRef}
              type="button"
              onClick={startIntro}
              className="mt-7 w-full rounded-full bg-gradient-to-r from-amber-200 to-teal-100 px-6 py-3 text-sm font-semibold text-black shadow-lg transition hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-amber-300"
            >
              Entrer et lancer l’introduction (son activé)
            </button>
            <button
              type="button"
              onClick={beginReveal}
              className="mt-3 w-full rounded-full border border-white/15 px-6 py-2 text-xs font-medium text-white/70 transition hover:text-white focus:outline-none focus:ring-2 focus:ring-white/40"
            >
              Passer l’intro
            </button>
          </div>
        )
      )}

      {phase === 'playing' && (
        <>
          {videoSrc && (
            <video
              ref={videoRef}
              src={videoSrc}
              poster={poster || undefined}
              muted={muted}
              playsInline
              className="absolute inset-0 h-full w-full bg-black object-cover object-center"
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                v.playbackRate = 1.08;
                handleProgress();
              }}
              onLoadedData={handleProgress}
              onProgress={handleProgress}
              onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
              onPlay={() => setPaused(false)}
              onPause={() => setPaused(true)}
              onPlaying={handlePlaying}
              onWaiting={handleWaiting}
              onStalled={handleWaiting}
              onEnded={beginReveal}
              onError={handleError}
              aria-hidden="true"
            />
          )}

          {/* Filigrane SOUNDAR CUTS — à conserver (ne pas retirer) */}
          <div className="pointer-events-none absolute bottom-4 left-4 z-20 select-none font-mono text-[11px] uppercase tracking-[0.3em] text-white/70 [text-shadow:0_1px_8px_rgba(0,0,0,0.9)]">
            {WATERMARK_TEXT}
            <span className="ml-2 align-middle text-[9px] normal-case tracking-normal text-white/45">
              filigrane · ne pas retirer
            </span>
          </div>

          {photosensWarning && (
            <div className="absolute left-1/2 top-6 z-20 -translate-x-1/2 rounded-full border border-amber-200/40 bg-black/70 px-4 py-2 text-center text-xs text-amber-50 shadow-lg backdrop-blur-md">
              Avertissement photosensibilité — flash imminent (WCAG 2.3.1)
            </div>
          )}

          {buffering && (
            <div className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/20 bg-black/70 px-6 py-4 text-center text-sm text-white/85 backdrop-blur-xl">
              {progress > 0 ? 'La scène se charge…' : 'Les étoiles s’alignent…'}{' '}
              <span className="font-mono text-xs text-white/60">{progress}%</span>
            </div>
          )}

          <div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-center gap-3 bg-gradient-to-t from-black/80 to-transparent px-4 pb-6 pt-10">
            <button
              type="button"
              onClick={togglePause}
              className="rounded-full border border-white/25 bg-black/45 px-4 py-2 text-xs text-white/85 backdrop-blur-md transition hover:bg-black/70 focus:outline-none focus:ring-2 focus:ring-amber-300"
            >
              {paused ? 'Reprendre' : 'Pause'}
            </button>
            <button
              type="button"
              onClick={toggleSound}
              className="rounded-full border border-white/25 bg-black/45 px-4 py-2 text-xs text-white/85 backdrop-blur-md transition hover:bg-black/70 focus:outline-none focus:ring-2 focus:ring-amber-300"
            >
              {muted ? 'Activer le son' : 'Son activé'}
            </button>
            <button
              type="button"
              onClick={beginReveal}
              className="rounded-full border border-white/25 bg-black/45 px-4 py-2 text-xs text-white/85 backdrop-blur-md transition hover:bg-black/70 focus:outline-none focus:ring-2 focus:ring-amber-300"
            >
              Passer l’intro
            </button>
          </div>

          <div className="absolute inset-x-0 bottom-0 z-10 h-1 bg-white/10" aria-hidden="true">
            <div
              className="h-full bg-gradient-to-r from-amber-200/60 via-amber-100 to-teal-100"
              style={{ width: `${Math.max(progress, 4)}%`, transition: 'width 0.3s ease' }}
            />
          </div>
        </>
      )}
    </div>
  );
};
