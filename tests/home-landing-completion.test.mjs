import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('landing fonts are self-hosted, licensed and preloaded without a Google Fonts dependency', () => {
  const html = read('../index.html');
  const css = read('../src/index.css');
  assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
  assert.match(html, /rel="preload"[^>]+inter-latin-variable\.woff2/);
  assert.match(html, /rel="preload"[^>]+space-grotesk-latin-variable\.woff2/);
  for (const [font, maxWeight] of [['inter', '900'], ['space-grotesk', '700'], ['jetbrains-mono', '800']]) {
    const asset = `../public/fonts/${font}-latin-variable.woff2`;
    assert.ok(existsSync(new URL(asset, import.meta.url)), `${font} asset exists`);
    assert.ok(statSync(new URL(asset, import.meta.url)).size < 90_000, `${font} latin subset stays compact`);
    assert.ok(existsSync(new URL(`../public/fonts/OFL-${font}.txt`, import.meta.url)), `${font} OFL license is present`);
    assert.match(css, new RegExp(`font-family: '${font === 'space-grotesk' ? 'Space Grotesk' : font === 'jetbrains-mono' ? 'JetBrains Mono' : 'Inter'}'[\\s\\S]*?font-weight: [^;]*${maxWeight}`));
  }
});

test('workshop proof copy is opt-in and accompanies the existing workshop actions', () => {
  const home = read('../src/features/home/HomePage.tsx');
  assert.match(home, /const enhancedLanding = import\.meta\.env\.VITE_HOME_HERO_V2/);
  assert.match(home, /20 liaisons · 6 topologies paramétriques/);
  assert.match(home, /7 vues · matrice de traçabilité/);
  assert.match(home, /Canevas 2D · inspection 3D/);
  assert.match(home, /Preuve produit · \{proof\}/);
  assert.match(home, /onClick=\{\(\) => run\(props\)\}/);
});

test('ISO joint tiles keep the legacy rollback and expose full, touch-friendly names in v2', () => {
  const quickStart = read('../src/features/home/HomeQuickStart.tsx');
  assert.match(quickStart, /grid-cols-2 sm:grid-cols-4 lg:grid-cols-5/);
  assert.match(quickStart, /hyphens-auto/);
  assert.match(quickStart, /min-h-\[82px\].*flex-col/);
  assert.match(quickStart, /\{meta\.ddl\} ddl/);
  assert.match(quickStart, /Touchez ou activez au clavier/);
  assert.match(quickStart, /: 'grid-cols-4 sm:grid-cols-5 sm:gap-3'/);
  assert.match(quickStart, /onClick=\{\(\) => onStartBlankBuilder\(joint\)\}/);
});

test('home uses the shell main landmark once and the shared header falls back before its nav overflows', () => {
  const home = read('../src/features/home/HomePage.tsx');
  const header = read('../src/components/TopNavHeader.tsx');
  const notifications = read('../src/extensions/design-system/NotificationCenter.tsx');
  assert.doesNotMatch(home, /<main\b|<\/main>/);
  assert.match(header, /2xl:flex/);
  assert.match(header, /2xl:hidden/);
  assert.match(header, /aria-expanded=\{mobileMenuOpen\}/);
  assert.match(notifications, /Notifications \$\{unread > 99 \? '99\+' : unread\}/);
});

test('production landing metadata and a valid robots file are shipped as static resources', () => {
  const html = read('../index.html');
  const robots = read('../public/robots.txt');
  assert.match(html, /<meta name="description" content="Créez des mécanismes paramétriques/);
  assert.equal(robots.trim(), 'User-agent: *\nAllow: /');
});
