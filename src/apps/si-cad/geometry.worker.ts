import * as THREE from 'three';
import { ADDITION, Evaluator, INTERSECTION, Brush, SUBTRACTION } from 'three-bvh-csg';
import ManifoldModule from 'manifold-3d';
import manifoldWasmUrl from 'manifold-3d/manifold.wasm?url';
import type { ManifoldToplevel, Mesh as ManifoldMesh } from 'manifold-3d';
import type { CadObject } from './model';

interface GenerateMessage {
  id: string;
  type: 'generate';
  object: CadObject;
}
interface BooleanMessage {
  id: string;
  type: 'boolean';
  positionsA: Float32Array;
  positionsB: Float32Array;
  operation: 'union' | 'subtract' | 'intersect';
}
type WorkerRequest = GenerateMessage | BooleanMessage;

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};

function roundedBox(width: number, height: number, depth: number, bevel: number, segments: number): THREE.BufferGeometry {
  if (bevel <= 0) return new THREE.BoxGeometry(width, height, depth);
  const radius = Math.min(bevel, width / 2 - 0.01, height / 2 - 0.01, depth / 2 - 0.01);
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2 + radius, -height / 2);
  shape.lineTo(width / 2 - radius, -height / 2);
  shape.quadraticCurveTo(width / 2, -height / 2, width / 2, -height / 2 + radius);
  shape.lineTo(width / 2, height / 2 - radius);
  shape.quadraticCurveTo(width / 2, height / 2, width / 2 - radius, height / 2);
  shape.lineTo(-width / 2 + radius, height / 2);
  shape.quadraticCurveTo(-width / 2, height / 2, -width / 2, height / 2 - radius);
  shape.lineTo(-width / 2, -height / 2 + radius);
  shape.quadraticCurveTo(-width / 2, -height / 2, -width / 2 + radius, -height / 2);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.1, depth - radius * 2),
    bevelEnabled: true,
    bevelSegments: Math.max(1, Math.min(segments, 12)),
    bevelSize: radius,
    bevelThickness: radius,
    curveSegments: 4,
  });
  geometry.translate(0, 0, -depth / 2 + radius);
  return geometry;
}

function tubeGeometry(radius: number, innerRadius: number, depth: number): THREE.BufferGeometry {
  const outer = Math.max(1, radius);
  const inner = Math.min(outer - 0.25, Math.max(0, innerRadius));
  if (inner <= 0) return new THREE.CylinderGeometry(outer, outer, depth, 48, 1);
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, inner, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 48 });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

function gearGeometry(teeth: number, moduleMm: number, bore: number, thickness: number): THREE.BufferGeometry {
  const count = Math.max(6, Math.min(120, Math.round(teeth)));
  const pitch = count * Math.max(0.5, moduleMm) / 2;
  const root = Math.max(1, pitch - 1.25 * moduleMm);
  const outer = pitch + moduleMm;
  const shape = new THREE.Shape();
  for (let tooth = 0; tooth < count; tooth += 1) {
    const a = tooth / count * Math.PI * 2;
    const points: Array<[number, number]> = [[root, a], [outer, a + 0.18 / count * Math.PI * 2], [outer, a + 0.42 / count * Math.PI * 2], [root, a + 0.58 / count * Math.PI * 2], [root, a + Math.PI / count]];
    for (let i = 0; i < points.length; i += 1) {
      const [r, angle] = points[i]; const x = r * Math.cos(angle); const y = r * Math.sin(angle);
      if (tooth === 0 && i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
  }
  shape.closePath();
  if (bore > 0) { const hole = new THREE.Path(); hole.absarc(0, 0, Math.min(bore, root * 0.8), 0, Math.PI * 2, true); shape.holes.push(hole); }
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: Math.max(1, thickness), bevelEnabled: false, curveSegments: 4 });
  geometry.translate(0, 0, -thickness / 2);
  geometry.computeVertexNormals();
  return geometry;
}

