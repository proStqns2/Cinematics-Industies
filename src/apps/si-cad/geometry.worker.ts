import * as THREE from 'three';
import { ADDITION, Evaluator, INTERSECTION, Brush, SUBTRACTION } from 'three-bvh-csg';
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

function baseGeometry(object: CadObject): THREE.BufferGeometry {
  if (object.kind === 'mesh' && object.meshPositions) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(object.meshPositions, 3));
    geometry.computeVertexNormals();
    return geometry;
  }
  const bevel = object.modifiers.find((modifier) => modifier.kind === 'bevel' && modifier.enabled)?.width ?? 0;
  const bevelSegments = object.modifiers.find((modifier) => modifier.kind === 'bevel' && modifier.enabled)?.segments ?? 3;
  if (object.kind === 'box') {
    return roundedBox(object.parameters.width, object.parameters.height, object.parameters.depth, bevel, bevelSegments);
  }
  if (object.kind === 'cylinder') {
    const geometry = new THREE.CylinderGeometry(object.parameters.radius, object.parameters.radius, object.parameters.height, object.parameters.segments, 1);
    return geometry;
  }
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

workerScope.onmessage = (event) => {
  const request = event.data;
  try {
    const positions = request.type === 'generate' ? generate(request.object) : evaluateBoolean(request);
    workerScope.postMessage({ id: request.id, ok: true, positions }, [positions.buffer]);
  } catch (error) {
    workerScope.postMessage({ id: request.id, ok: false, error: error instanceof Error ? error.message : 'Geometry worker failed.' });
  }
};
