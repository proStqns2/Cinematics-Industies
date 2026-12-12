import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';

const introPath = new URL('../public/videos/111.mp4', import.meta.url);
const component = readFileSync(new URL('../src/components/DeveloperPage.tsx', import.meta.url), 'utf8');

test('developer intro uses the exact Dr Doom 111.mp4 source without transcoding', () => {
  const video = readFileSync(introPath);
  assert.equal(statSync(introPath).size, 12_755_399);
  assert.equal(createHash('sha256').update(video).digest('hex'), '2dc5718bc0bb03c8bca65dc5cf35c3786b1a4fb7cf68797eae7a996bce3a886c');
  assert.match(component, /const INTRO_VIDEO = '\/videos\/111\.mp4'/);
});

test('developer intro preserves the complete portrait frame and fades smoothly into the developer page', () => {
  assert.match(component, /object-contain object-center/);
  assert.match(component, /INTRO_FADE_MS = 620/);
  assert.match(component, /onEnded=\{beginReveal\}/);
  assert.match(component, /animate=\{\{ opacity: introPhase === 'fading' \? 0 : 1 \}\}/);
  assert.match(component, /prefersReducedMotion\(\) \? 'revealed' : 'playing'/);
  assert.doesNotMatch(component, /dr-doom-arrival(?:-4k)?\.mp4/);
});