function springGeometry(radius: number, height: number, wireRadius: number, pitch: number): THREE.BufferGeometry {
  const turns = Math.max(2, height / Math.max(2, pitch));
  const points: THREE.Vector3[] = [];
  const samples = Math.ceil(turns * 24);
  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples; const angle = t * turns * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(angle) * radius, (t - 0.5) * height, Math.sin(angle) * radius));
  }
  const curve = new THREE.CatmullRomCurve3(points);
  return new THREE.TubeGeometry(curve, samples, Math.max(1, wireRadius), 8, false);
}

function beltLoopGeometry(smallRadius: number, largeRadius: number, centerDistance: number, sectionRadius: number): THREE.BufferGeometry {
  const r = Math.max(1, smallRadius);
  const R = Math.max(r + 0.5, largeRadius);
  const distance = Math.max(R - r + 1, centerDistance);
  const phi = Math.asin(Math.min(0.95, (R - r) / distance));
  const points: THREE.Vector3[] = [];
  const addArc = (cx: number, radius: number, start: number, end: number, count: number) => {
    for (let i = 0; i <= count; i += 1) {
      if (points.length && i === 0) continue;
      const angle = start + (end - start) * i / count;
      points.push(new THREE.Vector3(cx + radius * Math.cos(angle), radius * Math.sin(angle), 0));
    }
  };
  const tangentAngle = Math.PI / 2 + phi;
  const lowerAngle = 3 * Math.PI / 2 - phi;
  addArc(0, r, tangentAngle, lowerAngle, 48);
  const bigTop = Math.PI / 2 + phi;
  const bigBottom = -Math.PI / 2 - phi;
  points.push(new THREE.Vector3(distance + R * Math.cos(bigTop), R * Math.sin(bigTop), 0));
  addArc(distance, R, bigTop, bigBottom, 72);
  points.push(new THREE.Vector3(r * Math.cos(lowerAngle), r * Math.sin(lowerAngle), 0));
  addArc(0, r, lowerAngle, tangentAngle + Math.PI * 2, 48);
  const curve = new THREE.CatmullRomCurve3(points, true, 'centripetal', 0.15);
  return new THREE.TubeGeometry(curve, 240, Math.max(1, sectionRadius), 8, true);
}

function bracketGeometry(width: number, height: number, depth: number): THREE.BufferGeometry {
  const thickness = Math.min(width, height) * 0.22;
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, -height / 2); shape.lineTo(width / 2, -height / 2); shape.lineTo(width / 2, -height / 2 + thickness);
  shape.lineTo(-width / 2 + thickness, -height / 2 + thickness); shape.lineTo(-width / 2 + thickness, height / 2);
  shape.lineTo(-width / 2, height / 2); shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 4 });
  geometry.translate(0, 0, -depth / 2); return geometry;
}

function baseGeometry(object: CadObject): THREE.BufferGeometry {
  if (object.kind === 'mesh' && object.meshPositions) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(object.meshPositions, 3));
    geometry.computeVertexNormals();
    return geometry;
  }
  const bevel = object.modifiers.find((modifier) => modifier.kind === 'bevel' && modifier.enabled)?.width ?? object.parameters.chamferMm ?? 0;
  const bevelSegments = object.modifiers.find((modifier) => modifier.kind === 'bevel' && modifier.enabled)?.segments ?? 3;
  if (object.kind === 'box') {
    return roundedBox(object.parameters.width, object.parameters.height, object.parameters.depth, bevel, bevelSegments);
  }
  if (object.kind === 'cylinder') {
    return new THREE.CylinderGeometry(object.parameters.radius, object.parameters.radius, object.parameters.height, object.parameters.segments, 1);
  }
  if (object.kind === 'tube') return tubeGeometry(object.parameters.radius, object.parameters.innerRadius, object.parameters.height);
  if (object.kind === 'gear') return gearGeometry(object.parameters.teeth, object.parameters.moduleMm, object.parameters.innerRadius, object.parameters.height);
  if (object.kind === 'spring') return springGeometry(object.parameters.radius, object.parameters.height, object.parameters.innerRadius || 2, object.parameters.pitchMm);
  if (object.kind === 'bracket') return bracketGeometry(object.parameters.width, object.parameters.height, object.parameters.depth);
  if (object.kind === 'belt') return beltLoopGeometry(object.parameters.driveRadius, object.parameters.drivenRadius, object.parameters.centerDistance, object.parameters.height / 2);
  return new THREE.SphereGeometry(object.parameters.radius, object.parameters.segments, Math.max(8, Math.floor(object.parameters.segments / 2)));
}

