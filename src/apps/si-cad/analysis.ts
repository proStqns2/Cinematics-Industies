import * as THREE from 'three';
import type { CadObject } from './model';

export interface CadMetricReport {
  vertices: number;
  edges: number;
  triangles: number;
  boundaryEdges: number;
  nonManifoldEdges: number;
  volumeMm3: number;
  surfaceAreaMm2: number;
  massKg: number;
  boundsMm: [number, number, number];
  centerOfMassMm: [number, number, number];
  inertiaDiagonalKgMm2: [number, number, number];
  isClosedTriangleSoup: boolean;
}

function quantizedPoint(x: number, y: number, z: number): string {
  return `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;
}

export function computeCadMetrics(objects: CadObject[], geometries: Map<string, Float32Array>): CadMetricReport {
  const worldBounds = new THREE.Box3();
  const point = new THREE.Vector3();
  const edgeCounts = new Map<string, number>();
  let signedVolume = 0;
  let surfaceArea = 0;
  let vertices = 0;
  let triangles = 0;
  let totalMassKg = 0;
  const objectMass: Array<{ mass: number; center: THREE.Vector3; dims: THREE.Vector3 }> = [];

  for (const object of objects) {
    if (!object.visible || object.suppressed) continue;
    const positions = geometries.get(object.id);
    if (!positions || positions.length < 9) continue;
    const transform = new THREE.Matrix4().compose(
      new THREE.Vector3(...object.transform.position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...object.transform.rotation.map((value) => THREE.MathUtils.degToRad(value)) as [number, number, number])),
      new THREE.Vector3(...object.transform.scale),
    );
    const localBounds = new THREE.Box3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    let objectVolume = 0;
    let objectArea = 0;
    const objectCentroidNumerator = new THREE.Vector3();
    for (let offset = 0; offset < positions.length; offset += 9) {
      a.fromArray(positions, offset).applyMatrix4(transform);
      b.fromArray(positions, offset + 3).applyMatrix4(transform);
      c.fromArray(positions, offset + 6).applyMatrix4(transform);
      worldBounds.expandByPoint(a);
      worldBounds.expandByPoint(b);
      worldBounds.expandByPoint(c);
      localBounds.expandByPoint(a);
      localBounds.expandByPoint(b);
      localBounds.expandByPoint(c);
      e1.subVectors(b, a);
      e2.subVectors(c, a);
      const area = e1.clone().cross(e2).length() / 2;
      objectArea += area;
      const tetraVolume = a.dot(b.clone().cross(c)) / 6;
      objectVolume += tetraVolume;
      objectCentroidNumerator.add(a.clone().add(b).add(c).multiplyScalar(tetraVolume / 4));

      const trianglePoints = [a, b, c];
      for (let edge = 0; edge < 3; edge += 1) {
        const p0 = trianglePoints[edge];
        const p1 = trianglePoints[(edge + 1) % 3];
        const k0 = quantizedPoint(p0.x, p0.y, p0.z);
        const k1 = quantizedPoint(p1.x, p1.y, p1.z);
        const key = k0 < k1 ? `${k0}|${k1}` : `${k1}|${k0}`;
        edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
      }
    }
    const volume = Math.abs(objectVolume);
    const mass = volume * 1e-9 * object.densityKgM3;
    const bounds = localBounds.getSize(new THREE.Vector3());
    const center = Math.abs(objectVolume) > 1e-12
      ? objectCentroidNumerator.multiplyScalar(1 / objectVolume)
      : localBounds.getCenter(new THREE.Vector3());
    totalMassKg += mass;
    objectMass.push({ mass, center, dims: bounds });
    signedVolume += volume;
    surfaceArea += objectArea;
    triangles += positions.length / 9;
    vertices += positions.length / 3;
  }

  const boundaryEdges = [...edgeCounts.values()].filter((count) => count === 1).length;
  const nonManifoldEdges = [...edgeCounts.values()].filter((count) => count > 2).length;
  const centerOfMass = new THREE.Vector3();
  if (totalMassKg > 0) {
    for (const item of objectMass) centerOfMass.addScaledVector(item.center, item.mass / totalMassKg);
  }
  let ixx = 0; let iyy = 0; let izz = 0;
  for (const item of objectMass) {
    const [x, y, z] = item.dims.toArray();
    const dx = item.center.x - centerOfMass.x;
    const dy = item.center.y - centerOfMass.y;
    const dz = item.center.z - centerOfMass.z;
    ixx += (item.mass / 12) * (y * y + z * z) + item.mass * (dy * dy + dz * dz);
    iyy += (item.mass / 12) * (x * x + z * z) + item.mass * (dx * dx + dz * dz);
    izz += (item.mass / 12) * (x * x + y * y) + item.mass * (dx * dx + dy * dy);
  }
  const bounds = worldBounds.isEmpty() ? new THREE.Vector3() : worldBounds.getSize(new THREE.Vector3());
  const volumeMm3 = signedVolume;
  return {
    vertices, edges: edgeCounts.size, triangles, boundaryEdges, nonManifoldEdges,
    volumeMm3, surfaceAreaMm2: surfaceArea, massKg: totalMassKg,
    boundsMm: bounds.toArray() as [number, number, number],
    centerOfMassMm: centerOfMass.toArray() as [number, number, number],
    inertiaDiagonalKgMm2: [ixx, iyy, izz],
    isClosedTriangleSoup: triangles > 0 && boundaryEdges === 0 && nonManifoldEdges === 0 && volumeMm3 > 0,
  };
}

export function createAsciiStl(objects: CadObject[], geometries: Map<string, Float32Array>, name: string): string {
  const lines = [`solid ${name.replace(/[^a-z0-9_-]/gi, '_')}`];
  const vector = new THREE.Vector3();
  for (const object of objects) {
    if (!object.visible || object.suppressed) continue;
    const positions = geometries.get(object.id);
    if (!positions) continue;
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(...object.transform.position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...object.transform.rotation.map((value) => THREE.MathUtils.degToRad(value)) as [number, number, number])),
      new THREE.Vector3(...object.transform.scale),
    );
    for (let i = 0; i < positions.length; i += 9) {
      const a = new THREE.Vector3().fromArray(positions, i).applyMatrix4(matrix);
      const b = new THREE.Vector3().fromArray(positions, i + 3).applyMatrix4(matrix);
      const c = new THREE.Vector3().fromArray(positions, i + 6).applyMatrix4(matrix);
      vector.subVectors(b, a).cross(c.clone().sub(a)).normalize();
      lines.push(` facet normal ${vector.x} ${vector.y} ${vector.z}`, '  outer loop');
      for (const vertex of [a, b, c]) lines.push(`   vertex ${vertex.x} ${vertex.y} ${vertex.z}`);
      lines.push('  endloop', ' endfacet');
    }
  }
  lines.push(`endsolid ${name.replace(/[^a-z0-9_-]/gi, '_')}`);
  return lines.join('\n');
}
