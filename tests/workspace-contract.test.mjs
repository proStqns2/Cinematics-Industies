import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const bundlePath = path.join(os.tmpdir(), `workbench-contract-${Date.now()}.mjs`);
let contract;
test.before(async () => {
  await esbuild.build({ stdin: { contents: "export * from './src/core/workbench/workspaceSchema.ts'; export * from './src/core/workbench/workspaceCommands.ts';", resolveDir: process.cwd(), sourcefile: 'workspace-contract-entry.ts' }, bundle: true, platform: 'node', format: 'esm', outfile: bundlePath, logLevel: 'silent' });
  contract = await import(pathToFileURL(bundlePath).href);
});
test.after(() => { if (fs.existsSync(bundlePath)) fs.unlinkSync(bundlePath); });

const fixture = JSON.parse(fs.readFileSync('tests/fixtures/workbench-v0.json', 'utf8'));

test('v0 fixture migrates deterministically to a versioned workspace with stable file IDs', () => {
  const first = contract.migrateWorkbenchV0(fixture, '2026-12-05T00:00:00.000Z');
  const second = contract.migrateWorkbenchV0(fixture, '2026-12-05T00:00:00.000Z');
  assert.equal(first.schemaVersion, 1);
  assert.deepEqual(first, second);
  assert.equal(first.files[0].id, 'legacy-file:fixture-workspace:src%2Fmain.ts');
  assert.equal(first.groups[0].activeFileId, first.files[0].id);
  assert.deepEqual(contract.WorkbenchWorkspaceSchema.parse(JSON.parse(JSON.stringify(first))), first);
});

test('path and workspace bounds reject unsafe inputs and unknown tab references', () => {
  assert.equal(contract.validateWorkspacePath('../secrets.txt'), false);
  assert.equal(contract.validateWorkspacePath('/absolute/file.ts'), false);
  assert.equal(contract.validateWorkspacePath('src/main.ts'), true);
  const workspace = contract.migrateWorkbenchV0(fixture, '2026-12-05T00:00:00.000Z');
  assert.equal(contract.WorkbenchWorkspaceSchema.safeParse({ ...workspace, groups: [{ ...workspace.groups[0], fileIds: ['unknown'] }] }).success, false);
  assert.equal(contract.WorkbenchWorkspaceSchema.safeParse({ ...workspace, files: [{ ...workspace.files[0], content: 'x'.repeat(1_000_001) }] }).success, false);
});

test('command batches are atomic and undo/redo restore snapshots', () => {
  const workspace = contract.migrateWorkbenchV0(fixture, '2026-12-05T00:00:00.000Z');
  const manager = new contract.WorkspaceCommandManager(workspace);
  const meta = { protocolVersion: 1, workspaceId: workspace.id, transactionId: 'tx-one' };
  const before = manager.getSnapshot();
  assert.throws(() => manager.applyBatch([
    { ...meta, operationId: 'valid-first', type: 'UPDATE_FILE', fileId: workspace.files[0].id, content: 'changed', updatedAt: '2026-12-05T00:00:01.000Z' },
    { ...meta, operationId: 'invalid-second', type: 'DELETE_FILE', fileId: 'missing-file' },
  ]), /Unknown workspace file/);
  assert.deepEqual(manager.getSnapshot(), before, 'invalid batches must not partially mutate state');
  manager.applyBatch([{ ...meta, operationId: 'update', type: 'UPDATE_FILE', fileId: workspace.files[0].id, content: 'changed', updatedAt: '2026-12-05T00:00:01.000Z' }]);
  assert.equal(manager.getSnapshot().files[0].revision, 1);
  assert.equal(manager.undo().files[0].content, workspace.files[0].content);
  assert.equal(manager.redo().files[0].content, 'changed');
});

test('duplicate operation IDs in a transaction are rejected to protect replay identity', () => {
  const workspace = contract.migrateWorkbenchV0(fixture, '2026-12-05T00:00:00.000Z');
  const manager = new contract.WorkspaceCommandManager(workspace);
  const meta = { protocolVersion: 1, workspaceId: workspace.id, transactionId: 'tx-two', operationId: 'same' };
  assert.throws(() => manager.applyBatch([
    { ...meta, type: 'SET_ACTIVE_FILE', groupId: workspace.groups[0].id, fileId: null },
    { ...meta, type: 'SET_ACTIVE_GROUP', groupId: workspace.groups[0].id },
  ]), /operation ID/i);
});
