import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { INTRO_MEDIA, chooseIntroSource, prefersDataSaving, prefersReducedMotion, shouldAutoPlayIntro } from '../config/intro';
import { useIntroVideo } from '../hooks/useIntroVideo';

export interface IntroCinematicHandle {
  replay: () => void;
}

interface IntroCinematicProps {
  replayButtonRef: React.RefObject<HTMLButtonElement | null>;
}

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function readViewport() {
  if (typeof window === 'undefined') return { width: 1280, height: 720 };
  return {
    width: window.visualViewport?.width ?? window.innerWidth,
    height: window.visualViewport?.height ?? window.innerHeight,
  };
}

const SoundIcon: React.FC<{ muted: boolean }> = ({ muted }) => (
  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 10v4h3l5 4V6l-5 4H4Z" />
    {muted ? <path d="m16 9 5 6m0-6-5 6" /> : <path d="M16 9.5a4 4 0 0 1 0 5m2.5-8a7.5 7.5 0 0 1 0 11" />}
  </svg>
);

function readSoundTitle(currentTime: number) {
  if (currentTime >= 5 && currentTime < 6.8) return 'RYAD YAZIDI';
  if (currentTime >= 2.7 && currentTime < 4.9) return 'Sciences de l’Ingénieur';
  if (currentTime >= 0.65 && currentTime < 2.5) return 'SI-STUDIO';
  return '';
}

