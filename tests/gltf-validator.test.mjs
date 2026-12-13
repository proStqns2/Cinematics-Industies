import test from 'node:test';
import assert from 'node:assert/strict';
import validator from 'gltf-validator';

function makeMinimalGlb() {
  const positions = Buffer.alloc(36);
  [[0, 0, 0], [1, 0, 0], [0, 1, 0]].forEach((point, vertex) => point.forEach((value, axis) => positions.writeFloatLE(value, (vertex * 3 + axis) * 4)));
  const indices = Buffer.alloc(6);
  [0, 1, 2].forEach((value, index) => indices.writeUInt16LE(value, index * 2));
  const binary = Buffer.concat([positions, indices, Buffer.alloc(2)]);
  const document = {
    asset: { version: '2.0', generator: 'CI Khronos validator fixture' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: 42 }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36, target: 34962 },
      { buffer: 0, byteOffset: 36, byteLength: 6, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR', min: [0], max: [2] },
    ],
  };
  let json = Buffer.from(JSON.stringify(document));
  while (json.length % 4) json = Buffer.concat([json, Buffer.from(' ')]);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(json.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);
  const binaryHeader = Buffer.alloc(8);
  binaryHeader.writeUInt32LE(binary.length, 0);
  binaryHeader.writeUInt32LE(0x004e4942, 4);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + jsonHeader.length + json.length + binaryHeader.length + binary.length, 8);
  return Buffer.concat([header, jsonHeader, json, binaryHeader, binary]);
}

test('Khronos glTF Validator accepts the CI GLB fixture with no errors or warnings', async () => {
  const glb = makeMinimalGlb();
  const result = await validator.validateBytes(new Uint8Array(glb), { uri: 'ci-minimal-triangle.glb' });
  assert.equal(result.issues.numErrors, 0, JSON.stringify(result.issues.messages));
  assert.equal(result.issues.numWarnings, 0, JSON.stringify(result.issues.messages));
});
