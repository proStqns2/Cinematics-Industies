#!/usr/bin/env node
// P1 · Metrics harness (R3) — mesure les tailles du bundle construit.
// Usage : node scripts/measure-bundle.mjs [distDir]
// À exécuter APRÈS `npm run build`. Alimente docs/metrics.md.
import { readdirSync, statSync } from 'node:fs';
import { join, extname, relative } from 'node:path';

const distDir = process.argv[2] || 'dist';
const TRACKED = ['.js', '.css', '.html'];

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function fmt(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

try {
  const files = walk(distDir).filter((f) => TRACKED.includes(extname(f)));
  const byExt = {};
  let total = 0;
  for (const f of files) {
    const size = statSync(f).size;
    total += size;
    const e = extname(f);
    byExt[e] = (byExt[e] || 0) + size;
  }

  console.log(`\n📦 Bundle metrics — ${distDir}`);
  console.log('─'.repeat(42));
  for (const [e, s] of Object.entries(byExt)) {
    console.log(`${e.padEnd(6)} ${fmt(s).padStart(12)}`);
  }
  console.log('─'.repeat(42));
  console.log(`TOTAL  ${fmt(total).padStart(12)}   (${files.length} fichiers suivis)`);

  const js = files
    .filter((f) => extname(f) === '.js')
    .sort((a, b) => statSync(b).size - statSync(a).size)
    .slice(0, 5);
  if (js.length) {
    console.log('\nTop JS:');
    for (const f of js) {
      console.log(`  ${fmt(statSync(f).size).padStart(10)}  ${relative(distDir, f)}`);
    }
  }
  console.log('');
} catch (err) {
  console.error(`Cannot measure ${distDir}: ${err.message}`);
  process.exit(1);
}
