import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

test('SI-Systems replaces only the SI-SimLab tab and composes the existing 3D IDE', () => {
  const workshop = read('src/premium/AdvancedModelingWorkshop.tsx');
  const studio = read('src/premium/si-systems/SiSystemsStudio.tsx');
  const app = read('src/App.tsx');
  const routing = read('src/router/workspaceRouting.ts');

  assert.match(workshop, /import\('\.\/si-systems\/SiSystemsStudio'\)/);
  assert.match(workshop, /02 · SI-Systems/);
  assert.match(workshop, /<SiSystemsStudio[\s\S]*?onSendToSiCad=\{handleSendFromIdeToCad\}/);
  assert.doesNotMatch(workshop, /import\('\.\/simlab\/SiSimLabStudio'\)/);
  assert.match(studio, /<SiSystemsWorkbench/);
  assert.match(read('src/premium/si-systems/SiSystemsWorkbench.tsx'), /<SceneViewport3D/);
  assert.match(routing, /path === '\/si-systems' \|\| path === '\/si-simlab'/);
  assert.match(app, /tab === 'simlab' \? '\/si-systems' : '\/'/);

  // The legacy engine sources and standalone IDE tab remain intact.
  assert.ok(fs.existsSync(path.join(process.cwd(), 'src/premium/simlab/SiSimLabStudio.tsx')));
  assert.match(workshop, /03 · IDE Pro 3D/);
  assert.match(workshop, /tab === 'ide3d'/);
});

test('mechanism lab is lazy, versioned with the scene, uses a worker solver and is gated for rollout', () => {
  const workbench = read('src/premium/si-systems/SiSystemsWorkbench.tsx');
  const scene = read('src/premium/si-systems/model/SceneSchema.ts');
  const joints = read('src/premium/si-systems/kinematics/MechanismSchema.ts');
  const solver = read('src/premium/si-systems/kinematics/PlanarSolver.ts');
  assert.match(workbench, /lazy\(\(\) => import\('\.\/kinematics\/MechanismLab'\)/);
  assert.match(workbench, /VITE_SI_MECHANISM_LAB/);
  assert.match(workbench, /\.silab\.json/);
  assert.match(scene, /schemaVersion: z\.union\(\[z\.literal\(1\), z\.literal\(2\)\]\)/);
  assert.match(scene, /mechanism: MechanismSchema/);
  for (const type of ['pivot', 'glissiere', 'pivot_glissant', 'helicoidale', 'rotule', 'lineaire_annulaire', 'lineaire_rectiligne', 'ponctuelle', 'appui_plan', 'encastrement']) assert.ok(joints.includes(`'${type}'`));
  assert.match(solver, /Newton–Raphson/);
  assert.match(read('src/premium/si-systems/kinematics/MechanismLab.tsx'), /new Worker\(new URL\('\.\/solver\.worker\.ts'/);
});

test('Godot remains optional and sandboxed; immutable path and export directions are documented', () => {
  const launcher = read('src/premium/godot/GodotWebLauncher.tsx');
  assert.match(launcher, /sandbox="allow-scripts"/);
  assert.match(launcher, /SI_GODOT_READY/);
  assert.match(launcher, /\/godot\/v1\/index\.html/);
  assert.match(read('docs/si-systems/godot-web-export.md'), /public\/godot\/v1\/index\.html/);
  const vercel = JSON.parse(read('vercel.json'));
  assert.ok(vercel.headers.some((rule) => rule.source === '/godot/v1/(.*)'));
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
