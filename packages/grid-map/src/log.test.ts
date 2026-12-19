import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  LOG_MERGE_WINDOW_MS,
  MAX_LOG_ENTRIES,
  appendGmModeLog,
  appendUnmaskLog,
  mergeLogs,
} from './log';

const alice = { id: 'u-alice', name: 'Alice' };
const bob = { id: 'u-bob', name: 'Bob' };

describe('map log', () => {
  test('merges repeated GM mode entries by the same actor within the merge window', () => {
    const first = appendGmModeLog([], alice, 1000);
    assert.equal(first.log.length, 1);
    assert.equal(first.entry.action.kind, 'gm-mode');

    const merged = appendGmModeLog(first.log, alice, 1000 + LOG_MERGE_WINDOW_MS);
    assert.equal(merged.log.length, 1);
    assert.equal(merged.entry.id, first.entry.id);
    assert.equal(merged.entry.at, 1000 + LOG_MERGE_WINDOW_MS);

    const later = appendGmModeLog(merged.log, alice, 1000 + LOG_MERGE_WINDOW_MS * 2 + 1);
    assert.equal(later.log.length, 2);
    assert.notEqual(later.entry.id, first.entry.id);
  });

  test('does not merge entries across different actors', () => {
    const first = appendGmModeLog([], alice, 1000);
    const second = appendGmModeLog(first.log, bob, 1500);
    assert.equal(second.log.length, 2);
  });

  test('merges consecutive unmask strokes and caps count to bounding area', () => {
    const first = appendUnmaskLog([], alice, [{ x: 2, y: 2 }], 1000)!;
    assert.deepEqual(first.entry.action, {
      kind: 'unmask',
      count: 1,
      bounds: { x0: 2, y0: 2, x1: 2, y1: 2 },
    });

    const repeat = appendUnmaskLog(first.log, alice, [{ x: 2, y: 2 }], 2000)!;
    assert.equal(repeat.log.length, 1);
    assert.equal(repeat.entry.id, first.entry.id);
    assert.deepEqual(repeat.entry.action, {
      kind: 'unmask',
      count: 1,
      bounds: { x0: 2, y0: 2, x1: 2, y1: 2 },
    });

    const expanded = appendUnmaskLog(
      repeat.log,
      alice,
      [
        { x: 3, y: 2 },
        { x: 4, y: 3 },
      ],
      4000,
    )!;
    assert.equal(expanded.log.length, 1);
    assert.deepEqual(expanded.entry.action, {
      kind: 'unmask',
      count: 3,
      bounds: { x0: 2, y0: 2, x1: 4, y1: 3 },
    });
  });

  test('deduplicates repeated points within a single unmask call', () => {
    const logged = appendUnmaskLog(
      [],
      alice,
      [
        { x: 1, y: 1 },
        { x: 1, y: 1 },
        { x: 2, y: 1 },
      ],
      1000,
    )!;
    assert.deepEqual(logged.entry.action, {
      kind: 'unmask',
      count: 2,
      bounds: { x0: 1, y0: 1, x1: 2, y1: 1 },
    });
  });

  test('caps total entries at MAX_LOG_ENTRIES', () => {
    let log = appendGmModeLog([], alice, 1000).log;
    for (let i = 1; i <= MAX_LOG_ENTRIES + 10; i++) {
      log = appendGmModeLog(log, alice, 1000 + i * (LOG_MERGE_WINDOW_MS + 1000)).log;
    }
    assert.equal(log.length, MAX_LOG_ENTRIES);
  });

  test('mergeLogs deduplicates by id preferring newer updates and sorts chronologically', () => {
    const a1 = appendUnmaskLog([], alice, [{ x: 1, y: 1 }], 1000)!;
    const b1 = appendGmModeLog([], bob, 1500);
    const a2 = appendUnmaskLog(a1.log, alice, [{ x: 2, y: 1 }], 2000)!;

    const merged = mergeLogs([...a1.log, ...b1.log], a2.log);
    assert.equal(merged.length, 2);
    assert.equal(merged[0]!.id, b1.entry.id);
    assert.equal(merged[1]!.id, a1.entry.id);
    assert.equal(merged[1]!.at, 2000);
    assert.equal(merged[1]!.action.kind === 'unmask' && merged[1]!.action.count, 2);
  });

  test('preserves new entries from a slow client clock when the log is full', () => {
    let log = appendGmModeLog([], alice, 100_000).log;
    for (let i = 1; i < MAX_LOG_ENTRIES; i++) {
      log = appendGmModeLog(log, alice, 100_000 + i * (LOG_MERGE_WINDOW_MS + 1000)).log;
    }
    assert.equal(log.length, MAX_LOG_ENTRIES);
    const latestBefore = log.at(-1)!.at;

    const slow = appendGmModeLog(log, bob, 1_000);
    assert.equal(slow.entry.at, latestBefore + 1);
    const merged = mergeLogs(log, [slow.entry]);
    assert.equal(merged.length, MAX_LOG_ENTRIES);
    assert.equal(merged.at(-1)!.id, slow.entry.id);
  });

  test('mergeLogs unions bounds when two tabs independently extend the same unmask entry', () => {
    const initial = appendUnmaskLog([], alice, [{ x: 1, y: 1 }], 1000)!;
    const tabA = appendUnmaskLog(initial.log, alice, [{ x: 2, y: 1 }], 2000)!;
    const tabB = appendUnmaskLog(initial.log, alice, [{ x: 4, y: 5 }], 2100)!;
    assert.equal(tabA.entry.id, tabB.entry.id);

    const merged = mergeLogs(tabA.log, tabB.log);
    assert.equal(merged.length, 1);
    assert.equal(merged[0]!.at, 2100);
    assert.deepEqual(merged[0]!.action, {
      kind: 'unmask',
      count: 2,
      bounds: { x0: 1, y0: 1, x1: 4, y1: 5 },
    });
  });

  test('clamps generated timestamps to MAX_SAFE_INTEGER', () => {
    const initial = appendGmModeLog([], alice, Number.MAX_SAFE_INTEGER);
    const next = appendGmModeLog(initial.log, bob, 1000);
    assert.equal(Number.isSafeInteger(next.entry.at), true);
    assert.equal(next.entry.at, Number.MAX_SAFE_INTEGER);
  });
});
