import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [main, css] = await Promise.all([
  readFile(new URL('../src/main.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/extensions/design-system/siTokens.css', import.meta.url), 'utf8'),
]);
const tokenBlock = css.match(/:root\[data-si-palette='PALETTE-V1'\]:not\(\[data-si-theme='si-spark'\]\)\s*\{([\s\S]*?)\n\}/)?.[1];

function token(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const value = tokenBlock?.match(new RegExp(`--${escaped}:\\s*(#[0-9a-fA-F]{6})\\s*;`))?.[1];
  assert.ok(value, `Expected PALETTE-V1 token --${name}`);
  return value;
}

function luminance(hex) {
  const channel = hex.match(/[0-9a-f]{2}/gi).map((pair) => {
    const value = parseInt(pair, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channel[0] + 0.7152 * channel[1] + 0.0722 * channel[2];
}
function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

test('PALETTE-V1 is an opt-in URL flag; no flag means the application root stays unchanged', () => {
  assert.match(main, /new URLSearchParams\(window\.location\.search\)\.get\('palette'\)/);
  assert.match(main, /visualPaletteFlag === 'PALETTE-V1'/);
  assert.match(main, /document\.documentElement\.dataset\.siPalette = visualPaletteFlag/);
  assert.match(css, /:root\[data-si-palette='PALETTE-V1'\]:not\(\[data-si-theme='si-spark'\]\)/);
});

test('PALETTE-V1 contains the approved palette and readable declared text/accent pairs', () => {
  assert.ok(tokenBlock, 'Scoped feature-flag token block must exist');
  assert.equal(token('bg-void'), '#070b14');
  assert.equal(token('surface-card'), '#10182b');
  assert.equal(token('surface-elevated'), '#17243a');
  assert.equal(token('accent-cyan'), '#38bdf8');
  assert.equal(token('si-v5-text-primary'), '#e7edf0');
  assert.ok(contrast(token('si-v5-text-primary'), token('bg-void')) >= 4.5);
  assert.ok(contrast(token('si-v5-text-primary'), token('si-v5-surface')) >= 4.5);
  assert.ok(contrast(token('accent-cyan'), token('bg-void')) >= 3);
});
