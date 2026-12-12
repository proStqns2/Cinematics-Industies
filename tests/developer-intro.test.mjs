import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';

const mediaDir = new URL('../public/media/intro/', import.meta.url);
const config = readFileSync(new URL('../src/config/intro.ts', import.meta.url), 'utf8');
const hook = readFileSync(new URL('../src/hooks/useIntroVideo.ts', import.meta.url), 'utf8');
const intro = readFileSync(new URL('../src/components/IntroCinematic.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const header = readFileSync(new URL('../src/components/TopNavHeader.tsx', import.meta.url), 'utf8');
const developerPage = readFileSync(new URL('../src/components/DeveloperPage.tsx', import.meta.url), 'utf8');
const deployConfig = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));

function topLevelAtoms(buffer) {
  const atoms = [];
  for (let offset = 0; offset + 8 <= buffer.length;) {
    const size32 = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const size = size32 === 1 ? Number(buffer.readBigUInt64BE(offset + 8)) : size32;
    assert.ok(size >= 8 && offset + size <= buffer.length, `invalid ${type} MP4 atom`);
    atoms.push({ type, offset });
    offset += size;
  }
  return atoms;
}

test('intro encodes are versioned, progressive, and within their transfer budgets', () => {
  const mp4 = readFileSync(new URL('intro.v1.1080.mp4', mediaDir));
  const mobile = readFileSync(new URL('intro.v1.720.mp4', mediaDir));
  const webm = readFileSync(new URL('intro.v1.1080.webm', mediaDir));
  const mobileWebm = readFileSync(new URL('intro.v1.720.webm', mediaDir));
  const poster = readFileSync(new URL('intro.v1.poster.webp', mediaDir));
  const posterEnd = readFileSync(new URL('intro.v1.poster-end.webp', mediaDir));

  assert.ok(statSync(new URL('intro.v1.1080.mp4', mediaDir).pathname).size <= 6 * 1024 * 1024);
  assert.ok(statSync(new URL('intro.v1.720.mp4', mediaDir).pathname).size <= 3 * 1024 * 1024);
  assert.ok(statSync(new URL('intro.v1.1080.webm', mediaDir).pathname).size <= 6 * 1024 * 1024);
  assert.ok(statSync(new URL('intro.v1.720.webm', mediaDir).pathname).size <= 3 * 1024 * 1024);
  assert.ok(poster.byteLength <= 60 * 1024);
  assert.ok(posterEnd.byteLength <= 60 * 1024);
  assert.equal(mp4.toString('ascii', 4, 8), 'ftyp');
  assert.equal(mobile.toString('ascii', 4, 8), 'ftyp');
  const atoms = topLevelAtoms(mp4);
  assert.ok(atoms.findIndex((atom) => atom.type === 'moov') < atoms.findIndex((atom) => atom.type === 'mdat'), 'MP4 metadata must precede media data for fast start');
  assert.deepEqual([...webm.subarray(0, 4)], [0x1a, 0x45, 0xdf, 0xa3]);
  assert.deepEqual([...mobileWebm.subarray(0, 4)], [0x1a, 0x45, 0xdf, 0xa3]);
  assert.equal(poster.toString('ascii', 0, 4), 'RIFF');
  assert.equal(poster.toString('ascii', 8, 12), 'WEBP');
  assert.equal(posterEnd.toString('ascii', 8, 12), 'WEBP');
});

test('central config selects compact and WebM variants and respects session/data-saving preferences', () => {
  assert.match(config, /video1080Mp4: '\/media\/intro\/intro\.v1\.1080\.mp4'/);
  assert.match(config, /video720Mp4: '\/media\/intro\/intro\.v1\.720\.mp4'/);
  assert.match(config, /video1080Webm: '\/media\/intro\/intro\.v1\.1080\.webm'/);
  assert.match(config, /video720Webm: '\/media\/intro\/intro\.v1\.720\.webm'/);
  assert.match(config, /intro\.v1\.poster-end\.webp/);
  assert.match(config, /max-width: 899px/);
  assert.match(config, /video\/webm; codecs=/);
  assert.match(config, /sessionStorage/);
  assert.match(config, /prefers-reduced-motion/);
  assert.match(config, /saveData/);
  assert.match(config, /startupTimeoutMs: 5000/);
});

test('cinematic intro shows the poster until a presented frame, has a 5-second fail-open, and offers accessible controls', () => {
  assert.match(hook, /requestVideoFrameCallback/);
  assert.match(hook, /startupTimeoutMs/);
  assert.match(hook, /stallTimeoutMs/);
  assert.match(hook, /video\.play\(\)/);
  assert.match(hook, /video\.muted = true/);
  assert.match(intro, /role="dialog"/);
  assert.match(intro, /aria-modal="true"/);
  assert.match(intro, /Activer le son de l’intro/);
  assert.match(intro, /Passer l’intro/);
  assert.match(intro, /event\.key === 'Escape'/);
  assert.match(intro, /event\.code === 'Space'/);
  assert.match(intro, /event\.key === 'Enter'/);
  assert.match(intro, /Math\.abs\(event\.clientX - touchStartXRef\.current\) > 72/);
  assert.match(intro, /minimized\.left/);
  assert.match(intro, /INTRO_MEDIA\.revealMs/);
  assert.match(intro, /center 43%/);
  assert.match(intro, /preload=\{isOpen && !posterOnly \? 'auto' : 'none'\}/);
});

test('the same intro manager persists for session replay beside the developer profile', () => {
  assert.match(app, /lazy\(\(\) =>\s*import\('\.\/components\/IntroCinematic'\)/);
  assert.match(app, /<IntroCinematic ref=\{introCinematicRef\}/);
  assert.match(header, /aria-label="Revoir l’introduction cinématique"/);
  assert.match(header, /intro\.v1\.poster-end\.webp/);
  assert.match(intro, /forwardRef<IntroCinematicHandle/);
  assert.match(intro, /replay: openIntro/);
  assert.match(developerPage, /event\.key === 'Escape'/);
});

test('intro assets receive immutable CDN cache headers and the encoding script documents the required master', () => {
  assert.ok(deployConfig.headers.some((rule) =>
    rule.source === '/media/intro/(.*)' && rule.headers.some((headerRule) =>
      headerRule.key === 'Cache-Control' && headerRule.value.includes('immutable'),
    ),
  ));
  const encode = readFileSync(new URL('../scripts/encode-intro.sh', import.meta.url), 'utf8');
  assert.match(encode, /scripts\/encode-intro\.sh \[path\/to\/MMM\.mp4\]/);
  assert.match(encode, /libx264 -preset slow -crf 21/);
  assert.match(encode, /libx264 -preset slow -crf 24/);
  assert.match(encode, /libvpx-vp9 -crf 32/);
  assert.match(encode, /intro\.v1\.720\.webm/);
  assert.match(encode, /poster-end/);
});
