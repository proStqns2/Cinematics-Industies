import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';

const introPath = new URL('../public/videos/MMM.mp4', import.meta.url);
const posterPath = new URL('../public/videos/MMM-poster.jpg', import.meta.url);
const component = readFileSync(new URL('../src/components/DeveloperPage.tsx', import.meta.url), 'utf8');

test('developer intro uses the optimized MMM clip and its matching poster', () => {
  const video = readFileSync(introPath);
  assert.equal(statSync(introPath).size, 2_979_452);
  assert.equal(createHash('sha256').update(video).digest('hex'), '9b058388cfc418dfff4a60fb6331755341ebde1e3642fce85c8f703659dfef19');
  assert.ok(statSync(posterPath).size > 10_000);
  assert.match(component, /const INTRO_VIDEO = '\/videos\/MMM\.mp4'/);
  assert.match(component, /poster="\/videos\/MMM-poster\.jpg"/);
  assert.match(component, /preload="metadata"/);
  assert.doesNotMatch(component, /\/videos\/111\.mp4/);
});

test('developer intro preserves the complete frame and fades smoothly into the developer page', () => {
  assert.match(component, /object-contain object-center/);
  assert.match(component, /INTRO_FADE_MS = 720/);
  assert.match(component, /INTRO_PLAYBACK_RATE = 1\.08/);
  assert.match(component, /onEnded=\{beginReveal\}/);
  assert.match(component, /animate=\{\{ opacity: introPhase === 'fading' \? 0 : 1 \}\}/);
  assert.match(component, /prefersReducedMotion\(\) \? 'revealed' : 'playing'/);
  assert.match(component, /INTRO_STARTUP_TIMEOUT_MS = 12000/);
});

test('developer intro has a clear manual escape and fails open when media cannot load', () => {
  assert.match(component, /onError=\{handleVideoError\}/);
  assert.match(component, /onStalled=\{handleVideoWaiting\}/);
  assert.match(component, /INTRO_FALLBACK_MS = 7000/);
  assert.match(component, /Les étoiles s’alignent/);
  assert.match(component, /Passer l’intro/);
});
