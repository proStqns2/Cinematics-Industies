import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveWorkspaceFromPath } from '../src/router/workspaceRouting.ts';

test('resolves the 4 known URL-backed routes', () => {
  assert.equal(resolveWorkspaceFromPath('/sysml-advanced').workshop, 'sysml-advanced');
  assert.equal(resolveWorkspaceFromPath('/si-cad').workshop, 'si-cad');
  assert.equal(resolveWorkspaceFromPath('/settings').workshop, 'settings');
});

test('modeling routes resolve to modeling with the simlab tab', () => {
  const a = resolveWorkspaceFromPath('/si-systems');
  const b = resolveWorkspaceFromPath('/si-simlab');
  assert.equal(a.workshop, 'modeling');
  assert.equal(a.modelingTab, 'simlab');
  assert.equal(b.workshop, 'modeling');
  assert.equal(b.modelingTab, 'simlab');
});

test('trailing slash, empty and unknown paths default to home', () => {
  assert.equal(resolveWorkspaceFromPath('/').workshop, 'home');
  assert.equal(resolveWorkspaceFromPath('').workshop, 'home');
  assert.equal(resolveWorkspaceFromPath('/unknown-deep-link').workshop, 'home');
});

test('does not leak modeling tab for non-modeling routes', () => {
  assert.equal(resolveWorkspaceFromPath('/sysml-advanced').modelingTab, undefined);
  assert.equal(resolveWorkspaceFromPath('/').modelingTab, undefined);
});
