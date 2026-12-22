import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Arduino entry stays available and opens only the Arabic maintenance state', () => {
  const hero = read('src/features/home/HomeHero.tsx');
  const home = read('src/features/home/HomePage.tsx');
  const app = read('src/App.tsx');
  const workshop = read('src/premium/AdvancedModelingWorkshop.tsx');
  const header = read('src/components/TopNavHeader.tsx');
  assert.match(hero, /onClick=\{onOpenArduinoStudio\}/);
  assert.match(hero, /<span lang="ar" dir="rtl">قيد الصيانة<\/span>/);
  assert.match(hero, /aria-label="Arduino Studio — قيد الصيانة"/);
  assert.match(home, /onOpenArduinoStudio=\{onOpenArduinoStudio\}/);
  assert.match(app, /const handleHomeOpenArduinoStudio = useCallback\(\(\) => handleOpenAdvancedModeling\('arduino'\)/);
  assert.match(app, /setModelingTab\(tab\)[\s\S]{0,240}setActiveWorkshop\('modeling'\)/);
  assert.match(workshop, /requestedTab=|setTab\(requestedTab\)/);
  const maintenanceStart = workshop.indexOf("if (tab === 'arduino')");
  const maintenanceScreen = workshop.slice(maintenanceStart, workshop.indexOf("\n  return (\n    <ProWorkstationShell", maintenanceStart));
  assert.match(maintenanceScreen, /<h1[^>]*>قيد الصيانة<\/h1>/);
  assert.doesNotMatch(maintenanceScreen, /<img|button/);
  assert.match(header, /onOpenAdvancedModeling\('arduino'\)/);
  assert.match(header, /<span lang="ar" dir="rtl" className="font-mono text-\[11px\] tracking-wide">قيد الصيانة<\/span>/);
});

test('the copied baseline keeps its original logo and routes SI-Systems without replacing SI-CAD', () => {
  const header = read('src/components/TopNavHeader.tsx');
  const app = read('src/App.tsx');
  const routing = read('src/router/workspaceRouting.ts');
  const workshop = read('src/premium/AdvancedModelingWorkshop.tsx');
  assert.match(header, /src=\{isDoomActive \? '\/si-spark-crest\.svg' : '\/brand-logo\.png'\}/);
  assert.match(header, /onOpenAdvancedModeling\?: \(tab\?: 'sicad' \| 'simlab' \| 'ide3d' \| 'arduino'\)/);
  assert.match(header, /onOpenAdvancedModeling\('simlab'\)/);
  assert.match(routing, /path === '\/si-simlab'/);
  assert.match(workshop, /AdvancedModelingTab = 'sicad' \| 'simlab' \| 'ide3d' \| 'arduino'/);
  assert.match(workshop, /requestedTab = 'sicad'/);
  assert.match(workshop, /<SiSystemsStudio/);
  assert.match(workshop, /<SiCadStudio/);
});

test('Home hero loads the attached command image at high priority with one directional scrim', () => {
  const home = read('src/features/home/HomeHero.tsx');
  const css = read('src/index.css');
  assert.match(home, /\/home-bg\.jpg/);
  assert.match(home, /fetchPriority="high"/);
  assert.match(home, /decoding="async"/);
  assert.equal((home.match(/home-hero-scrim/g) ?? []).length, 1);
  assert.match(css, /\.home-hero-scrim\s*\{\s*background:\s*linear-gradient\((?:to right|90deg|100deg)/);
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
