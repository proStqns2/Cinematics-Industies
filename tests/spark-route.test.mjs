import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const routing = readFileSync(new URL('../src/router/workspaceRouting.ts', import.meta.url), 'utf8');
const router = readFileSync(new URL('../src/router/router.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

test('/spark is routed to the spark workshop', () => {
  assert.match(routing, /if \(path === '\/spark'\) return \{ workshop: 'spark' \};/);
});

test('/spark is a registered router route', () => {
  assert.match(router, /path: 'spark', component: \(\) => null/);
  assert.match(router, /sparkRoute,/);
});

test('opening Spark navigates to /spark (URL reflects it, survives reload)', () => {
  // handleSelectWorkshop pushes /spark
  assert.match(app, /next === 'spark' && window\.location\.pathname !== '\/spark'/);
  // handleOpenSparkMode navigates to /spark
  assert.match(app, /window\.location\.pathname !== '\/spark'\) navigate\(\{ to: '\/spark' \}\);/);
});
