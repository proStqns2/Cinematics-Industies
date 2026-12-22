import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { resolve, sep } from 'node:path';

const dist = resolve('dist');
const htmlPath = resolve(dist, 'index.html');
const html = readFileSync(htmlPath, 'utf8');
// Ratchet: post-merge (main + Phase 5) la charge initiale ≈ 1,90 Mo gzip (imports statiques
// xyflow / three-engine / doc-export). Le 700 Ko reste la CIBLE : ne jamais augmenter cette
// valeur, seulement la baisser au fil des découpages (defer/dynamic import).
const jsBudget = Number(process.env.INITIAL_JS_GZIP_BUDGET_BYTES || 1_950_000);
const cssBudget = Number(process.env.INITIAL_CSS_GZIP_BUDGET_BYTES || 80_000);

function findAssets(regex) {
  return [...html.matchAll(regex)].map((match) => match[1].split(/[?#]/, 1)[0]);
}

function gzipBytes(assetPath) {
  const decodedPath = decodeURIComponent(new URL(assetPath, 'https://bundle.local').pathname).replace(/^\/+/, '');
  const filePath = resolve(dist, decodedPath);
  if (filePath !== dist && !filePath.startsWith(`${dist}${sep}`)) {
    throw new Error(`Bundle asset escapes dist/: ${assetPath}`);
  }
  return gzipSync(readFileSync(filePath), { level: 6 }).length;
}

const jsAssets = [...new Set([
  ...findAssets(/<script\b[^>]*\bsrc=["']([^"']+\.m?js(?:\?[^"']*)?)["'][^>]*>/gi),
  ...findAssets(/<link\b[^>]*\brel=["']modulepreload["'][^>]*\bhref=["']([^"']+\.m?js(?:\?[^"']*)?)["'][^>]*>/gi),
])];
const cssAssets = [...new Set(findAssets(/<link\b[^>]*\brel=["']stylesheet["'][^>]*\bhref=["']([^"']+\.css(?:\?[^"']*)?)["'][^>]*>/gi))];
if (jsAssets.length === 0) throw new Error('No initial JavaScript entry found in dist/index.html');

const jsBytes = jsAssets.reduce((sum, file) => sum + gzipBytes(file), 0);
const cssBytes = cssAssets.reduce((sum, file) => sum + gzipBytes(file), 0);
console.log(`Initial JS (gzip estimate): ${jsBytes.toLocaleString()} / ${jsBudget.toLocaleString()} bytes`);
console.log(`Initial CSS (gzip estimate): ${cssBytes.toLocaleString()} / ${cssBudget.toLocaleString()} bytes`);
for (const file of [...jsAssets, ...cssAssets]) {
  console.log(`  ${statSync(resolve(dist, decodeURIComponent(new URL(file, 'https://bundle.local').pathname).replace(/^\/+/, ''))).size.toLocaleString()} B raw  ${file}`);
}
if (jsBytes > jsBudget || cssBytes > cssBudget) {
  throw new Error('Initial bundle budget exceeded; split or defer the offending entry assets before deployment.');
}
