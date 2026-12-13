import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CadSceneSchema, createBlankCadScene, createCadObject } from '../src/apps/si-cad/model.ts';
import { computeCadMetrics } from '../src/apps/si-cad/analysis.ts';
import { createDxfTopProjection, createSvgTopProjection } from '../src/apps/si-cad/drawingExport.ts';
import * as THREE from 'three';

function cubeSoup() {
  const faces = [
    [[-1,-1,1],[1,-1,1],[1,1,1], [-1,-1,1],[1,1,1],[-1,1,1]],
    [[-1,-1,-1],[1,1,-1],[1,-1,-1], [-1,-1,-1],[-1,1,-1],[1,1,-1]],
    [[1,-1,-1],[1,1,-1],[1,1,1], [1,-1,-1],[1,1,1],[1,-1,1]],
    [[-1,-1,-1],[-1,1,1],[-1,1,-1], [-1,-1,-1],[-1,-1,1],[-1,1,1]],
    [[-1,1,-1],[-1,1,1],[1,1,1], [-1,1,-1],[1,1,1],[1,1,-1]],
    [[-1,-1,-1],[1,-1,1],[-1,-1,1], [-1,-1,-1],[1,-1,-1],[1,-1,1]],
  ];
  return new Float32Array(faces.flat(1).flat());
}

test('new SI CAD scenes start empty and satisfy the versioned schema', () => {
  const scene = createBlankCadScene();
  assert.equal(scene.objects.length, 0);
  assert.equal(scene.operators.length, 0);
  assert.equal(CadSceneSchema.safeParse(scene).success, true);
});

test('scene schema rejects invalid transforms and malformed mesh data', () => {
  const scene = createBlankCadScene();
  const object = createCadObject('box');
  object.transform.scale[1] = 0;
  scene.objects.push(object);
  assert.equal(CadSceneSchema.safeParse(scene).success, false);
});

test('mesh audit integrates closed cube volume, surface area, mass and topology', () => {
  const object = createCadObject('mesh', '2 mm cube');
  const positions = cubeSoup();
  object.meshPositions = Array.from(positions);
  const report = computeCadMetrics([object], new Map([[object.id, positions]]));
  assert.equal(report.triangles, 12);
  assert.equal(report.boundaryEdges, 0);
  assert.equal(report.nonManifoldEdges, 0);
  assert.equal(report.isClosedTriangleSoup, true);
  assert.ok(Math.abs(report.volumeMm3 - 8) < 1e-6);
  assert.ok(Math.abs(report.surfaceAreaMm2 - 24) < 1e-6);
  assert.ok(Math.abs(report.massKg - 0.0000216) < 1e-9);
  assert.deepEqual(report.centerOfMassMm, [0, 0, 0]);
  for (const moment of report.inertiaDiagonalKgMm2) assert.ok(Math.abs(moment - 1.44e-5) < 1e-10);
  assert.ok(Math.abs(report.principalMomentsKgMm2[0] - 1.44e-5) < 1e-10);
  assert.deepEqual(report.inertiaTensorKgMm2.map((row) => row.map((value) => Math.round(value * 1e12))), [
    [14400000, 0, 0], [0, 14400000, 0], [0, 0, 14400000],
  ]);
});

test('faceted cylinder mesh integrates analytic volume, centroid and axial inertia', () => {
  const object = createCadObject('mesh', 'Cylinder R2 h5');
  const geometry = new THREE.CylinderGeometry(2, 2, 5, 128, 1, false).toNonIndexed();
  const attribute = geometry.getAttribute('position');
  const positions = new Float32Array(attribute.count * 3);
  for (let index = 0; index < attribute.count; index += 1) {
    positions[index * 3] = attribute.getX(index);
    positions[index * 3 + 1] = attribute.getY(index);
    positions[index * 3 + 2] = attribute.getZ(index);
  }
  geometry.dispose();
  const report = computeCadMetrics([object], new Map([[object.id, positions]]));
  const expectedVolume = 0.5 * 128 * 4 * Math.sin((2 * Math.PI) / 128) * 5;
  assert.ok(Math.abs(report.volumeMm3 - expectedVolume) < 1e-4);
  assert.ok(Math.abs(report.centerOfMassMm[1]) < 1e-6);
  assert.ok(Math.abs(report.inertiaDiagonalKgMm2[1] / report.massKg - 2) < 0.002);
  assert.equal(report.isClosedTriangleSoup, true);
});

test('signed-tetrahedron sphere volume and inertia agree with analytic values within 0.5 percent', () => {
  const object = createCadObject('mesh', 'R10 sphere');
  const geometry = new THREE.SphereGeometry(10, 64, 32).toNonIndexed();
  const attribute = geometry.getAttribute('position');
  const positions = new Float32Array(attribute.count * 3);
  for (let index = 0; index < attribute.count; index += 1) {
    positions[index * 3] = attribute.getX(index);
    positions[index * 3 + 1] = attribute.getY(index);
    positions[index * 3 + 2] = attribute.getZ(index);
  }
  geometry.dispose();
  const report = computeCadMetrics([object], new Map([[object.id, positions]]));
  const exactVolumeMm3 = (4 / 3) * Math.PI * 10 ** 3;
  assert.equal(report.isClosedTriangleSoup, true);
  assert.ok(Math.abs(report.volumeMm3 / exactVolumeMm3 - 1) < 0.005);
  assert.ok(Math.abs(report.centerOfMassMm[0]) < 1e-5);
  assert.ok(Math.abs(report.centerOfMassMm[1]) < 1e-5);
  assert.ok(Math.abs(report.centerOfMassMm[2]) < 1e-5);
  for (const moment of report.inertiaDiagonalKgMm2) {
    assert.ok(Math.abs(moment / report.massKg / (0.4 * 10 ** 2) - 1) < 0.005);
  }
});

test('a missing geometry buffer is never reported as a closed solid', () => {
  const object = createCadObject('box');
  const report = computeCadMetrics([object], new Map());
  assert.equal(report.isClosedTriangleSoup, false);
  assert.equal(report.triangles, 0);
});

test('SI-CAD UI does not present the unvalidated STEP generator as a working export button', () => {
  const studio = fs.readFileSync(new URL('../src/premium/si-cad/SiCadStudio.tsx', import.meta.url), 'utf8');
  assert.match(studio, /STEP désactivé : export B-Rep AP214 non validé/);
  assert.doesNotMatch(studio, /fetchServerExport\('step_ap214', true\)/);
  assert.doesNotMatch(studio, /\['step_ap214',\s*'STEP AP214'\]/);
});

test('drawing exports are generated from the actual projected mesh triangles', () => {
  const object = createCadObject('mesh', 'test & bracket');
  const positions = cubeSoup();
  const geometry = new Map([[object.id, positions]]);
  const svg = createSvgTopProjection([object], geometry, 'test bracket');
  const dxf = createDxfTopProjection([object], geometry);
  assert.match(svg, /^<\?xml/);
  assert.match(svg, /top mesh projection/);
  assert.match(svg, /<path d=/);
  assert.match(dxf, /\$INSUNITS/);
  assert.match(dxf, /LINE/);
  assert.match(dxf, /EOF/);
});
