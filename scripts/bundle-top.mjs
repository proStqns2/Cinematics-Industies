/**
 * Phase 1 — Analyse bundle à partir de la sortie raw-data de
 * rollup-plugin-visualizer (générée par `npm run analyze:bundle`).
 *
 * Affiche :
 *   1. les 20 modules les plus lourds (gzip agrégé sur les chunks) ;
 *   2. les modules présents dans plusieurs chunks (duplication réelle) ;
 *   3. les paquets avec copie imbriquée dans node_modules (doublons d'arbre) ;
 *   4. les chunks JS les plus lourds (dist/assets, gzip).
 *
 * Sortie non bloquante : outil de mesure (R3), pas un gate.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';

const STATS = 'dist/bundle-stats.json';
const TOP_N = 20;

function kb(n) {
  return `${(n / 1024).toFixed(1)} KB`;
}

function loadStats() {
  try {
    return JSON.parse(readFileSync(STATS, 'utf8'));
  } catch (e) {
    console.error(`Impossible de lire ${STATS} : ${e.message}`);
    console.error("Lance d'abord : npm run analyze:bundle");
    process.exit(1);
  }
}

function topModules(data) {
  const metas = data.nodeMetas || {};
  const byId = new Map(); // id -> { size, chunks:Set }
  for (const p of Object.values(data.nodeParts || {})) {
    const meta = metas[p.metaUid];
    if (!meta) continue;
    const id = String(meta.id || '?');
    const size = p.gzipLength ?? p.renderedLength ?? 0;
    const cur = byId.get(id) || { size: 0, chunks: new Set() };
    cur.size += size;
    for (const chunk of Object.keys(meta.moduleParts || {})) cur.chunks.add(chunk);
    byId.set(id, cur);
  }
  const rows = [...byId.entries()]
    .map(([id, v]) => ({ id, size: v.size, nChunks: v.chunks.size }))
    .sort((a, b) => b.size - a.size);

  console.log(`\n== TOP ${TOP_N} modules (gzip agrégé) ==`);
  for (const m of rows.slice(0, TOP_N)) {
    const rel = m.id
      .replace(process.cwd() + path.sep, '')
      .replace(/^.*?node_modules\//, 'nm/');
    const dup = m.nChunks > 1 ? ` [x${m.nChunks} chunks]` : '';
    console.log(`  ${kb(m.size).padStart(10)}  ${rel}${dup}`);
  }

  const dups = rows.filter((r) => r.nChunks > 1).sort((a, b) => b.size - a.size);
  console.log(`\n== Modules présents dans >1 chunk (duplication) : ${dups.length} ==`);
  for (const m of dups.slice(0, 10)) {
    console.log(`  ${kb(m.size).padStart(10)}  x${m.nChunks}  ${m.id.replace(/^.*?node_modules\//, 'nm/')}`);
  }
}

function duplicatePackages(data) {
  const roots = new Map(); // pkg -> Set(racines imbriquées)
  for (const m of Object.values(data.nodeMetas || {})) {
    const id = String(m.id || '');
    if (!id.includes('node_modules/')) continue;
    const first = id.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/);
    if (!first) continue;
    const nestedCount = (id.match(/node_modules\//g) || []).length;
    if (nestedCount < 2) continue;
    if (!roots.has(first[1])) roots.set(first[1], new Set());
    roots.get(first[1]).add(id.slice(0, id.indexOf('node_modules') + 40));
  }
  console.log(`\n== Paquets avec copie imbriquée (doublons d'arbre) : ${roots.size} ==`);
  for (const pkg of [...roots.keys()].slice(0, 20)) console.log(`  ${pkg}`);
}

function heavyLazyChunks() {
  const dir = 'dist/assets';
  let files = [];
  try {
    files = readdirSync(dir)
      .filter((f) => f.endsWith('.js'))
      .map((f) => {
        const p = path.join(dir, f);
        const buf = readFileSync(p);
        return { f, raw: statSync(p).size, gz: gzipSync(buf).length };
      })
      .sort((a, b) => b.gz - a.gz)
      .slice(0, 10);
  } catch {
    return;
  }
  console.log('\n== 10 chunks JS les plus lourds (gzip) ==');
  for (const c of files) console.log(`  ${kb(c.gz).padStart(10)} gz  ${c.f}`);
}

const data = loadStats();
console.log('Analyse bundle (rollup-plugin-visualizer raw-data)');
topModules(data);
duplicatePackages(data);
heavyLazyChunks();
console.log('\nNote : « imports chargés à tort » = lecture du treemap dist/bundle-report.html.');
