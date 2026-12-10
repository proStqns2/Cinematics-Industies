import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

test('Advanced Modeling primary navigation opens SI-CAD immediately; chevron remains a separate engine menu', () => {
  const nav = read('src/components/TopNavHeader.tsx');
  const primaryLabel = nav.indexOf('aria-label="Ouvrir Advanced Modeling dans SI-CAD 3D"');
  const primaryButtonStart = nav.lastIndexOf('<button', primaryLabel);
  const primaryButton = nav.slice(primaryButtonStart, nav.indexOf('</button>', primaryLabel));
  assert.match(primaryButton, /onOpenAdvancedModeling\('sicad'\)/);
  const menuLabel = nav.indexOf('aria-label="Afficher les moteurs Advanced Modeling"');
  const menuButtonStart = nav.lastIndexOf('<button', menuLabel);
  const menuButton = nav.slice(menuButtonStart, nav.indexOf('</button>', menuLabel));
  assert.match(menuButton, /setOpenMenu\(\(m\) => \(m === 'modeling' \? null : 'modeling'\)\)/);
  const sparkBridge = read('src/components/workshops/CinematicsSparkWorkshop.tsx');
  assert.match(sparkBridge, /aria-label="Ouvrir Advanced Modeling dans SI-CAD 3D"/);
  assert.doesNotMatch(sparkBridge, /hidden items-center gap-1\.5 rounded-xl border border-\[#00F0FF\]\/40/);
});

test('Blender scene handoff exports a real GLB and SI-CAD gives an honest .blend workflow', () => {
  const addon = read('tools/blender/si_studio_exporter.py');
  assert.match(addon, /bpy\.ops\.export_scene\.gltf\([\s\S]*export_format="GLB"/);
  assert.match(addon, /class EXPORT_SCENE_OT_si_studio_glb/);
  assert.match(addon, /TOPBAR_MT_file_export\.append/);
  const cad = read('src/premium/si-cad/SiCadStudio.tsx');
  assert.match(cad, /extension === 'blend'[\s\S]*?\.glb/);
  assert.match(cad, /accept="\.stl,\.obj,\.glb,\.gltf,\.json,\.blend"/);
  const importer = read('src/premium/si-cad/cadGeometryBuilder.ts');
  assert.match(importer, /ext === 'glb' \|\| ext === 'gltf'/);
  assert.match(importer, /format: ext as 'glb' \| 'gltf'/);
});

test('SI-Spark uses a full-bleed first-use DOOM artwork and its new vector crest', () => {
  const backdrop = read('src/components/spark/DoomSparkBackdrop.tsx');
  assert.match(backdrop, /return v === null \? true : v === '1'/);
  assert.match(backdrop, /si-spark-doom-background\.jpg/);
  assert.match(backdrop, /fixed inset-0 z-0 h-screen w-screen/);
  assert.ok(fs.existsSync(path.join(process.cwd(), 'public/si-spark-doom-background.jpg')));
  assert.ok(fs.existsSync(path.join(process.cwd(), 'public/si-spark-crest.svg')));
  const css = read('src/extensions/design-system/modeling-workbenches.css');
  assert.match(css, /\.si-header-tools \.si-header-health/);
  assert.match(css, /\.si-header-tools \.si-header-qc/);
  assert.match(css, /prefers-reduced-motion/);
});
