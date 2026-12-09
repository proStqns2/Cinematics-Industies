import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import esbuild from 'esbuild';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function loadHomeHero() {
  const source = read('src/components/workshops/HomeHero.tsx');
  const { code } = esbuild.transformSync(source, {
    loader: 'tsx',
    format: 'cjs',
    target: 'node22',
    jsx: 'automatic',
  });
  const module = { exports: {} };
  const localRequire = createRequire(import.meta.url);
  new Function('require', 'module', 'exports', code)(localRequire, module, module.exports);
  return module.exports.HomeHero;
}

function findButtonContaining(element, needle) {
  if (!element || typeof element !== 'object') return null;
  if (element.type === 'button') {
    const text = collectText(element.props.children);
    if (text.includes(needle)) return element;
  }
  const children = element.props?.children;
  for (const child of Array.isArray(children) ? children : [children]) {
    const result = findButtonContaining(child, needle);
    if (result) return result;
  }
  return null;
}

function collectText(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(' ');
  if (node && typeof node === 'object') return collectText(node.props?.children);
  return '';
}

test('Home Arduino CTA click routes into Advanced Modeling Arduino tab', () => {
  let selectedTab = null;
  const HomeHero = loadHomeHero();
  const tree = HomeHero({
    onNavigate() {},
    onStartBlankBuilder() {},
    onOpenArduinoStudio() { selectedTab = 'arduino'; },
  });
  const cta = findButtonContaining(tree, 'Arduino Studio · Spark');
  assert.ok(cta, 'Home hero exposes the Arduino Spark CTA');
  cta.props.onClick();
  assert.equal(selectedTab, 'arduino', 'click invokes Arduino Studio navigation');

  const homePage = read('src/components/workshops/HomePage.tsx');
  const app = read('src/App.tsx');
  const workshop = read('src/premium/AdvancedModelingWorkshop.tsx');
  assert.match(homePage, /onOpenArduinoStudio=\{\(\) => \(onOpenArduinoStudio \? onOpenArduinoStudio\(\) : onNavigate\('modeling'\)\)\}/);
  assert.match(app, /onOpenArduinoStudio=\{\(\) => handleOpenAdvancedModeling\('arduino'\)\}/);
  assert.match(app, /setModelingTab\(tab\)[\s\S]{0,240}setActiveWorkshop\('modeling'\)/);
  assert.match(workshop, /requestedTab=|setTab\(requestedTab\)/);
});

test('Home hero stays free of animated neural mesh and decorative cursor telemetry', () => {
  const homePage = read('src/components/workshops/HomePage.tsx');
  const hero = read('src/components/workshops/HomeHero.tsx');
  assert.doesNotMatch(homePage, /NeuralMeshCanvas|cursorHud|handleHeroMouseMove/);
  assert.doesNotMatch(hero, /NeuralMeshCanvas|tabular-nums|onMouseMove|useMotionValue|cursorHud|X:\\s*\{/i);
  assert.equal(fs.existsSync(path.join(ROOT, 'src/components/ui/NeuralMeshCanvas.tsx')), false);
});