function toTriangleSoup(geometry: THREE.BufferGeometry): Float32Array {
  const expanded = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = expanded.getAttribute('position');
  const result = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) {
    result[i * 3] = position.getX(i);
    result[i * 3 + 1] = position.getY(i);
    result[i * 3 + 2] = position.getZ(i);
  }
  if (expanded !== geometry) expanded.dispose();
  return result;
}

function copyWithMirror(source: Float32Array, axis: 'x' | 'y' | 'z'): Float32Array {
  const axisIndex = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
  const output = new Float32Array(source.length * 2);
  output.set(source, 0);
  for (let i = 0; i < source.length; i += 9) {
    for (const vertex of [0, 2, 1]) {
      const start = source.length + i + vertex * 3;
      for (let c = 0; c < 3; c += 1) output[start + c] = source[i + vertex * 3 + c] * (c === axisIndex ? -1 : 1);
    }
  }
  return output;
}

function copyWithArray(source: Float32Array, modifier: NonNullable<CadObject['modifiers'][number]>): Float32Array {
  const count = Math.max(1, Math.min(100, modifier.count ?? 2));
  const output = new Float32Array(source.length * count);
  const axisIndex = modifier.axis === 'y' ? 1 : modifier.axis === 'z' ? 2 : 0;
  const bounds = new THREE.Box3();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(source, 3));
  bounds.setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);
  const unit = (axisIndex === 0 ? bounds.max.x - bounds.min.x : axisIndex === 1 ? bounds.max.y - bounds.min.y : bounds.max.z - bounds.min.z) + (modifier.offset ?? 0);
  for (let n = 0; n < count; n += 1) {
    const shift = n * unit;
    for (let i = 0; i < source.length; i += 3) {
      const out = n * source.length + i;
      output[out] = source[i] + (axisIndex === 0 ? shift : 0);
      output[out + 1] = source[i + 1] + (axisIndex === 1 ? shift : 0);
      output[out + 2] = source[i + 2] + (axisIndex === 2 ? shift : 0);
    }
  }
  geometry.dispose();
  return output;
}

function generate(object: CadObject): Float32Array {
  const geometry = baseGeometry(object);
  let soup = toTriangleSoup(geometry);
  geometry.dispose();
  for (const modifier of object.modifiers) {
    if (!modifier.enabled || modifier.kind === 'bevel') continue;
    if (modifier.kind === 'mirror') soup = copyWithMirror(soup, modifier.axis ?? 'x');
    if (modifier.kind === 'array') soup = copyWithArray(soup, modifier);
  }
  return soup;
}

function evaluateBoolean(message: BooleanMessage): Float32Array {
  const geometryA = new THREE.BufferGeometry();
  geometryA.setAttribute('position', new THREE.Float32BufferAttribute(message.positionsA, 3));
  geometryA.computeVertexNormals();
  const geometryB = new THREE.BufferGeometry();
  geometryB.setAttribute('position', new THREE.Float32BufferAttribute(message.positionsB, 3));
  geometryB.computeVertexNormals();
  const a = new Brush(geometryA);
  const b = new Brush(geometryB);
  a.updateMatrixWorld(true);
  b.updateMatrixWorld(true);
  const evaluator = new Evaluator();
  evaluator.useGroups = false;
  evaluator.attributes = ['position', 'normal'];
  const op = message.operation === 'union' ? ADDITION : message.operation === 'intersect' ? INTERSECTION : SUBTRACTION;
  const result = evaluator.evaluate(a, b, op);
  const soup = toTriangleSoup(result.geometry);
  result.geometry.dispose();
  geometryA.dispose();
  geometryB.dispose();
  return soup;
}

/* ═══ manifold-3d (PROMPT_TOTAL §3.1) : CSG topologiquement robuste, WASM local ═══
   Ordre : manifold d'abord (sortie garantie « manifold »), repli three-bvh-csg
   si l'entrée n'est pas un solide valide ou si le WASM ne se charge pas. */
