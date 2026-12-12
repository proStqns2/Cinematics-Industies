import { useCallback, useEffect, useRef, useState } from 'react';
import { INTRO_MEDIA, type IntroStatus } from '../config/intro';

interface UseIntroVideoOptions {
  enabled: boolean;
  replayKey: number;
  onFinish: (status: 'ended' | 'blocked' | 'error') => void;
}

type VideoWithFrameCallback = HTMLVideoElement & {
  requestVideoFrameCallback?: (callback: (now: number, metadata?: unknown) => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

function readSoundPreference(): boolean {
  if (typeof window === 'undefined') return INTRO_MEDIA.soundDefault;
  try {
    return window.localStorage.getItem(INTRO_MEDIA.soundKey) === 'yes';
  } catch {
    return INTRO_MEDIA.soundDefault;
  }
}

export function useIntroVideo({ enabled, replayKey, onFinish }: UseIntroVideoOptions) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const timeoutRef = useRef<number | null>(null);
  const frameCallbackRef = useRef<number | null>(null);
  const notifiedRef = useRef(false);
  const startedRef = useRef(false);
  const finishRef = useRef(onFinish);
  const [status, setStatus] = useState<IntroStatus>('idle');
  const [hasFrame, setHasFrame] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(readSoundPreference);
  const [isMuted, setIsMuted] = useState(true);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  useEffect(() => { finishRef.current = onFinish; }, [onFinish]);

  const clearTimeoutRef = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const clearFrameCallback = useCallback(() => {
    const video = videoRef.current as VideoWithFrameCallback | null;
    if (video && frameCallbackRef.current !== null) {
      video.cancelVideoFrameCallback?.(frameCallbackRef.current);
      frameCallbackRef.current = null;
    }
  }, []);

  const finish = useCallback((nextStatus: 'ended' | 'blocked' | 'error') => {
    if (notifiedRef.current) return;
    notifiedRef.current = true;
    clearTimeoutRef();
    setStatus(nextStatus);
    finishRef.current(nextStatus);
  }, [clearTimeoutRef]);

  const showFirstPresentedFrame = useCallback(() => {
    const video = videoRef.current as VideoWithFrameCallback | null;
    if (!video) return;
    if (video.requestVideoFrameCallback) {
      if (frameCallbackRef.current !== null) return;
      frameCallbackRef.current = video.requestVideoFrameCallback(() => {
        frameCallbackRef.current = null;
        setHasFrame(true);
      });
    } else {
      // Safari versions without requestVideoFrameCallback: playing is the best available signal.
      setHasFrame(true);
    }
  }, []);

  const startPlayback = useCallback(() => {
    const video = videoRef.current;
    if (!enabled || !video || startedRef.current || notifiedRef.current) return;
    startedRef.current = true;
    setStatus('ready');
    video.playbackRate = INTRO_MEDIA.playbackRate;
    video.muted = !soundEnabledRef.current;
    setIsMuted(video.muted);

    const play = () => video.play().then(() => {
      setStatus('playing');
      clearTimeoutRef();
      showFirstPresentedFrame();
    });

    void play().catch(async () => {
      // Some browsers block audible autoplay: make one silent retry before failing open.
      if (!video.muted) {
        video.muted = true;
        setIsMuted(true);
        try {
          await video.play();
          setStatus('playing');
          clearTimeoutRef();
          showFirstPresentedFrame();
          return;
        } catch {
          // Fall through to the visible replay affordance.
        }
      }
      finish('blocked');
    });
  }, [clearTimeoutRef, enabled, finish, showFirstPresentedFrame]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!enabled) {
      video.pause();
      return;
    }

    notifiedRef.current = false;
    startedRef.current = false;
    setHasFrame(false);
    setProgress(0);
    setCurrentTime(0);
    setStatus('loading');
    try {
      video.currentTime = 0;
    } catch {
      // Some mobile browsers reject seeking until metadata has arrived; new loads start at zero.
    }
    video.muted = !soundEnabledRef.current;
    setIsMuted(video.muted);
    timeoutRef.current = window.setTimeout(() => finish('blocked'), INTRO_MEDIA.startupTimeoutMs);
    video.load();
    if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) startPlayback();

    return () => {
      clearTimeoutRef();
      clearFrameCallback();
      video.pause();
    };
  }, [clearFrameCallback, clearTimeoutRef, enabled, finish, replayKey, startPlayback]);

  const handlePlaying = useCallback(() => {
    setStatus('playing');
    clearTimeoutRef();
    showFirstPresentedFrame();
  }, [clearTimeoutRef, showFirstPresentedFrame]);

  const handleWaiting = useCallback(() => {
    if (!enabled || notifiedRef.current) return;
    setStatus('loading');
    clearTimeoutRef();
    timeoutRef.current = window.setTimeout(() => finish('blocked'), INTRO_MEDIA.stallTimeoutMs);
  }, [clearTimeoutRef, enabled, finish]);

  const handleProgress = useCallback(() => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0 || video.buffered.length === 0) return;
    const end = video.buffered.end(video.buffered.length - 1);
    setProgress(Math.min(100, Math.round((end / video.duration) * 100)));
  }, []);

  const handleTimeUpdate = useCallback(() => {
    if (videoRef.current) setCurrentTime(videoRef.current.currentTime);
  }, []);
  const handleEnded = useCallback(() => finish('ended'), [finish]);
  const handleError = useCallback(() => finish('error'), [finish]);
  const skipIntro = useCallback(() => finish('ended'), [finish]);

  const toggleSound = useCallback(() => {
    const video = videoRef.current;
    const nextEnabled = video ? video.muted : !soundEnabled;
    if (video) {
      video.muted = !nextEnabled;
      setIsMuted(video.muted);
      if (enabled && video.paused && status === 'blocked') void video.play().catch(() => finish('blocked'));
    }
    soundEnabledRef.current = nextEnabled;
    setSoundEnabled(nextEnabled);
    try {
      window.localStorage.setItem(INTRO_MEDIA.soundKey, nextEnabled ? 'yes' : 'no');
    } catch {
      // Private browsing can disable localStorage; audio control still works in-memory.
    }
  }, [enabled, finish, soundEnabled, status]);

  return {
    videoRef,
    status,
    hasFrame,
    progress,
    currentTime,
    soundEnabled,
    isMuted,
    startPlayback,
    handlePlaying,
    handleWaiting,
    handleProgress,
    handleTimeUpdate,
    handleEnded,
    handleError,
    skipIntro,
    toggleSound,
  };
}
