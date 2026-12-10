import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

test('premium entrance overlay is limited to SI-CAD and SysML Advanced', () => {
  const theme = read('src/extensions/theme/useSiStudioTheme.ts');
  const overlay = read('src/extensions/theme/SparkTransitionOverlay.tsx');
  assert.match(theme, /PAGE_TRANSITION_DURATION_MS = 1120/);
  assert.match(theme, /nextWorkshop === 'si-cad' \|\| nextWorkshop === 'sysml-advanced'/);
  assert.match(theme, /if \(!isPremiumEntry\)[\s\S]{0,180}dismissActiveOverlay\(\)/);
  assert.match(overlay, /meta\.workshopId === 'si-cad' \|\| meta\.workshopId === 'sysml-advanced'/);
  assert.match(overlay, /meta\.workshopId === 'sysml-advanced'[\s\S]*sysml-advanced-blueprint\.png/);
  assert.equal(fs.existsSync(path.join(process.cwd(), 'public/images/sysml-advanced-blueprint.png')), true);
  assert.doesNotMatch(overlay, /CLIQUER OU ÉCHAP POUR PASSER|backdropFilter: 'blur\(/);
});

test('SysML Advanced is reachable inside the SysML group without duplicate desktop shortcuts', () => {
  const header = read('src/components/TopNavHeader.tsx');
  assert.match(header, /id: 'sysml-advanced', code: 'PRO', label: 'SysML Advanced'/);
  assert.match(header, /const isSysmlActive = activeWorkshop\.startsWith\('sysml-'\)/);
  assert.doesNotMatch(header, /onOpenSysmlAdvanced|onOpenSiCad/);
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
