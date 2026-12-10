import * as THREE from 'three';
import {
  ADDITION,
  Brush,
  Evaluator,
  INTERSECTION,
  SUBTRACTION,
} from 'three-bvh-csg';

export type CsgOpKind = 'union' | 'subtract' | 'intersect';

export interface CsgComputeResult {
  geometry: THREE.BufferGeometry;
  positions: number[];
  normals: number[];
  triangles: number;
  volumeMm3: number;
  surfaceAreaMm2: number;
  centerOffset: [number, number, number];
  durationMs: number;
}

const sharedEvaluator = new Evaluator();
sharedEvaluator.useGroups = false;
sharedEvaluator.attributes = ['position', 'normal'];

/**
 * Ensures any Three.js BufferGeometry has clean non-indexed position + normal attributes
 * compatible with `three-bvh-csg` Brush and Three.js STL/OBJ/GLB exporters.
 */
export function prepareGeometryForCsg(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source.clone();
  const pos = g.getAttribute('position');
  if (!pos || pos.count === 0) {
    g.dispose();
    throw new Error('Géométrie source vide pour opération booléenne CSG.');
  }

  // Strip stray attributes that could disagree between Brush A and Brush B
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal') {
      g.deleteAttribute(attrName);
    }
  }
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  g.clearGroups();
  return g;
}

/**
 * Bakes `geometry.drawRange` into a compact non-indexed BufferGeometry so
 * `STLExporter`, `OBJExporter`, and `GLTFExporter` export the exact boolean mesh.
 */
export function bakeDrawRangeToCleanGeometry(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIdx = raw.index ? raw.toNonIndexed() : raw.clone();
  const posAttr = nonIdx.getAttribute('position');
  const start = Math.max(0, nonIdx.drawRange.start || 0);
  const count =
    nonIdx.drawRange.count === Infinity || nonIdx.drawRange.count <= 0
      ? posAttr.count - start
      : Math.min(posAttr.count - start, nonIdx.drawRange.count);

  const safeVerts = Math.floor(count / 3) * 3;
  const outPos = new Float32Array(safeVerts * 3);
  for (let i = 0; i < safeVerts; i += 1) {
    const idx = start + i;
    outPos[i * 3] = posAttr.getX(idx);
    outPos[i * 3 + 1] = posAttr.getY(idx);
    outPos[i * 3 + 2] = posAttr.getZ(idx);
  }

  nonIdx.dispose();
  const clean = new THREE.BufferGeometry();
  clean.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  clean.computeVertexNormals();
  clean.computeBoundingBox();
  clean.computeBoundingSphere();
  return clean;
}

/**
 * Exact signed mesh volume (mm³) & surface area (mm²) from closed triangle soup.
 */
export function computeExactMeshMassProps(geo: THREE.BufferGeometry): {
  volumeMm3: number;
  surfaceAreaMm2: number;
  triangles: number;
} {
  const pos = geo.getAttribute('position');
  if (!pos) return { volumeMm3: 0, surfaceAreaMm2: 0, triangles: 0 };

  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const cross = new THREE.Vector3();

  let signedVol = 0;
  let area = 0;
  const tris = Math.floor(pos.count / 3);
  for (let t = 0; t < tris; t += 1) {
    const i = t * 3;
    v0.fromBufferAttribute(pos, i);
    v1.fromBufferAttribute(pos, i + 1);
    v2.fromBufferAttribute(pos, i + 2);
    cross.crossVectors(v1, v2);
    signedVol += v0.dot(cross) / 6;
    e1.subVectors(v1, v0);
    e2.subVectors(v2, v0);
    cross.crossVectors(e1, e2);
    area += cross.length() * 0.5;
  }

  return {
    volumeMm3: Math.abs(signedVol),
    surfaceAreaMm2: area,
    triangles: tris,
  };
}

/**
 * Evaluates a real 3D CSG Boolean operation (`union` / `subtract` / `intersect`)
 * between two Three.js meshes in world space using `three-bvh-csg`.
 * Returns a centered, clean, serializable BufferGeometry + world center offset.
 */
export function evaluateCsgBoolean(
  geoA: THREE.BufferGeometry,
  posA: [number, number, number],
  rotDegA: [number, number, number],
  geoB: THREE.BufferGeometry,
  posB: [number, number, number],
  rotDegB: [number, number, number],
  op: CsgOpKind
): CsgComputeResult {
  const t0 = performance.now();
  const prepA = prepareGeometryForCsg(geoA);
  const prepB = prepareGeometryForCsg(geoB);

  const brushA = new Brush(prepA);
  brushA.position.set(posA[0], posA[1], posA[2]);
  brushA.rotation.set(
    THREE.MathUtils.degToRad(rotDegA[0]),
    THREE.MathUtils.degToRad(rotDegA[1]),
    THREE.MathUtils.degToRad(rotDegA[2])
  );
  brushA.updateMatrixWorld(true);

  const brushB = new Brush(prepB);
  brushB.position.set(posB[0], posB[1], posB[2]);
  brushB.rotation.set(
    THREE.MathUtils.degToRad(rotDegB[0]),
    THREE.MathUtils.degToRad(rotDegB[1]),
    THREE.MathUtils.degToRad(rotDegB[2])
  );
  brushB.updateMatrixWorld(true);

  const csgOp =
    op === 'union' ? ADDITION : op === 'intersect' ? INTERSECTION : SUBTRACTION;

  let evaluated: Brush | THREE.Mesh;
  try {
    evaluated = sharedEvaluator.evaluate(brushA, brushB, csgOp);
  } finally {
    prepA.dispose();
    prepB.dispose();
  }

  const clean = bakeDrawRangeToCleanGeometry(evaluated.geometry);
  evaluated.geometry.dispose();

  if ((clean.getAttribute('position')?.count ?? 0) < 3) {
    clean.dispose();
    throw new Error(
      op === 'intersect'
        ? 'Les deux solides ne se chevauchent pas — intersection vide.'
        : 'Résultat booléen vide (le solide outil recouvre entièrement la cible).'
    );
  }

  // Re-center result geometry so gizmo & rotations pivot cleanly around its bounding center
  clean.computeBoundingBox();
  const center = new THREE.Vector3();
  clean.boundingBox?.getCenter(center);
  clean.translate(-center.x, -center.y, -center.z);
  clean.computeVertexNormals();
  clean.computeBoundingBox();

  const stats = computeExactMeshMassProps(clean);
  const posArr = Array.from(clean.getAttribute('position').array as Float32Array);
  const normArr = Array.from(clean.getAttribute('normal').array as Float32Array);

  return {
    geometry: clean,
    positions: posArr,
    normals: normArr,
    triangles: stats.triangles,
    volumeMm3: Math.round(stats.volumeMm3 * 10) / 10,
    surfaceAreaMm2: Math.round(stats.surfaceAreaMm2 * 10) / 10,
    centerOffset: [
      Number(center.x.toFixed(2)),
      Number(center.y.toFixed(2)),
      Number(center.z.toFixed(2)),
    ],
    durationMs: Math.round((performance.now() - t0) * 10) / 10,
  };
}
