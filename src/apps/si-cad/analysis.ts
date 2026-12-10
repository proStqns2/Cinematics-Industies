import * as THREE from 'three';
import type { CadObject } from './model';

export type CadInertiaTensor = [
  [number, number, number],
  [number, number, number],
  [number, number, number],
];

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
  inertiaTensorKgMm2: CadInertiaTensor;
  principalMomentsKgMm2: [number, number, number];
  isClosedTriangleSoup: boolean;
}

function quantizedPoint(x: number, y: number, z: number): string {
  return `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;
}

function principalMoments(tensor: CadInertiaTensor): [number, number, number] {
  // Jacobi rotations for the real symmetric 3×3 inertia tensor.
  const a = tensor.map((row) => [...row]) as CadInertiaTensor;
  for (let iteration = 0; iteration < 16; iteration += 1) {
    let p = 0; let q = 1;
    if (Math.abs(a[0][2]) > Math.abs(a[p][q])) { p = 0; q = 2; }
    if (Math.abs(a[1][2]) > Math.abs(a[p][q])) { p = 1; q = 2; }
    if (Math.abs(a[p][q]) < 1e-14) break;
    const angle = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
    const c = Math.cos(angle); const s = Math.sin(angle);
    const app = c * c * a[p][p] - 2 * s * c * a[p][q] + s * s * a[q][q];
    const aqq = s * s * a[p][p] + 2 * s * c * a[p][q] + c * c * a[q][q];
    for (let k = 0; k < 3; k += 1) {
      if (k === p || k === q) continue;
      const akp = c * a[k][p] - s * a[k][q];
      const akq = s * a[k][p] + c * a[k][q];
      a[k][p] = a[p][k] = akp;
      a[k][q] = a[q][k] = akq;
    }
    a[p][p] = app; a[q][q] = aqq; a[p][q] = a[q][p] = 0;
  }
  return [a[0][0], a[1][1], a[2][2]].sort((x, y) => x - y) as [number, number, number];
}

/** Integrates signed tetrahedra from the actual transformed triangle soup (millimetres). */
export function computeCadMetrics(objects: CadObject[], geometries: Map<string, Float32Array>): CadMetricReport {
  const worldBounds = new THREE.Box3();
  const edgeCounts = new Map<string, number>();
  let volumeMm3 = 0;
  let surfaceAreaMm2 = 0;
  let vertices = 0;
  let triangles = 0;
  let totalMassKg = 0;
  const firstMomentKgMm: [number, number, number] = [0, 0, 0];
  // Origin inertia tensor accumulated from tetrahedral second moments.
  let ixxO = 0; let iyyO = 0; let izzO = 0;
  let ixyO = 0; let iyzO = 0; let izxO = 0;

  for (const object of objects) {
    if (!object.visible || object.suppressed) continue;
    const positions = geometries.get(object.id);
    if (!positions || positions.length < 9) continue;
    const transform = new THREE.Matrix4().compose(
      new THREE.Vector3(...object.transform.position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...object.transform.rotation.map((value) => THREE.MathUtils.degToRad(value)) as [number, number, number])),
      new THREE.Vector3(...object.transform.scale),
    );
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const cross = new THREE.Vector3();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    let objectSignedVolume = 0;
    let objectArea = 0;
    let firstX = 0; let firstY = 0; let firstZ = 0;
    let xx = 0; let yy = 0; let zz = 0; let xy = 0; let yz = 0; let zx = 0;
    for (let offset = 0; offset + 8 < positions.length; offset += 9) {
      a.fromArray(positions, offset).applyMatrix4(transform);
      b.fromArray(positions, offset + 3).applyMatrix4(transform);
      c.fromArray(positions, offset + 6).applyMatrix4(transform);
      worldBounds.expandByPoint(a); worldBounds.expandByPoint(b); worldBounds.expandByPoint(c);
      e1.subVectors(b, a); e2.subVectors(c, a);
      cross.crossVectors(e1, e2);
      objectArea += cross.length() / 2;
      const tetra = a.dot(cross) / 6;
      objectSignedVolume += tetra;
      firstX += tetra * (a.x + b.x + c.x) / 4;
      firstY += tetra * (a.y + b.y + c.y) / 4;
      firstZ += tetra * (a.z + b.z + c.z) / 4;

      // Exact second moments of a tetrahedron with vertices (0, a, b, c).
      const sx = a.x + b.x + c.x; const sy = a.y + b.y + c.y; const sz = a.z + b.z + c.z;
      xx += tetra / 20 * (sx * sx + a.x * a.x + b.x * b.x + c.x * c.x);
      yy += tetra / 20 * (sy * sy + a.y * a.y + b.y * b.y + c.y * c.y);
      zz += tetra / 20 * (sz * sz + a.z * a.z + b.z * b.z + c.z * c.z);
      xy += tetra / 20 * (sx * sy + a.x * a.y + b.x * b.y + c.x * c.y);
      yz += tetra / 20 * (sy * sz + a.y * a.z + b.y * b.z + c.y * c.z);
      zx += tetra / 20 * (sz * sx + a.z * a.x + b.z * b.x + c.z * c.x);

      const points = [a, b, c];
      for (let edge = 0; edge < 3; edge += 1) {
        const p0 = points[edge]; const p1 = points[(edge + 1) % 3];
        const k0 = quantizedPoint(p0.x, p0.y, p0.z); const k1 = quantizedPoint(p1.x, p1.y, p1.z);
        const key = k0 < k1 ? `${k0}|${k1}` : `${k1}|${k0}`;
        edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
      }
    }

    // Imported solids may have either winding. Normalize the complete object to positive volume.
    const orientation = objectSignedVolume < 0 ? -1 : 1;
    const absVolume = Math.abs(objectSignedVolume);
    const densityKgPerMm3 = object.densityKgM3 * 1e-9;
    const mass = absVolume * densityKgPerMm3;
    volumeMm3 += absVolume;
    surfaceAreaMm2 += objectArea;
    totalMassKg += mass;
    firstMomentKgMm[0] += firstX * orientation * densityKgPerMm3;
    firstMomentKgMm[1] += firstY * orientation * densityKgPerMm3;
    firstMomentKgMm[2] += firstZ * orientation * densityKgPerMm3;
    ixxO += (yy + zz) * orientation * densityKgPerMm3;
    iyyO += (xx + zz) * orientation * densityKgPerMm3;
    izzO += (xx + yy) * orientation * densityKgPerMm3;
    ixyO -= xy * orientation * densityKgPerMm3;
    iyzO -= yz * orientation * densityKgPerMm3;
    izxO -= zx * orientation * densityKgPerMm3;
    triangles += Math.floor(positions.length / 9);
    vertices += Math.floor(positions.length / 3);
  }

  const boundaryEdges = [...edgeCounts.values()].filter((count) => count === 1).length;
  const nonManifoldEdges = [...edgeCounts.values()].filter((count) => count > 2).length;
  const center: [number, number, number] = totalMassKg > 0
    ? firstMomentKgMm.map((moment) => moment / totalMassKg) as [number, number, number]
    : [0, 0, 0];
  const [gx, gy, gz] = center;
  const inertiaTensor: CadInertiaTensor = [
    [ixxO - totalMassKg * (gy * gy + gz * gz), ixyO + totalMassKg * gx * gy, izxO + totalMassKg * gx * gz],
    [ixyO + totalMassKg * gx * gy, iyyO - totalMassKg * (gx * gx + gz * gz), iyzO + totalMassKg * gy * gz],
    [izxO + totalMassKg * gx * gz, iyzO + totalMassKg * gy * gz, izzO - totalMassKg * (gx * gx + gy * gy)],
  ];
  const bounds = worldBounds.isEmpty() ? new THREE.Vector3() : worldBounds.getSize(new THREE.Vector3());
  return {
    vertices, edges: edgeCounts.size, triangles, boundaryEdges, nonManifoldEdges,
    volumeMm3, surfaceAreaMm2, massKg: totalMassKg,
    boundsMm: bounds.toArray() as [number, number, number],
    centerOfMassMm: center,
    inertiaDiagonalKgMm2: [inertiaTensor[0][0], inertiaTensor[1][1], inertiaTensor[2][2]],
    inertiaTensorKgMm2: inertiaTensor,
    principalMomentsKgMm2: principalMoments(inertiaTensor),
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
    for (let i = 0; i + 8 < positions.length; i += 9) {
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
