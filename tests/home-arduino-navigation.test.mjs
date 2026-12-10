import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Home Arduino shortcut uses the real Advanced Modeling Arduino handler', () => {
  const hero = read('src/features/home/HomeHero.tsx');
  const home = read('src/features/home/HomePage.tsx');
  const app = read('src/App.tsx');
  const workshop = read('src/premium/AdvancedModelingWorkshop.tsx');
  assert.match(hero, /onClick=\{onOpenArduinoStudio\}/);
  assert.match(hero, /Arduino Studio/);
  assert.match(home, /onOpenArduinoStudio=\{onOpenArduinoStudio\}/);
  assert.match(app, /const handleHomeOpenArduinoStudio = useCallback\(\(\) => handleOpenAdvancedModeling\('arduino'\)/);
  assert.match(app, /setModelingTab\(tab\)[\s\S]{0,240}setActiveWorkshop\('modeling'\)/);
  assert.match(workshop, /requestedTab=|setTab\(requestedTab\)/);
});

test('Home hero loads the attached command image at high priority with one directional scrim', () => {
  const home = read('src/features/home/HomeHero.tsx');
  const css = read('src/index.css');
  assert.match(home, /\/images\/hero-ironman-command\.jpg/);
  assert.match(home, /fetchPriority="high"/);
  assert.match(home, /decoding="async"/);
  assert.equal((home.match(/home-hero-scrim/g) ?? []).length, 1);
  assert.match(css, /\.home-hero-scrim\s*\{\s*background:\s*linear-gradient\(90deg/);
  assert.doesNotMatch(home, /framer-motion|backdrop-blur-xl|onMouseMove|useMotionValue/);
});

test('Home stays memoized and real-time measurements are isolated to telemetry consumers', () => {
  const app = read('src/App.tsx');
  const home = read('src/features/home/HomePage.tsx');
  const context = read('src/features/home/HomeRuntimeContext.tsx');
  const telemetry = read('src/features/home/HomeTelemetryDock.tsx');
  assert.match(home, /export const HomePage = memo\(HomePageView\)/);
  assert.match(app, /HomeRuntimeContext\.Provider value=\{homeRuntimeSnapshot\}/);
  assert.match(app, /const homeRuntimeSnapshot = useMemo\(/);
  assert.match(context, /createContext<HomeRuntimeSnapshot \| null>/);
  assert.match(telemetry, /export const HomeTelemetryDock = memo/);
  assert.match(telemetry, /collectRuntimeDiagnostics\(project, hasGeminiKey, liveEnabled\)/);
});
