export type IntroPlaybackResult = 'playing' | 'muted' | 'failed';

/** Browser autoplay rejections are recoverable by retrying the same intro muted. */
export function isAutoplayBlocked(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'NotAllowedError'
  );
}

/** Keep the DOM property and React state in sync, including a usable volume. */
export function setVideoMuted(video: HTMLVideoElement, muted: boolean): void {
  video.muted = muted;
  if (!muted) video.volume = 1;
}

/**
 * Start an intro with its embedded soundtrack whenever the browser allows it.
 * A preferred mute is respected; otherwise an autoplay block falls back to muted
 * playback instead of skipping the intro. The caller decides what to do on failure.
 */
export async function playIntroWithSound(
  video: HTMLVideoElement,
  preferredMuted = false,
): Promise<IntroPlaybackResult> {
  setVideoMuted(video, preferredMuted);

  if (preferredMuted) {
    try {
      await video.play();
      return 'muted';
    } catch {
      return 'failed';
    }
  }

  try {
    await video.play();
    return 'playing';
  } catch (error) {
    if (!isAutoplayBlocked(error)) return 'failed';
  }

  // Muted autoplay is allowed by browser policy and keeps the intro available.
  setVideoMuted(video, true);
  try {
    await video.play();
    return 'muted';
  } catch {
    return 'failed';
  }
}
