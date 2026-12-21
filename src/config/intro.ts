export interface IntroVideoSources {
  primary: string;
  fallback: string;
  poster: string;
  fallbackPoster: string;
}

/** Versioned production names are preferred; the existing, healthy MMM files remain a safe fallback. */
export function getIntroVideoSources(): IntroVideoSources {
  const connection = typeof navigator === 'undefined'
    ? undefined
    : (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  const compact = typeof window !== 'undefined' && (window.matchMedia('(max-width: 899px)').matches
    || connection?.saveData === true
    || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? ''));
  // Use assets that are actually present in this checkout. Version the URL with a
  // query token until the separately-mastered intro.v1.* uploads exist; this avoids
  // a guaranteed 404 on the startup path while retaining immutable CDN caching.
  // Vidéo d'introduction réelle « Docteur Doom » (dr doom vidio.mp4) — primaire.
  const doom = '/videos/doom-intro.mp4?v=2';
  return compact
    ? { primary: doom, fallback: '/videos/MMM-mobile.mp4?v=1', poster: '/videos/MMM-poster.jpg?v=1', fallbackPoster: '/videos/MMM-poster.jpg' }
    : { primary: doom, fallback: '/videos/MMM.mp4?v=1', poster: '/videos/MMM-poster.jpg?v=1', fallbackPoster: '/videos/MMM-poster.jpg' };
}

/** Warm the browser HTTP cache only when the page is idle; skip data-saving connections. */
export function prewarmIntroVideo(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => undefined;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (connection?.saveData || ['slow-2g', '2g'].includes(connection?.effectiveType ?? '')) return () => undefined;

  const sources = getIntroVideoSources();
  let link: HTMLLinkElement | null = null;
  const idle = window as Window & {
    requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number;
    cancelIdleCallback?: (handle: number) => void;
  };
  const start = () => {
    link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'video';
    link.href = sources.primary;
    link.type = 'video/mp4';
    link.setAttribute('fetchpriority', 'low');
    link.onerror = () => {
      if (!link) return;
      link.href = sources.fallback;
    };
    document.head.appendChild(link);
  };
  const id = idle.requestIdleCallback ? idle.requestIdleCallback(start, { timeout: 2500 }) : window.setTimeout(start, 1200);
  return () => {
    if (idle.cancelIdleCallback) idle.cancelIdleCallback(id);
    else window.clearTimeout(id);
    link?.remove();
  };
}
