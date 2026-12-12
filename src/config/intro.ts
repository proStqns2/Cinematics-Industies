export const INTRO_MEDIA = {
  video1080Mp4: '/media/intro/intro.v1.1080.mp4',
  video720Mp4: '/media/intro/intro.v1.720.mp4',
  video1080Webm: '/media/intro/intro.v1.1080.webm',
  video720Webm: '/media/intro/intro.v1.720.webm',
  poster: '/media/intro/intro.v1.poster.webp',
  posterEnd: '/media/intro/intro.v1.poster-end.webp',
  sessionKey: 'si-studio:intro:v1:played',
  soundKey: 'si-studio:intro:sound-enabled',
  soundDefault: false,
  startupTimeoutMs: 5000,
  stallTimeoutMs: 5000,
  endHoldMs: 300,
  revealMs: 900,
  playbackRate: 1.08,
  // 48 × 27 blurred WebP; stays tiny while the full poster is fetched.
  blurPlaceholder: 'data:image/webp;base64,UklGRm4AAABXRUJQVlA4IGIAAABwBQCdASowABsAP0mUuVWwKyWpNVgIAgApCWUAyrQWbofGy6l5ujEgFEx0CfD3kNSXstzAAP7o2Noc52PYyCjRKi7gPuV7hiGZ3PKs6fs/tBUEpV9xGCMOE02OiWUQKAAAAA==',
} as const;

export type IntroStatus = 'idle' | 'loading' | 'ready' | 'playing' | 'ended' | 'blocked' | 'error';

interface ConnectionHints {
  saveData?: boolean;
  effectiveType?: string;
}

interface ExtendedNavigator extends Navigator {
  connection?: ConnectionHints;
  deviceMemory?: number;
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function prefersDataSaving(): boolean {
  if (typeof navigator === 'undefined') return false;
  const connection = (navigator as ExtendedNavigator).connection;
  return Boolean(connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? ''));
}

export function shouldAutoPlayIntro(): boolean {
  if (typeof window === 'undefined' || prefersReducedMotion() || prefersDataSaving()) return false;
  const forceIntro = new URLSearchParams(window.location.search).get('intro') === '1';
  if (forceIntro) return true;
  try {
    return window.sessionStorage.getItem(INTRO_MEDIA.sessionKey) !== 'yes';
  } catch {
    return true;
  }
}

export function chooseIntroSource(): { src: string; type: string } {
  if (typeof window === 'undefined') return { src: INTRO_MEDIA.video1080Mp4, type: 'video/mp4' };

  const nav = navigator as ExtendedNavigator;
  const compact = window.matchMedia('(max-width: 899px)').matches
    || prefersDataSaving()
    || (nav.deviceMemory !== undefined && nav.deviceMemory <= 4)
    || (nav.hardwareConcurrency !== undefined && nav.hardwareConcurrency <= 4);
  const probe = document.createElement('video');
  if (probe.canPlayType('video/webm; codecs="vp9, opus"')) {
    return compact
      ? { src: INTRO_MEDIA.video720Webm, type: 'video/webm' }
      : { src: INTRO_MEDIA.video1080Webm, type: 'video/webm' };
  }
  return compact
    ? { src: INTRO_MEDIA.video720Mp4, type: 'video/mp4' }
    : { src: INTRO_MEDIA.video1080Mp4, type: 'video/mp4' };
}
