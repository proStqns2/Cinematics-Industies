import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';

const introPath = new URL('../public/videos/MMM.mp4', import.meta.url);
const mobileIntroPath = new URL('../public/videos/MMM-mobile.mp4', import.meta.url);
const posterPath = new URL('../public/videos/MMM-poster.jpg', import.meta.url);
const component = readFileSync(new URL('../src/components/DeveloperPage.tsx', import.meta.url), 'utf8');
const introConfig = readFileSync(new URL('../src/config/intro.ts', import.meta.url), 'utf8');

test('developer intro uses the Dr Doom clip with optimized MMM fallbacks and matching poster', () => {
  const video = readFileSync(introPath);
  assert.equal(statSync(introPath).size, 2_979_452);
  assert.equal(createHash('sha256').update(video).digest('hex'), '9b058388cfc418dfff4a60fb6331755341ebde1e3642fce85c8f703659dfef19');
  const mobileVideo = readFileSync(mobileIntroPath);
  assert.equal(statSync(mobileIntroPath).size, 951_961);
  assert.equal(createHash('sha256').update(mobileVideo).digest('hex'), 'b8c8117a1353dff3ac01ef03f7db9dc192d142adc2f2c9697efc774b6ad32260');
  assert.ok(statSync(posterPath).size > 10_000);
  // Phase 5 : le clip Dr Doom est primaire ; les MMM optimisés restent les fallbacks.
  assert.match(introConfig, /doom-intro\.mp4\?v=2/);
  assert.match(introConfig, /primary: doom/);
  assert.match(introConfig, /fallback: '\/videos\/MMM-mobile\.mp4\?v=1'/);
  assert.match(introConfig, /fallback: '\/videos\/MMM\.mp4\?v=1'/);
  assert.match(introConfig, /MMM-mobile\.mp4/);
  assert.match(introConfig, /MMM\.mp4/);
  assert.match(component, /poster=\{introPoster\}/);
  assert.match(introConfig, /poster: '\/videos\/MMM-poster\.jpg\?v=1'/);
  assert.match(introConfig, /fallbackPoster: '\/videos\/MMM-poster\.jpg'/);
  assert.match(component, /preload="auto"/);
  assert.doesNotMatch(component, /\/videos\/111\.mp4/);
});

test('developer intro preserves the complete frame and fades smoothly into the developer page', () => {
  assert.match(component, /object-contain object-center/);
  assert.match(component, /INTRO_FADE_MS = 720/);
  assert.match(component, /INTRO_PLAYBACK_RATE = 1\.08/);
  assert.match(component, /onEnded=\{beginReveal\}/);
  assert.match(component, /animate=\{\{ opacity: introPhase === 'fading' \? 0 : 1 \}\}/);
  assert.match(component, /shouldPlayIntro\(\)/);
  assert.match(component, /INTRO_STARTUP_TIMEOUT_MS = 4000/);
  assert.match(component, /aria-valuenow=\{videoProgress\}/);
  assert.match(component, /onProgress=\{handleVideoProgress\}/);
  assert.match(component, /connection\?\.saveData/);
  assert.match(introConfig, /requestIdleCallback/);
  assert.match(component, /requestVideoFrameCallback/);
  assert.match(component, /SESSION_INTRO_KEY/);
  assert.match(component, /Rejouer l’intro/);
  assert.match(component, /Créateur et développeur de SI-STUDIO/);
  assert.match(component, /outils numériques pour la cinématique et l’ingénierie des systèmes/);
});

test('developer intro has a clear manual escape and fails open when media cannot load', () => {
  assert.match(component, /onError=\{handleVideoError\}/);
  assert.match(component, /onStalled=\{handleVideoWaiting\}/);
  assert.match(component, /INTRO_FALLBACK_MS = 7000/);
  assert.match(component, /Les étoiles s’alignent/);
  assert.match(component, /Passer l’intro/);
});

test('developer intro uses the embedded soundtrack with a synchronized sound control', () => {
  assert.match(component, /playIntroWithSound/);
  assert.match(component, /setVideoMuted/);
  assert.match(component, /mutePreferenceRef/);
  assert.match(component, /onVolumeChange/);
  assert.match(component, /aria-pressed=\{!isMuted\}/);
});
