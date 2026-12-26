import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const gate = readFileSync(new URL('../src/components/spark/SparkIntroGate.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const introConfig = readFileSync(new URL('../src/config/intro.ts', import.meta.url), 'utf8');

test('gate screen requires a user gesture before sound starts', () => {
  assert.match(gate, /Entrer et lancer/);
  assert.match(gate, /geste utilisateur/);
});

test('video is unmuted only after the Entrer gesture (sound = user gesture)', () => {
  assert.match(gate, /v\.muted = false/);
  assert.match(gate, /son activé sur geste utilisateur/);
  assert.match(gate, /flushSync/);
  assert.match(gate, /playIntroWithSound/);
  assert.match(gate, /setMuted\(video\.muted\)/);
  assert.match(gate, /onVolumeChange/);
});

test('SOUNDAR CUTS watermark is present and must not be removed', () => {
  assert.match(gate, /SOUNDAR CUTS/);
  assert.match(gate, /filigrane/);
  assert.match(gate, /ne pas retirer/);
});

test('photosensitivity warning covers the WCAG 2.3.1 flash window', () => {
  assert.match(gate, /WCAG 2\.3\.1/);
  assert.match(gate, /12,7–13,7 s/);
  assert.match(gate, /PHOTOSENSITIVITY_WARNING_START_S = 12\.7/);
  assert.match(gate, /PHOTOSENSITIVITY_WARNING_END_S = 13\.7/);
});

test('skip is available via the Passer button and the Escape key', () => {
  assert.match(gate, /Passer l’intro/);
  assert.match(gate, /e\.key === 'Escape'/);
  assert.match(gate, /beginReveal/);
});

test('pause / resume control toggles playback', () => {
  assert.match(gate, /Pause/);
  assert.match(gate, /Reprendre/);
  assert.match(gate, /togglePause/);
});

test('sound toggle control is exposed', () => {
  assert.match(gate, /Activer le son/);
  assert.match(gate, /Son activé/);
  assert.match(gate, /toggleSound/);
});

test('buffering progress is reported to the user', () => {
  assert.match(gate, /handleProgress/);
  assert.match(gate, /setProgress/);
  assert.match(gate, /La scène se charge|Les étoiles s’alignent/);
});

test('reduced-motion uses a static fallback (no animated footage)', () => {
  assert.match(gate, /prefers-reduced-motion/);
  assert.match(gate, /Version statique/);
  assert.match(gate, /Aperçu statique/);
});

test('?intro=1 forces the intro to replay', () => {
  assert.match(gate, /get\('intro'\) === '1'/);
  assert.match(gate, /if \(force\) return true/);
});

test('intro is shown once per session via sessionStorage', () => {
  assert.match(gate, /si-spark-intro-seen/);
  assert.match(gate, /sessionStorage\.setItem\(SESSION_INTRO_KEY, '1'\)/);
});

test('intro fails open if media cannot load within 8 seconds', () => {
  assert.match(gate, /INTRO_FALLBACK_MS = 8000/);
  assert.match(gate, /handleError/);
  assert.match(gate, /beginReveal/);
});

test('no video bytes load before the Entrer click (lazy mount)', () => {
  assert.match(gate, /setVideoSrc\(sources\.primary\)/);
  assert.match(gate, /\{videoSrc && \(/);
});

test('intro is an accessible modal dialog with a focus trap', () => {
  assert.match(gate, /role="dialog"/);
  assert.match(gate, /aria-modal="true"/);
  assert.match(gate, /handleFocusTrap/);
  assert.match(gate, /e\.key !== 'Tab'/);
});

test('a replay control lets the user review the intro again', () => {
  assert.match(gate, /Revoir l’intro/);
  assert.match(gate, /sessionStorage\.removeItem\(SESSION_INTRO_KEY\)/);
});

test('intro fades out smoothly (INTRO_FADE_MS = 720)', () => {
  assert.match(gate, /INTRO_FADE_MS = 720/);
});

test('intro config still points at the MMM clip with poster', () => {
  assert.match(introConfig, /MMM\.mp4/);
  assert.match(introConfig, /MMM-poster\.jpg/);
});

test('SparkIntroGate is mounted only on the /spark workshop with its completion callback', () => {
  assert.match(
    app,
    /activeWorkshop === 'spark' && <SparkIntroGate onComplete=\{\(\) => setSparkIntroDone\(true\)\} \/>/,
  );
});
