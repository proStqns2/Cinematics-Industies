import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

/**
 * Échelle z-index unique (PROMPT_TOTAL §2.1) :
 *  - tokens sémantiques dans @theme (src/index.css), ordre strict garanti ;
 *  - AUCUNE valeur arbitraire `z-[N]` dans le code source ;
 *  - contrats d'ordre sur les composants critiques (chrome < modal < intro < gate).
 */
const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (/\.(tsx|css)$/.test(entry.name)) out.push(p);
  }
  return out;
}

test("l'échelle z-index sémantique existe dans @theme et est strictement croissante", () => {
  const css = read('src/index.css');
  const block = css.match(/@theme\s*\{[^}]*--z-content[^}]*\}/);
  assert.ok(block, 'src/index.css doit contenir un @theme avec --z-content');
  const tokens = [...block[0].matchAll(/--z-([a-z]+):\s*(\d+)/g)].map((m) => [m[1], Number(m[2])]);
  const expected = ['content', 'raised', 'sticky', 'chrome', 'modal', 'overlay', 'intro', 'gate', 'toast', 'debug'];
  assert.deepEqual(
    tokens.map((t) => t[0]),
    expected,
    'tokens --z-* attendus dans cet ordre exact'
  );
  for (let i = 1; i < tokens.length; i += 1) {
    assert.ok(
      tokens[i][1] > tokens[i - 1][1],
      `--z-${tokens[i][0]} (${tokens[i][1]}) doit être > --z-${tokens[i - 1][0]} (${tokens[i - 1][1]})`
    );
  }
});

test('aucune valeur z-index arbitraire brute dans src/ (tsx + css >= 50)', () => {
  const offenders = [];
  for (const file of walk(path.join(ROOT, 'src'))) {
    const rel = path.relative(ROOT, file);
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/z-\[(\d+)\]/g)) offenders.push(`${rel}: z-[${m[1]}]`);
    if (file.endsWith('.css')) {
      for (const m of src.matchAll(/z-index:\s*(\d+)/g)) {
        if (Number(m[1]) >= 50) offenders.push(`${rel}: z-index:${m[1]} (migrer vers var(--z-*))`);
      }
    }
  }
  assert.deepEqual(offenders, [], `valeurs brutes à migrer vers l'échelle :\n${offenders.join('\n')}`);
});

test("contrats d'ordre sur les composants critiques", () => {
  // Gate vidéo de session : au-dessus de tout (600), son bouton flottant reste du chrome (120).
  const gate = read('src/components/spark/SparkIntroGate.tsx');
  assert.match(gate, /z-gate/, 'SparkIntroGate plein écran doit utiliser z-gate');
  assert.match(gate, /z-chrome/, 'le bouton « Revoir l’intro » doit être z-chrome');
  assert.match(gate, /object-cover/, 'la vidéo du gate doit être plein écran (object-cover)');

  // Carte titre + vidéos créateur : strate intro (500) — au-dessus du chrome, sous le gate.
  const title = read('src/components/PageTitleIntro.tsx');
  assert.match(title, /z-intro/, 'PageTitleIntro doit utiliser z-intro');
  const video = read('src/components/CreatorVideoOverlay.tsx');
  assert.match(video, /z-intro/, 'CreatorVideoOverlay doit utiliser z-intro');
  assert.match(video, /object-cover/, 'la vidéo créateur doit être plein écran (object-cover)');
  assert.match(video, /absolute inset-0 h-full w-full object-cover/, 'vidéo bord à bord sans marge');

  // Chrome d'état : SOUS les modales (fin des boutons « derrière le background »).
  const badge = read('src/components/VersionBadge.tsx');
  assert.match(badge, /z-chrome/, 'VersionBadge pilule = z-chrome');
  assert.match(badge, /z-modal/, 'dialogue VersionBadge = z-modal (au-dessus de sa pilule)');
  const pill = read('src/components/ApiStatusPill.tsx');
  assert.match(pill, /z-chrome/, 'ApiStatusPill = z-chrome (sous toute modale)');
  const build = read('src/components/BuildBadge.tsx');
  assert.match(build, /z-debug/, 'BuildBadge = z-debug (pointer-events-none)');
});

test('chaque classe z-<token> utilisée dans src/ possède bien un @utility (piège TW 4.3)', () => {
  // Tailwind 4.3 génère z-<n> en bare value : un namespace --z-* seul ne crée
  // AUCUNE classe. Toute classe z-token utilisée doit donc avoir son @utility.
  const css = read('src/index.css');
  const utilities = new Set([...css.matchAll(/@utility\s+(z-[a-z]+)/g)].map((m) => m[1]));
  const used = new Set();
  for (const file of walk(path.join(ROOT, 'src'))) {
    if (!file.endsWith('.tsx')) continue;
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/\bz-(content|raised|sticky|chrome|modal|overlay|intro|gate|toast|debug)\b/g)) {
      used.add(`z-${m[1]}`);
    }
  }
  assert.ok(used.size >= 6, `les tokens majeurs doivent être utilisés (trouvé : ${[...used].join(', ') || 'aucun'})`);
  for (const cls of used) {
    assert.ok(utilities.has(cls), `"${cls}" est utilisé dans src/ mais sans @utility dans src/index.css`);
  }
});
