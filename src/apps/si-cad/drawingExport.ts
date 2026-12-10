import * as THREE from 'three';
import type { CadObject } from './model';

function worldPositionSoup(object: CadObject, positions: Float32Array): Float32Array {
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...object.transform.position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...object.transform.rotation.map((value) => THREE.MathUtils.degToRad(value)) as [number, number, number])),
    new THREE.Vector3(...object.transform.scale),
  );
  const output = positions.slice();
  const vertex = new THREE.Vector3();
  for (let i = 0; i < output.length; i += 3) vertex.fromArray(output, i).applyMatrix4(matrix).toArray(output, i);
  return output;
}

function projectedMeshes(objects: CadObject[], geometries: Map<string, Float32Array>) {
  return objects.filter((object) => object.visible && !object.suppressed && geometries.has(object.id)).map((object) => ({
    name: object.name,
    color: object.color,
    points: worldPositionSoup(object, geometries.get(object.id)!),
  }));
}

export function createSvgTopProjection(objects: CadObject[], geometries: Map<string, Float32Array>, title: string): string {
  const meshes = projectedMeshes(objects, geometries);
  const all = meshes.flatMap((mesh) => Array.from({ length: mesh.points.length / 3 }, (_, index) => [mesh.points[index * 3], mesh.points[index * 3 + 1]] as const));
  if (!all.length) throw new Error('Aucun maillage à projeter.');
  const minX = Math.min(...all.map(([x]) => x));
  const maxX = Math.max(...all.map(([x]) => x));
  const minY = Math.min(...all.map(([, y]) => y));
  const maxY = Math.max(...all.map(([, y]) => y));
  const pad = Math.max(4, Math.max(maxX - minX, maxY - minY) * 0.08);
  const width = Math.max(1, maxX - minX + pad * 2);
  const height = Math.max(1, maxY - minY + pad * 2);
  const paths = meshes.map((mesh) => {
    const segments: string[] = [];
    for (let i = 0; i + 8 < mesh.points.length; i += 9) {
      const x1 = mesh.points[i], y1 = mesh.points[i + 1];
      const x2 = mesh.points[i + 3], y2 = mesh.points[i + 4];
      const x3 = mesh.points[i + 6], y3 = mesh.points[i + 7];
      segments.push(`M${x1.toFixed(4)} ${(-y1).toFixed(4)}L${x2.toFixed(4)} ${(-y2).toFixed(4)}L${x3.toFixed(4)} ${(-y3).toFixed(4)}Z`);
    }
    const label = mesh.name.replace(/[<>&"']/g, '');
    return `<g stroke="${mesh.color}" stroke-width="0.22" fill="none" vector-effect="non-scaling-stroke" data-object="${label}"><path d="${segments.join('')}"/></g>`;
  }).join('\n');
  const safeTitle = title.replace(/[<>&"']/g, '');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width.toFixed(3)}mm" height="${height.toFixed(3)}mm" viewBox="${(minX - pad).toFixed(4)} ${(-maxY - pad).toFixed(4)} ${width.toFixed(4)} ${height.toFixed(4)}">\n<title>${safeTitle} · top mesh projection (XY)</title>\n<rect x="${(minX - pad).toFixed(4)}" y="${(-maxY - pad).toFixed(4)}" width="${width.toFixed(4)}" height="${height.toFixed(4)}" fill="#fff"/>\n${paths}\n</svg>`;
}

export function createDxfTopProjection(objects: CadObject[], geometries: Map<string, Float32Array>): string {
  const meshes = projectedMeshes(objects, geometries);
  if (!meshes.length) throw new Error('Aucun maillage à projeter.');
  const entities: string[] = [];
  for (const mesh of meshes) {
    const points = mesh.points;
    for (let i = 0; i + 8 < points.length; i += 9) {
      const tri: Array<[number, number]> = [[points[i], points[i + 1]], [points[i + 3], points[i + 4]], [points[i + 6], points[i + 7]]];
      for (let edge = 0; edge < 3; edge += 1) {
        const a = tri[edge]; const b = tri[(edge + 1) % 3];
        entities.push(['0','LINE','8','0','10',String(a[0]),'20',String(-a[1]),'30','0','11',String(b[0]),'21',String(-b[1]),'31','0'].join('\n'));
      }
    }
  }
  return ['0','SECTION','2','HEADER','9','$INSUNITS','70','4','0','ENDSEC','0','SECTION','2','ENTITIES',...entities,'0','ENDSEC','0','EOF'].join('\n');
}
