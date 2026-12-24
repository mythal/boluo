import assert from 'node:assert/strict';
import test from 'node:test';
import { createStore } from 'jotai/vanilla';
import { atomWithStorage } from 'jotai/utils';
import { type StorageLike, createSafeSessionStorage } from './safe-session-storage';

const KEY = 'test-key';
const normalize = (value: unknown): string => (typeof value === 'string' ? value : 'fallback');

const createTestAtom = (getStorage: () => StorageLike | undefined) =>
  atomWithStorage(KEY, 'initial', createSafeSessionStorage(normalize, getStorage), {
    getOnInit: true,
  });

const createMemoryStorage = (initial: Record<string, string> = {}): StorageLike => {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
};

test('restores a stored value in a new atom', () => {
  const storage = createMemoryStorage();
  const firstAtom = createTestAtom(() => storage);
  const store = createStore();
  assert.equal(store.get(firstAtom), 'initial');
  store.set(firstAtom, 'saved');

  assert.equal(createStore().get(createTestAtom(() => storage)), 'saved');
});

test('normalizes unexpected values and ignores malformed JSON', () => {
  const unexpected = createMemoryStorage({ [KEY]: '42' });
  assert.equal(createStore().get(createTestAtom(() => unexpected)), 'fallback');

  const malformed = createMemoryStorage({ [KEY]: '{' });
  assert.equal(createStore().get(createTestAtom(() => malformed)), 'initial');
});

test('works in memory when session storage is unavailable or throws', () => {
  const blocked = () => {
    throw new Error('blocked');
  };
  const throwingStorage: StorageLike = { getItem: blocked, setItem: blocked, removeItem: blocked };

  for (const getStorage of [() => undefined, () => throwingStorage]) {
    const testAtom = createTestAtom(getStorage);
    const store = createStore();
    assert.equal(store.get(testAtom), 'initial');
    store.set(testAtom, 'saved');
    assert.equal(store.get(testAtom), 'saved');
  }
});
