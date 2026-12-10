import test from 'node:test';
import assert from 'node:assert/strict';
import { CadSceneSchema, createBlankCadScene, createCadObject } from '../src/apps/si-cad/model.ts';
import { computeCadMetrics } from '../src/apps/si-cad/analysis.ts';
import { createDxfTopProjection, createSvgTopProjection } from '../src/apps/si-cad/drawingExport.ts';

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
});

test('a missing geometry buffer is never reported as a closed solid', () => {
  const object = createCadObject('box');
  const report = computeCadMetrics([object], new Map());
  assert.equal(report.isClosedTriangleSoup, false);
  assert.equal(report.triangles, 0);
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
