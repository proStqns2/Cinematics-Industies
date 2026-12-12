import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

test('SI-Systems replaces only the SI-SimLab tab and composes the existing 3D IDE', () => {
  const workshop = read('src/premium/AdvancedModelingWorkshop.tsx');
  const studio = read('src/premium/si-systems/SiSystemsStudio.tsx');
  const app = read('src/App.tsx');

  assert.match(workshop, /import\('\.\/si-systems\/SiSystemsStudio'\)/);
  assert.match(workshop, /02 · SI-Systems/);
  assert.match(workshop, /<SiSystemsStudio[\s\S]*?onSendToSiCad=\{handleSendFromIdeToCad\}/);
  assert.doesNotMatch(workshop, /import\('\.\/simlab\/SiSimLabStudio'\)/);
  assert.match(studio, /<SiSystemsWorkbench/);
  assert.match(read('src/premium/si-systems/SiSystemsWorkbench.tsx'), /<SceneViewport3D/);
  assert.match(app, /path === '\/si-systems' \|\| path === '\/si-simlab'/);
  assert.match(app, /tab === 'simlab' \? '\/si-systems' : '\/'/);

  // The legacy engine sources and standalone IDE tab remain intact.
  assert.ok(fs.existsSync(path.join(process.cwd(), 'src/premium/simlab/SiSimLabStudio.tsx')));
  assert.match(workshop, /03 · IDE Pro 3D/);
  assert.match(workshop, /tab === 'ide3d'/);
});

test('SI-Systems labels only implemented runtime capabilities as active', () => {
  const studio = read('src/premium/si-systems/SiSystemsStudio.tsx');
  assert.match(studio, /JavaScript[\s\S]*?Worker \+ iframe opaque \+ CSP · scène/);
  assert.match(studio, /TypeScript[\s\S]*?Transpilation worker \+ exécution isolée/);
  assert.match(studio, /GLSL[\s\S]*?pas encore reliée à cette scène/);
  assert.match(studio, /C# · Python · GDScript · WGSL[\s\S]*?runtimes non configurés/);
  const core = read('src/premium/si-systems/core/SystemsCore.ts');
  assert.match(core, /\['csharp', 'C#'\][\s\S]*?status: 'unavailable'/);
  assert.match(core, /No Godot runtime is configured/);
});
