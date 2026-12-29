import assert from 'node:assert/strict';
import test from 'node:test';
import { atom, createStore } from 'jotai';
import type { SpeakerCountersState } from '../counters/types';
import type { SpacePresetsState } from '../presets/types';
import { createCallablePresetsAtom } from './callable-presets';

const ready = {
  type: 'Ready',
  entries: [],
  isRefreshing: false,
  lastRefreshFailed: false,
} as const;

const isIncomplete = (counters: SpeakerCountersState, spacePresets: SpacePresetsState) =>
  createStore().get(createCallablePresetsAtom(atom(counters), atom(spacePresets))).isIncomplete;

test('presets are incomplete while they load and after they failed to load', () => {
  const noCharacter = { type: 'Unavailable' } as const;
  assert.equal(isIncomplete(noCharacter, ready), false);
  for (const type of ['Loading', 'Error'] as const) {
    assert.equal(isIncomplete({ type }, ready), true, type);
    assert.equal(isIncomplete(noCharacter, { type }), true, type);
  }
});
