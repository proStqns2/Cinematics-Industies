import assert from 'node:assert/strict';
import test from 'node:test';
import { playIntroWithSound, setVideoMuted } from '../src/utils/introPlayback.ts';

function mockVideo(play) {
  return { muted: true, volume: 0.4, play };
}

test('starts the embedded soundtrack and restores full volume', async () => {
  const video = mockVideo(async () => {});
  assert.equal(await playIntroWithSound(video), 'playing');
  assert.equal(video.muted, false);
  assert.equal(video.volume, 1);
});

test('falls back to muted playback only when autoplay is blocked', async () => {
  let calls = 0;
  const video = mockVideo(async () => {
    calls += 1;
    if (calls === 1) throw { name: 'NotAllowedError' };
  });
  assert.equal(await playIntroWithSound(video), 'muted');
  assert.equal(calls, 2);
  assert.equal(video.muted, true);
});

test('does not retry a non-autoplay playback failure', async () => {
  let calls = 0;
  const video = mockVideo(async () => {
    calls += 1;
    throw { name: 'NotSupportedError' };
  });
  assert.equal(await playIntroWithSound(video), 'failed');
  assert.equal(calls, 1);
});

test('respects an explicitly preferred mute', async () => {
  const video = mockVideo(async () => {});
  assert.equal(await playIntroWithSound(video, true), 'muted');
  assert.equal(video.muted, true);
});

test('keeps the DOM mute property and volume in sync', () => {
  const video = mockVideo(async () => {});
  setVideoMuted(video, true);
  assert.equal(video.muted, true);
  setVideoMuted(video, false);
  assert.equal(video.muted, false);
  assert.equal(video.volume, 1);
});
