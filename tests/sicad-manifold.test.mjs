import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

/**
 * SI-CAD · PROMPT_TOTAL §3.1 : le worker CSG utilise manifold-3d (WASM local,
 * sortie garantie manifold) avec repli three-bvh-csg — zéro CDN, zéro fake.
 */
const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

test('geometry.worker importe manifold-3d + son WASM en local (?url)', () => {
  const worker = read('src/apps/si-cad/geometry.worker.ts');
  assert.match(worker, /import ManifoldModule from 'manifold-3d'/, 'dépendance manifold-3d déclarée');
  assert.match(worker, /manifold-3d\/manifold\.wasm\?url/, 'WASM importé via ?url (aucun CDN)');
  assert.match(worker, /locateFile:\s*\(\) => manifoldWasmUrl/, 'locateFile re-pointe sur l asset local');
});

test('le dispatch booléen tente manifold-3d puis retombe sur three-bvh-csg', () => {
  const worker = read('src/apps/si-cad/geometry.worker.ts');
  assert.match(worker, /evaluateBooleanManifold/, 'chemin manifold présent');
  assert.match(worker, /respond\(soup, 'manifold-3d'\)/, 'réponse moteur manifold-3d');
  assert.match(worker, /respond\(evaluateBoolean\(request\), 'three-bvh-csg'\)/, 'repli three-bvh-csg conservé');
  assert.match(worker, /soupToManifoldMesh/, 'weld des sommets avant构造构造.../u0000'.slice(0, 0) + 'entrée manifold');
});

test('le client thread le moteur jusqu\'à l UI (statut visible)', () => {
  const client = read('src/apps/si-cad/geometryClient.ts');
  assert.match(client, /engine\?: string/, 'réponse worker porte engine');
  assert.match(client, /Promise<GeometryResult>/, 'evaluateBooleanGeometry expose { positions, engine }');
  const app = read('src/apps/si-cad/SICadApp.tsx');
  assert.match(app, /\$\{result\.length \/ 9\} triangles · \$\{engine\}/, 'statut historique affiche le moteur');
  assert.match(app, /Boolean \$\{operation\} · \$\{engine\}/, 'statut live affiche le moteur');
});

test('manifold-3d est une dépendance déclarée (npm, pas de CDN)', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.dependencies['manifold-3d'], 'manifold-3d dans dependencies');
});
