import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

test('every main workspace keeps its transition; PRO entries use the shorter technical choreography', () => {
  const theme = read('src/extensions/theme/useSiStudioTheme.ts');
  const overlay = read('src/extensions/theme/SparkTransitionOverlay.tsx');
  assert.match(theme, /STANDARD_PAGE_TRANSITION_DURATION_MS = 2000/);
  assert.match(theme, /PAGE_TRANSITION_DURATION_MS = 1120/);
  assert.match(theme, /const duration = isPremiumEntry \? PAGE_TRANSITION_DURATION_MS : STANDARD_PAGE_TRANSITION_DURATION_MS/);
  assert.match(theme, /nextWorkshop === 'si-cad' \|\| nextWorkshop === 'sysml-advanced'/);
  assert.match(overlay, /duration: isFadingOut \? \(isPremiumWorkshop \? 0\.24 : 0\.56\)/);
  assert.match(overlay, /meta\.workshopId === 'sysml-advanced'[\s\S]*sysml-advanced-blueprint\.png/);
  assert.doesNotMatch(overlay, /if \(!isPremiumWorkshop\) return null/);
  assert.equal(fs.existsSync(path.join(process.cwd(), 'public/images/sysml-advanced-blueprint.png')), true);
});

test('SI-CAD and SysML Advanced are direct top-level destinations beside the Advanced Modeling folder and SI-Spark', () => {
  const header = read('src/components/TopNavHeader.tsx');
  const sysmlItems = header.slice(header.indexOf('const SYSML_ITEMS'), header.indexOf('const PROJECT_ITEMS'));
  assert.match(header, /onClick=\{\(\) => navClick\('si-cad'\)\}[\s\S]{0,160}label="SI-CAD"/);
  assert.match(header, /onClick=\{\(\) => navClick\('sysml-advanced'\)\}[\s\S]{0,180}label="SysML Advanced"/);
  assert.doesNotMatch(sysmlItems, /sysml-advanced/);
  assert.match(header, /const isSysmlActive = activeWorkshop\.startsWith\('sysml-'\)/);
  assert.doesNotMatch(header, /onOpenSysmlAdvanced|onOpenSiCad/);
});

test('site settings has a persistent route and the header shortcut stays adjacent to the account', () => {
  const app = read('src/App.tsx');
  const header = read('src/components/TopNavHeader.tsx');
  const settingsPage = read('src/components/settings/SiteSettingsPage.tsx');
  assert.match(app, /path === '\/settings' \? 'settings'/);
  assert.match(app, /activeWorkshop === 'settings'[\s\S]*<SiteSettingsPage/);
  assert.match(header, /navClick\('settings'\)[\s\S]*Paramètres du site/);
  assert.match(settingsPage, /onOpenApiSettings/);
  assert.match(settingsPage, /onOpenLiveCommandDeck/);
  assert.match(settingsPage, /onToggleTheme/);
});

test('SysML Advanced migrates schema-validated local projects to IndexedDB with a local fallback', () => {
  const app = read('src/apps/sysml-advanced/SysMLAdvancedApp.tsx');
  assert.match(app, /from 'idb-keyval'/);
  assert.match(app, /INDEXED_DB_KEY/);
  assert.match(app, /SysMLAdvancedProjectSchema\.parse\(candidate\)/);
  assert.match(app, /setStorageDriver\('localStorage'\)/);
  assert.match(app, /idbSet\(INDEXED_DB_KEY, projects\)/);
});

test('SysML Advanced panels can be toggled as narrow-screen drawers and by bracket keys', () => {
  const app = read('src/apps/sysml-advanced/SysMLAdvancedApp.tsx');
  const css = read('src/apps/sysml-advanced/sysml-advanced.css');
  assert.match(app, /absolute inset-y-0 left-0 z-20 flex w-\[min\(16rem,42vw\)\]/);
  assert.match(app, /absolute inset-y-0 right-0 z-20 flex w-\[min\(270px,82vw\)\]/);
  assert.match(app, /event\.key === '\['[\s\S]*setLeftOpen/);
  assert.match(app, /event\.key === '\]'[\s\S]*setRightOpen/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});
