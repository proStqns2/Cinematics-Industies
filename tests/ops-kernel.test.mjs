import assert from 'node:assert/strict';
import test from 'node:test';
import { opsKernel } from '../src/services/opsKernel.ts';

test('OpsKernel deduplicates identical idempotent jobs and emits progress and success events', async () => {
  let calls = 0;
  const seen = [];
  const unsubscribe = opsKernel.subscribe((event) => seen.push(event));
  const operation = {
    name: 'test.dedupe', priority: 'user-visible', runtime: 'main', idempotent: true,
    cacheKey: (input) => input.key,
    handler: async (input, context) => { calls += 1; context.progress(40, 'calcul'); await new Promise((resolve) => setTimeout(resolve, 15)); return input.value; },
  };
  const [a, b] = await Promise.all([
    opsKernel.run(operation, { key: 'same', value: 7 }),
    opsKernel.run(operation, { key: 'same', value: 7 }),
  ]);
  unsubscribe();
  assert.equal(a, 7);
  assert.equal(b, 7);
  assert.equal(calls, 1);
  assert.ok(seen.some((event) => event.phase === 'progress' && event.progress === 40));
  assert.ok(seen.some((event) => event.phase === 'succeeded'));
});

test('OpsKernel retries transient failures and respects caller cancellation', async () => {
  let attempts = 0;
  const value = await opsKernel.run({
    name: 'test.retry', priority: 'user-visible', runtime: 'main', retries: 2,
    handler: async () => { attempts += 1; if (attempts < 3) throw new Error('temporary'); return 'ok'; },
  }, null);
  assert.equal(value, 'ok');
  assert.equal(attempts, 3);

  const controller = new AbortController();
  const cancelled = opsKernel.run({
    name: 'test.cancel', priority: 'user-visible', runtime: 'main', cancellable: true,
    handler: (_input, context) => new Promise((_resolve, reject) => context.signal.addEventListener('abort', () => reject(context.signal.reason), { once: true })),
  }, null, { signal: controller.signal });
  setTimeout(() => controller.abort(new Error('test cancelled')), 10);
  await assert.rejects(cancelled, /test cancelled/);
});
