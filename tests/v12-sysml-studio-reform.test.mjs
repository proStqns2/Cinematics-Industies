import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const REPO_ROOT = process.cwd();
const TMP_LAYOUT = path.join(os.tmpdir(), `si-studio-sysml-layout-${Date.now()}.mjs`);
const TMP_SEEDS = path.join(os.tmpdir(), `si-studio-sysml-seeds-${Date.now()}.mjs`);

let layout;
let seeds;

test.before(async () => {
  await Promise.all([
    esbuild.build({
      entryPoints: [path.join(REPO_ROOT, 'src/engines/sysml/sysmlLayoutEngine.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: TMP_LAYOUT,
      logLevel: 'silent',
    }),
    esbuild.build({
      entryPoints: [path.join(REPO_ROOT, 'src/sysml/sysmlDefaultSeeds.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: TMP_SEEDS,
      logLevel: 'silent',
    }),
  ]);
  layout = await import(pathToFileURL(TMP_LAYOUT).href);
  seeds = await import(pathToFileURL(TMP_SEEDS).href);
});

test.after(() => {
  for (const f of [TMP_LAYOUT, TMP_SEEDS]) {
    try {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    } catch {
      // ignore
    }
  }
});

test('1. Static audit: new SysML studio modules are complete with zero TODO/stub/dynamic execution', () => {
  const files = [
    'src/engines/sysml/sysmlLayoutEngine.ts',
    'src/engines/sysml/SysMLUnifiedCanvas.tsx',
    'src/engines/sysml/SysMLTraceMatrix.tsx',
    'src/sysml/SysMLWorkspaceHub.tsx',
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
    assert.ok(src.length > 500, `${rel} must be substantial`);
    assert.equal(/\beval\s*\(/.test(src), false, `${rel} must not call eval`);
    assert.equal(/\bnew\s+Function\b/.test(src), false, `${rel} must not use new Function`);
    assert.equal(/\/\/\s*(TODO|FIXME)\b/i.test(src), false, `${rel} must have no TODO/FIXME`);
  }
});

test('2. autoLayoutRequirements produces layered non-overlapping top-down tree', () => {
  const eps = seeds.SYSML_SEED_TEMPLATES.find((t) => t.id === 'eps-steering');
  assert.ok(eps);
  const laid = layout.autoLayoutRequirements(eps.requirements);
  assert.equal(laid.length, eps.requirements.length);

  const byId = new Map(laid.map((r) => [r.id, r]));
  for (const r of laid) {
    assert.ok(Number.isFinite(r.pos.x) && Number.isFinite(r.pos.y));
    if (r.parentId && byId.has(r.parentId)) {
      const parent = byId.get(r.parentId);
      assert.ok(r.pos.y > parent.pos.y, `Child ${r.id} must sit below parent ${r.parentId}`);
    }
  }

  // Zero bounding-box overlap between requirements
  for (let i = 0; i < laid.length; i += 1) {
    for (let j = i + 1; j < laid.length; j += 1) {
      const a = laid[i].pos;
      const b = laid[j].pos;
      const overlapX = Math.abs(a.x - b.x) < layout.REQ_CARD_W;
      const overlapY = Math.abs(a.y - b.y) < layout.REQ_CARD_H;
      assert.equal(overlapX && overlapY, false, `Overlap between ${laid[i].id} and ${laid[j].id}`);
    }
  }
});

test('3. autoLayoutBddBlocks places system root above subsystems with zero overlap', () => {
  const eps = seeds.SYSML_SEED_TEMPLATES.find((t) => t.id === 'eps-steering');
  const laid = layout.autoLayoutBddBlocks(eps.bddBlocks, eps.bddRelations);
  const root = laid.find((b) => b.stereotype === 'system');
  assert.ok(root);
  const children = laid.filter((b) => b.id !== root.id);
  for (const ch of children) {
    assert.ok(ch.pos.y > root.pos.y, `Subsystem ${ch.id} must be placed below root ${root.id}`);
  }
  for (let i = 0; i < laid.length; i += 1) {
    for (let j = i + 1; j < laid.length; j += 1) {
      const a = laid[i];
      const b = laid[j];
      const ha = layout.estimateBddCardHeight(a);
      const hb = layout.estimateBddCardHeight(b);
      const overlapX = a.pos.x < b.pos.x + layout.BDD_CARD_W && a.pos.x + layout.BDD_CARD_W > b.pos.x;
      const overlapY = a.pos.y < b.pos.y + ha && a.pos.y + hb > b.pos.y;
      assert.equal(overlapX && overlapY, false, `Overlap between ${a.id} and ${b.id}`);
    }
  }
});

test('4. autoLayoutIbdParts separates Information (top lane) and Energy (bottom lane)', () => {
  const eps = seeds.SYSML_SEED_TEMPLATES.find((t) => t.id === 'eps-steering');
  const laid = layout.autoLayoutIbdParts(eps.ibd.parts);
  const infoParts = laid.filter((p) => p.chain === 'information');
  const energyParts = laid.filter((p) => p.chain === 'energie');
  if (infoParts.length > 0 && energyParts.length > 0) {
    assert.ok(infoParts[0].y < energyParts[0].y, 'Information lane must sit above Energy lane');
  }
});

test('5. exportSysmlDiagramSvg outputs valid standalone SVG for REQ, BDD & IBD', () => {
  const eps = seeds.SYSML_SEED_TEMPLATES.find((t) => t.id === 'eps-steering');
  const mockProj = {
    id: 'eps-test',
    name: 'Direction EPS',
    requirements: layout.autoLayoutRequirements(eps.requirements),
    bddBlocks: layout.autoLayoutBddBlocks(eps.bddBlocks, eps.bddRelations),
    bddRelations: eps.bddRelations,
    ibd: { ...eps.ibd, parts: layout.autoLayoutIbdParts(eps.ibd.parts) },
  };
  for (const mode of ['req', 'bdd', 'ibd']) {
    const svg = layout.exportSysmlDiagramSvg(mode, mockProj);
    assert.ok(svg.startsWith('<svg '), `${mode} SVG header`);
    assert.ok(svg.includes(`${mode.toUpperCase()} [Direction EPS]`), `${mode} SVG title`);
    assert.ok(svg.endsWith('</svg>'), `${mode} SVG closing tag`);
  }
});
