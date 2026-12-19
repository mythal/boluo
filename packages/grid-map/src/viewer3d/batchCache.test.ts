import assert from 'node:assert/strict';
import test from 'node:test';
import { BatchCache } from './batchCache';

test('unchanged batches move to the next table, changed and dropped ones are disposed once', () => {
  const log: string[] = [];
  const use = (cache: BatchCache, key: string, content: string) =>
    cache.takeOrBuild(
      key,
      [content],
      () => {
        log.push(`build ${key}:${content}`);
        return { content };
      },
      (batch) => log.push(`dispose ${key}:${batch.content}`),
    );

  const first = new BatchCache();
  const floor = use(first, 'floor', 'a');
  use(first, 'cards', 'a');
  use(first, 'walls', 'a');
  log.length = 0;

  const second = new BatchCache(first);
  assert.equal(use(second, 'floor', 'a'), floor);
  assert.notEqual(use(second, 'cards', 'b'), undefined);
  first.dispose();
  assert.deepEqual(log, ['build cards:b', 'dispose cards:a', 'dispose walls:a']);

  log.length = 0;
  second.dispose();
  second.dispose();
  assert.deepEqual(log, ['dispose floor:a', 'dispose cards:b']);
});
