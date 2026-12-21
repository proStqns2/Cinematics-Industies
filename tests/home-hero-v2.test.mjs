import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('home hero v2 is the default landing with a legacy rollback path', () => {
  const hero = read('src/features/home/HomeHero.tsx');
  // Redesigned landing (HomeHeroV2) is the default since 123c295f; opt OUT via
  // VITE_HOME_HERO_V2=false, or force a variant in dev with ?homeHero=v2|legacy.
  assert.match(hero, /VITE_HOME_HERO_V2 !== 'false'/);
  assert.match(hero, /import\.meta\.env\.DEV[\s\S]*homeHero/);
  assert.match(hero, /<HomeHeroLegacy/);
  assert.match(hero, /<HomeHeroV2/);
});

test('home hero v2 presents the mechanical value and routes its primary action to the existing builder', () => {
  const hero = read('src/features/home/HomeHeroV2.tsx');
  const page = read('src/features/home/HomePage.tsx');
  assert.match(hero, /Du mécanisme paramétrique au schéma cinématique/);
  assert.match(hero, /six topologies et 20 liaisons normalisées ISO 3952/);
  assert.match(hero, /onClick=\{\(\) => onStartBlankBuilder\(\)\}/);
  assert.match(hero, /href="#home-workshops"/);
  assert.match(page, /id="home-workshops" tabIndex=\{-1\}/);
  assert.doesNotMatch(hero, /Ouvrir SI-Spark IA/);
});

test('startup health derives provider counts from one response instead of serial API probes', () => {
  const app = read('src/App.tsx');
  assert.match(app, /fetch\('\/api\/v1\/health'/);
  assert.match(app, /configuredProviderCount/);
  assert.doesNotMatch(app, /fetch\('\/api\/v1\/llm\/providers'/);
});

test('home hero v2 uses the real optimized workshop preview asset', () => {
  const hero = read('src/features/home/HomeHeroV2.tsx');
  const asset = fs.readFileSync(path.join(root, 'public/images/si-studio-kinematics-preview.webp'));
  assert.match(hero, /src="\/images\/si-studio-kinematics-preview\.webp"/);
  assert.equal(asset.toString('ascii', 0, 4), 'RIFF');
  assert.equal(asset.toString('ascii', 8, 12), 'WEBP');
  assert.ok(asset.length < 50_000, `preview asset should stay below 50 KB; got ${asset.length}`);
});
