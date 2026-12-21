/**
 * Phase 1 — Bundle budget guard (runs in CI after `npm run build`).
 * Reads dist/assets, computes raw + gzip sizes, prints a report, and FAILS the
 * build (exit 1) if the *initial* (entry) chunks exceed the budgets below.
 *
 * Lazy/on-demand chunks (3D, physics, graph, PDF...) are allowed to be large but
 * are warned about so regressions stay visible. Budgets here are near-term ceilings;
 * the plan's stricter targets (Accueil/Spark initial JS ≤ 170 KB gz) are reached
 * in Phase 2 (code-splitting) and Phase 6 (perf), not enforced yet to avoid
 * blocking all work before the architecture reform.
 */
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const DIST = join(process.cwd(), 'dist', 'assets');
const BUDGETS = {
  initialJsGz: 750 * 1024, // entry index-*.js
  initialCssGz: 120 * 1024, // entry index-*.css
  lazyChunkGzWarn: 1500 * 1024, // warn, don't fail
};

if (!statSync(DIST, { optional: true })) {
  console.error(`bundle-report: ${DIST} not found — run \`npm run build\` first.`);
  process.exit(1);
}

const files = readdirSync(DIST).filter((f) => f.endsWith('.js') || f.endsWith('.css'));
const rows = files.map((f) => {
  const p = join(DIST, f);
  const raw = statSync(p).size;
  const gz = gzipSync(readFileSync(p)).length;
  const isInitial = /^index-/.test(f);
  return { f, raw, gz, isInitial };
});

rows.sort((a, b) => b.gz - a.gz);

const initialJs = rows.filter((r) => r.isInitial && r.f.endsWith('.js'));
const initialCss = rows.filter((r) => r.isInitial && r.f.endsWith('.css'));
const initialJsGz = initialJs.reduce((s, r) => s + r.gz, 0);
const initialCssGz = initialCss.reduce((s, r) => s + r.gz, 0);

console.log('\nBundle report (gzip):');
console.log(`${'  chunk'.padEnd(46)}${'raw'.padStart(10)}${'gzip'.padStart(10)}  type`);
for (const r of rows) {
  console.log(
    `${'  ' + r.f}`.padEnd(46),
    String(r.raw).padStart(10),
    String(r.gz).padStart(10),
    `  ${r.isInitial ? 'initial' : 'lazy'}`,
  );
}

console.log(`\nInitial JS gzip  : ${(initialJsGz / 1024).toFixed(0)} KB (budget ${(BUDGETS.initialJsGz / 1024).toFixed(0)} KB)`);
console.log(`Initial CSS gzip : ${(initialCssGz / 1024).toFixed(0)} KB (budget ${(BUDGETS.initialCssGz / 1024).toFixed(0)} KB)`);

let failures = 0;
const fail = (msg) => {
  failures += 1;
  console.log(`  FAIL  ${msg}`);
};
const warn = (msg) => console.log(`  WARN  ${msg}`);

if (initialJsGz > BUDGETS.initialJsGz) fail(`initial JS ${initialJsGz} > budget ${BUDGETS.initialJsGz}`);
if (initialCssGz > BUDGETS.initialCssGz) fail(`initial CSS ${initialCssGz} > budget ${BUDGETS.initialCssGz}`);
for (const r of rows) {
  if (!r.isInitial && r.gz > BUDGETS.lazyChunkGzWarn) {
    warn(`${r.f} is ${(r.gz / 1024).toFixed(0)} KB gz (lazy, allowed but large — defer load)`);
  }
}

console.log(
  failures === 0
    ? '\nBUNDLE BUDGET OK ✅'
    : `\nBUNDLE BUDGET FAILED ❌ (${failures})`,
);
process.exit(failures === 0 ? 0 : 1);