let manifoldToplevelPromise: Promise<ManifoldToplevel> | null = null;
function getManifoldToplevel(): Promise<ManifoldToplevel> {
  if (!manifoldToplevelPromise) {
    manifoldToplevelPromise = ManifoldModule({ locateFile: () => manifoldWasmUrl });
  }
  return manifoldToplevelPromise;
}

/** Soup de triangles → Mesh indexé (weld des sommets doublons, tolérance 1e-6). */
function soupToManifoldMesh(positions: Float32Array, toplevel: ManifoldToplevel): ManifoldMesh {
  const weld = new Map<string, number>();
  const verts: number[] = [];
  const tris: number[] = [];
  for (let i = 0; i < positions.length; i += 9) {
    const triangle: number[] = [];
    for (let corner = 0; corner < 3; corner += 1) {
      const x = positions[i + corner * 3];
      const y = positions[i + corner * 3 + 1];
      const z = positions[i + corner * 3 + 2];
      const key = `${Math.round(x * 1e6)}_${Math.round(y * 1e6)}_${Math.round(z * 1e6)}`;
      let index = weld.get(key);
      if (index === undefined) {
        index = verts.length / 3;
        weld.set(key, index);
        verts.push(x, y, z);
      }
      triangle.push(index);
    }
    tris.push(triangle[0], triangle[1], triangle[2]);
  }
  return new toplevel.Mesh({ numProp: 3, vertProperties: Float32Array.from(verts), triVerts: Uint32Array.from(tris) });
}

function manifoldMeshToSoup(mesh: ManifoldMesh): Float32Array {
  const { vertProperties, triVerts, numProp } = mesh;
  const soup = new Float32Array(triVerts.length * 3);
  for (let i = 0; i < triVerts.length; i += 1) {
    const base = triVerts[i] * numProp;
    soup[i * 3] = vertProperties[base];
    soup[i * 3 + 1] = vertProperties[base + 1];
    soup[i * 3 + 2] = vertProperties[base + 2];
  }
  return soup;
}

function releaseIfDisposable(value: { delete?: () => void }): void {
  value.delete?.();
}

/** Booléen manifold-3d ; throw si l'entrée n'est pas un solide valide → repli. */
async function evaluateBooleanManifold(message: BooleanMessage): Promise<Float32Array> {
  const toplevel = await getManifoldToplevel();
  const meshA = soupToManifoldMesh(message.positionsA, toplevel).merge();
  const meshB = soupToManifoldMesh(message.positionsB, toplevel).merge();
  const a = new toplevel.Manifold(meshA);
  const b = new toplevel.Manifold(meshB);
  try {
    const result =
      message.operation === 'union' ? toplevel.Manifold.union(a, b)
      : message.operation === 'subtract' ? a.subtract(b)
      : a.intersect(b);
    try {
      const soup = manifoldMeshToSoup(result.getMesh());
      if (soup.length < 9) throw new Error('manifold-3d a rendu un maillage vide.');
      return soup;
    } finally {
      releaseIfDisposable(result);
    }
  } finally {
    // Mesh = tableaux JS (pas de handle WASM) ; seuls les Manifold ont delete().
    releaseIfDisposable(a);
    releaseIfDisposable(b);
  }
}

workerScope.onmessage = (event) => {
  const request = event.data;
  const respond = (positions: Float32Array, engine: string) => {
    workerScope.postMessage({ id: request.id, ok: true, positions, engine }, [positions.buffer]);
  };
  const fail = (error: unknown) => {
    workerScope.postMessage({ id: request.id, ok: false, error: error instanceof Error ? error.message : 'Geometry worker failed.' });
  };
  if (request.type === 'generate') {
    try {
      respond(generate(request.object), 'parametric');
    } catch (error) {
      fail(error);
    }
    return;
  }
  evaluateBooleanManifold(request)
    .then((soup) => respond(soup, 'manifold-3d'))
    .catch(() => {
      try {
        respond(evaluateBoolean(request), 'three-bvh-csg');
      } catch (error) {
        fail(error);
      }
    });
};
