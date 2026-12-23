/**
 * Phase 1 — Post-deploy smoke test (HTTP level, no browser required).
 * Starts the real Express 5 backend (same code as the Vercel function) with
 * SERVE_STATIC=1 so it also serves the built `dist/` SPA, then asserts:
 *   - GET / returns 200 and the app mount + referenced assets
 *   - every referenced /assets/* file returns 200 (no missing chunk)
 *   - GET /api/health            -> 200
 *   - GET /api/version           -> 200, { ok:true, sha }
 *   - GET /api/v1/version        -> 200 (alias)
 *   - unknown /api/v1/*          -> not 200 (no silent 200 on missing route)
 * Exits non-zero on any failure so CI blocks a broken deploy.
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = Number(process.env.SMOKE_PORT || 8788);
// Mode distant (Phase 1) : SMOKE_BASE_URL=https://… exécute la même batterie
// contre une preview Vercel ou la prod, sans démarrer le serveur local.
const REMOTE = (process.env.SMOKE_BASE_URL || '').replace(/\/+$/, '');
const BASE = REMOTE || `http://localhost:${PORT}`;
const SHA = process.env.GIT_SHA || 'local-smoke';

// Toutes les routes SPA du plan (§7.2) + freecad-tech : deep-link HTTP200.
const ROUTES = [
  '/',
  '/spark',
  '/cinematique',
  '/liaisons',
  '/sysml',
  '/sysml-advanced',
  '/si-cad',
  '/ide-3d',
  '/si-systems',
  '/si-simlab',
  '/freecad-tech',
  '/system-design',
  '/system-design/modeling-agents',
  '/multi-work',
  '/exports',
  '/settings',
  '/status',
];

function startServer() {
  const env = {
    ...process.env,
    PORT: String(PORT),
    SERVE_STATIC: '1',
    GIT_SHA: SHA,
    VERCEL_GIT_COMMIT_SHA: SHA,
    VERCEL_ENV: 'production',
  };
  return spawn('node', ['src/server/expressServer.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
}

async function waitReady() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return true;
    } catch {
      /* not up yet */
    }
    await sleep(250);
  }
  return false;
}

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) {
    console.log(`  PASS  ${name}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${name} ${detail}`);
  }
}

async function main() {
  let server = null;
  if (REMOTE) {
    console.log(`Smoke test (remote): ${BASE}`);
  } else {
    server = startServer();
    server.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));
    const up = await waitReady();
    if (!up) {
      console.error('Smoke test: server did not become ready');
      server.kill('SIGTERM');
      process.exit(2);
    }
  }

  try {
    const home = await fetch(`${BASE}/`);
    check('GET / returns 200', home.status === 200, `status=${home.status}`);
    const html = await home.text();
    check('index has app mount', html.includes('id="root"') || html.includes('id="app"'));

    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
    check('index references assets', assets.length > 0, `count=${assets.length}`);
    for (const a of assets.slice(0, 30)) {
      const r = await fetch(`${BASE}${a}`);
      check(`asset ${a} -> 200`, r.status === 200, `status=${r.status}`);
    }

    const h = await fetch(`${BASE}/api/health`);
    check('GET /api/health -> 200', h.status === 200, `status=${h.status}`);

    const v = await fetch(`${BASE}/api/version`);
    const vj = await v.json().catch(() => null);
    check('GET /api/version -> 200', v.status === 200, `status=${v.status}`);
    check('version payload ok', vj && vj.ok === true, JSON.stringify(vj));
    check('version has sha', vj && typeof vj.sha === 'string' && vj.sha.length > 0);

    const v1 = await fetch(`${BASE}/api/v1/version`);
    check('GET /api/v1/version -> 200', v1.status === 200, `status=${v1.status}`);

    const bad = await fetch(`${BASE}/api/v1/does-not-exist-xyz`);
    check('unknown /api/v1/* is NOT 200', bad.status !== 200, `status=${bad.status}`);

    // Phase 1 — toutes les routes : deep-link HTTP servi en 200 HTML SPA
    // (échec sur 4xx/5xx ou fallback SPA cassé). Le rendu navigateur
    // (console, <canvas>, glyphes) reste couvert par tests/e2e (CI).
    for (const p of ROUTES) {
      const r = await fetch(`${BASE}${p}`);
      const type = r.headers.get('content-type') || '';
      const body = await r.text();
      const ok =
        r.status === 200 &&
        type.includes('text/html') &&
        (body.includes('id="root"') || body.includes('id="app"'));
      check(`route ${p} -> 200 SPA`, ok, `status=${r.status} type=${type}`);
    }
  } finally {
    if (server) server.kill('SIGTERM');
  }

  console.log(
    failures === 0
      ? '\nSMOKE TEST PASSED ✅'
      : `\nSMOKE TEST FAILED ❌ (${failures} failure(s))`,
  );
  process.exit(failures === 0 ? 0 : 1);
}

main();