export const IntroCinematic = forwardRef<IntroCinematicHandle, IntroCinematicProps>(({ replayButtonRef }, forwardedRef) => {
  const motionPreference = useReducedMotion();
  const [isOpen, setIsOpen] = useState(shouldAutoPlayIntro);
  const [posterOnly, setPosterOnly] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [replayKey, setReplayKey] = useState(0);
  const [target, setTarget] = useState<Rect | null>(null);
  const [viewport, setViewport] = useState(readViewport);
  const [source] = useState(chooseIntroSource);
  const [pointerOffset, setPointerOffset] = useState({ x: 0, y: 0 });
  const pendingPointerRef = useRef({ x: 0, y: 0 });
  const pointerFrameRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const skipButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const scheduleClose = useCallback(() => {
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setIsClosing(true);
      setIsOpen(false);
      setPosterOnly(false);
    }, INTRO_MEDIA.endHoldMs);
  }, []);

  const video = useIntroVideo({
    enabled: isOpen && !posterOnly,
    replayKey,
    onFinish: scheduleClose,
  });

  const measureReplayButton = useCallback(() => {
    const rect = replayButtonRef.current?.getBoundingClientRect();
    if (rect) setTarget({ left: rect.left, top: rect.top, width: rect.width, height: rect.height });
  }, [replayButtonRef]);

  useEffect(() => { measureReplayButton(); }, [measureReplayButton]);

  const openIntro = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    measureReplayButton();
    setIsClosing(false);
    setPosterOnly(motionPreference || prefersReducedMotion() || prefersDataSaving());
    setReplayKey((key) => key + 1);
    setIsOpen(true);
  }, [measureReplayButton, motionPreference]);

  useImperativeHandle(forwardedRef, () => ({ replay: openIntro }), [openIntro]);

  const finishIntro = useCallback(() => {
    video.skipIntro();
  }, [video.skipIntro]);

  useEffect(() => {
    if (!isOpen) return;
    try {
      window.sessionStorage.setItem(INTRO_MEDIA.sessionKey, 'yes');
    } catch {
      // Session storage can be disabled; this affects only the one-play preference.
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !posterOnly) return;
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setIsClosing(true);
      setIsOpen(false);
      setPosterOnly(false);
    }, 620);
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [isOpen, posterOnly]);

  useEffect(() => {
    const update = () => {
      setViewport(readViewport());
      measureReplayButton();
    };
    window.addEventListener('resize', update, { passive: true });
    window.visualViewport?.addEventListener('resize', update, { passive: true });
    window.visualViewport?.addEventListener('scroll', update, { passive: true });
    update();
    return () => {
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
    };
  }, [measureReplayButton]);

  useEffect(() => {
    if (!isOpen) {
      if (isClosing) {
        const frame = window.requestAnimationFrame(() => replayButtonRef.current?.focus({ preventScroll: true }));
        return () => window.cancelAnimationFrame(frame);
      }
      return;
    }

    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusFrame = window.requestAnimationFrame(() => skipButtonRef.current?.focus({ preventScroll: true }));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finishIntro();
        return;
      }
      const targetElement = event.target as HTMLElement | null;
      const isControl = Boolean(targetElement?.closest('button, a, input, textarea, select'));
      if ((event.code === 'Space' || event.key === 'Enter') && !isControl) {
        event.preventDefault();
        finishIntro();
        return;
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const buttons = Array.from(dialogRef.current.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
        if (!buttons.length) return;
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.removeEventListener('keydown', onKeyDown, true);
      const previous = previousFocusRef.current;
      window.requestAnimationFrame(() => {
        if (previous?.isConnected) previous.focus({ preventScroll: true });
        else replayButtonRef.current?.focus({ preventScroll: true });
      });
    };
  }, [finishIntro, isClosing, isOpen, replayButtonRef]);

  useEffect(() => () => {
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    if (pointerFrameRef.current !== null) window.cancelAnimationFrame(pointerFrameRef.current);
  }, []);

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (motionPreference || window.matchMedia('(max-width: 899px)').matches) return;
    pendingPointerRef.current = {
      x: ((event.clientX / viewport.width) - 0.5) * 8,
      y: ((event.clientY / viewport.height) - 0.5) * 6,
    };
    if (pointerFrameRef.current !== null) return;
    pointerFrameRef.current = window.requestAnimationFrame(() => {
      pointerFrameRef.current = null;
      setPointerOffset(pendingPointerRef.current);
    });
  };

  const handleAnimationComplete = () => {
    if (!isOpen && isClosing) setIsClosing(false);
  };

  const minimized = target ?? { left: 8, top: 8, width: 44, height: 44 };
  const title = readSoundTitle(video.currentTime);
  const animationDuration = !motionPreference && (isClosing || (isOpen && replayKey > 0)) ? INTRO_MEDIA.revealMs / 1000 : 0;

  return (
    <>
      <motion.div
        className="fixed z-[205] overflow-hidden bg-[#050507] shadow-[0_18px_80px_rgba(0,0,0,0.55)]"
        initial={false}
        animate={{
          left: isOpen ? 0 : minimized.left,
          top: isOpen ? 0 : minimized.top,
          width: isOpen ? viewport.width : minimized.width,
          height: isOpen ? viewport.height : minimized.height,
          borderRadius: isOpen ? 0 : 12,
          opacity: isOpen || isClosing ? 1 : 0,
        }}
        transition={{ duration: animationDuration, ease: [0.22, 1, 0.36, 1] }}
        style={{ position: 'fixed', zIndex: isOpen || isClosing ? 205 : 40, pointerEvents: 'none' }}
        onAnimationComplete={handleAnimationComplete}
        aria-hidden="true"
        data-intro-video-state={video.status}
      >
        <div
          className="absolute inset-0 scale-110 bg-cover bg-center blur-xl"
          style={{ backgroundImage: `url(${INTRO_MEDIA.blurPlaceholder})` }}
        />
        <img
          src={INTRO_MEDIA.poster}
          alt=""
          className="absolute inset-0 h-full w-full object-contain"
          style={{ objectPosition: 'center 43%', opacity: video.hasFrame ? 0 : 1, transition: `opacity ${motionPreference ? 0 : 350}ms ease` }}
          fetchPriority="high"
          aria-hidden="true"
        />
        <video
          ref={video.videoRef}
          className="absolute inset-0 h-full w-full object-contain"
          style={{
            objectPosition: 'center 43%',
            opacity: video.hasFrame ? 1 : 0,
                transition: `opacity ${motionPreference ? 0 : 420}ms ease`,
            background: '#050507',
          }}
          poster={INTRO_MEDIA.poster}
          autoPlay={isOpen && !posterOnly}
          muted={video.isMuted}
          playsInline
          preload={isOpen && !posterOnly ? 'auto' : 'none'}
          disablePictureInPicture
          controls={false}
          onCanPlay={video.startPlayback}
          onPlaying={video.handlePlaying}
          onWaiting={video.handleWaiting}
          onStalled={video.handleWaiting}
          onProgress={video.handleProgress}
          onLoadedData={video.handleProgress}
          onTimeUpdate={video.handleTimeUpdate}
          onEnded={video.handleEnded}
          onError={video.handleError}
          aria-hidden="true"
          tabIndex={-1}
        >
          <source src={source.src} type={source.type} />
        </video>
      </motion.div>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            ref={dialogRef}
            key="intro-dialog"
            className="fixed inset-0 z-[220] touch-pan-y bg-transparent text-white outline-none"
            role="dialog"
            aria-modal="true"
            aria-label="Introduction cinématique SI-STUDIO"
            aria-describedby="intro-cinematic-status"
            tabIndex={-1}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: motionPreference ? 0 : 0.18 }}
            exit={{ opacity: 0, transition: { duration: motionPreference ? 0 : 0.18 } }}
            onPointerDown={(event) => { touchStartXRef.current = event.clientX; }}
            onPointerUp={(event) => {
              if (touchStartXRef.current !== null && Math.abs(event.clientX - touchStartXRef.current) > 72) finishIntro();
              touchStartXRef.current = null;
            }}
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setPointerOffset({ x: 0, y: 0 })}
            onClick={(event) => {
              if (event.target === event.currentTarget) finishIntro();
            }}
          >
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(5,5,7,0.05)_25%,rgba(0,0,0,0.56)_100%)]" aria-hidden="true" />
            {!motionPreference && (
              <div className="intro-cinematic-grain pointer-events-none absolute inset-0" aria-hidden="true" />
            )}

            <AnimatePresence mode="wait">
              {title && !posterOnly && (
                <motion.div
                  key={title}
                  className="pointer-events-none absolute left-1/2 top-[calc(env(safe-area-inset-top)+10%)] -translate-x-1/2 text-center font-mono text-[10px] font-medium uppercase tracking-[0.4em] text-amber-50/90 drop-shadow-[0_2px_15px_rgba(0,0,0,0.9)] sm:text-xs"
                  initial={{ opacity: 0, y: 8, filter: 'blur(6px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, y: -5, filter: 'blur(4px)' }}
                  transition={{ duration: motionPreference ? 0 : 0.42, ease: [0.22, 1, 0.36, 1] }}
                  aria-hidden="true"
                >
                  <span style={{ display: 'block', transform: `translate3d(${pointerOffset.x}px, ${pointerOffset.y}px, 0)` }}>{title}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {!posterOnly && video.status === 'loading' && (
              <div className="absolute inset-x-0 bottom-0 h-[2px] bg-white/10" role="progressbar" aria-label="Chargement de la vidéo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={video.progress}>
                <motion.div
                  className="h-full bg-gradient-to-r from-amber-200/60 via-amber-100 to-teal-100 shadow-[0_0_12px_rgba(255,220,150,0.55)]"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: Math.max(video.progress / 100, 0.025) }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                  style={{ transformOrigin: 'left' }}
                />
              </div>
            )}

            <div id="intro-cinematic-status" className="sr-only" aria-live="polite">
              {posterOnly ? 'Affichage de l’affiche, animation désactivée selon vos préférences.' : `Introduction ${video.status}, ${video.progress}% chargé.`}
            </div>

            {!posterOnly && (
              <button
                type="button"
                onClick={video.toggleSound}
                className="absolute left-4 inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full border border-white/20 bg-black/45 px-4 text-xs font-medium text-white/90 shadow-lg backdrop-blur-md transition hover:border-amber-100/60 hover:bg-black/75 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 sm:left-8"
                style={{ bottom: 'max(1.25rem, calc(env(safe-area-inset-bottom) + 0.75rem))' }}
                aria-label={video.isMuted ? 'Activer le son de l’intro' : 'Couper le son de l’intro'}
                aria-pressed={!video.isMuted}
              >
                    <SoundIcon muted={video.isMuted} />
                <span className="hidden sm:inline">{video.isMuted ? 'Activer le son' : 'Son activé'}</span>
              </button>
            )}

            <button
              ref={skipButtonRef}
              type="button"
              onClick={finishIntro}
              className="absolute right-4 inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-white/25 bg-black/50 px-5 text-xs font-medium tracking-wide text-white/90 shadow-lg backdrop-blur-md transition hover:border-amber-100/70 hover:bg-black/75 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 sm:right-8"
              style={{ bottom: 'max(1.25rem, calc(env(safe-area-inset-bottom) + 0.75rem))' }}
            >
              {posterOnly ? 'Continuer' : 'Passer l’intro'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <span className="sr-only" data-intro-replay-status="ready">Revoir l’introduction</span>
    </>
  );
});
