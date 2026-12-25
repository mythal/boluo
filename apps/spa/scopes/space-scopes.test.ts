import assert from 'node:assert/strict';
import test from 'node:test';
import type { SpaceScopes } from '@boluo/api';
import { type Cache, type ScopedMutator, unstable_serialize } from 'swr';
import { charactersBySpaceKey } from '@boluo/hooks/useQueryCharacters';
import { refreshUntilSharedScopeKnown, spaceScopesKey } from './space-scopes';

const SPACE_ID = 'space';

const setup = (scopes: SpaceScopes | undefined) => {
  const cache = new Map<string, unknown>();
  if (scopes !== undefined)
    cache.set(unstable_serialize(spaceScopesKey(SPACE_ID)), { data: scopes });
  const calls: unknown[][] = [];
  const mutate = ((...args: unknown[]) => {
    calls.push(args);
    return Promise.resolve(undefined);
  }) as ScopedMutator;
  return { cache: cache as unknown as Cache<unknown>, mutate, calls };
};

const withoutShared = { main: { id: 'main' }, purposes: [] } as unknown as SpaceScopes;
const withShared = {
  main: { id: 'main' },
  purposes: [{ purpose: 'shared', scope: {} }],
} as unknown as SpaceScopes;

test('leaves an empty cache alone, so the first fetch is not discarded', async () => {
  const { cache, mutate, calls } = setup(undefined);
  await refreshUntilSharedScopeKnown(cache, mutate, SPACE_ID, 'unknown');
  assert.deepEqual(calls, []);
});

test('revalidates without writing data while the shared Scope is unknown', async () => {
  const { cache, mutate, calls } = setup(withoutShared);
  await refreshUntilSharedScopeKnown(cache, mutate, SPACE_ID, 'unknown');
  assert.deepEqual(calls, [[spaceScopesKey(SPACE_ID)]]);
});

test('stops once the shared Scope is known', async () => {
  const { cache, mutate, calls } = setup(withShared);
  await refreshUntilSharedScopeKnown(cache, mutate, SPACE_ID, 'unknown');
  assert.deepEqual(calls, []);
});

test('ignores entries of the main scope and of known characters', async () => {
  const { cache, mutate, calls } = setup(withoutShared);
  (cache as unknown as Map<string, unknown>).set(
    unstable_serialize(charactersBySpaceKey(SPACE_ID, true, true)),
    { data: [{ scopeId: 'hero' }] },
  );
  await refreshUntilSharedScopeKnown(cache, mutate, SPACE_ID, 'main');
  await refreshUntilSharedScopeKnown(cache, mutate, SPACE_ID, 'hero');
  assert.deepEqual(calls, []);
  await refreshUntilSharedScopeKnown(cache, mutate, SPACE_ID, 'another');
  assert.equal(calls.length, 1);
});
