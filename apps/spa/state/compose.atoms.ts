import { atomFamily } from 'jotai-family';
import { atomWithReducer, atomWithStorage } from 'jotai/utils';
import { composeReducer, makeInitialComposeState } from './compose.reducer';
import type { PaneId } from './pane-workspace.types';

export type ComposeSize = 'AUTO' | 'LARGE';

interface Key {
  channelId: string;
  paneId: PaneId;
}

const areEqual = (a: Key, b: Key) => a.channelId === b.channelId && a.paneId === b.paneId;

// TODO: clean up
export const composeAtomFamily = atomFamily(
  (_key: Key) => atomWithReducer(makeInitialComposeState(), composeReducer),
  areEqual,
);

export const composeSizeAtom = atomWithStorage<ComposeSize>('composeSize', 'AUTO');
