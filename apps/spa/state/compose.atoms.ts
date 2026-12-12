import { atomFamily } from 'jotai-family';
import { atomWithReducer, atomWithStorage } from 'jotai/utils';
import { useMemo } from 'react';
import { composeReducer, makeInitialComposeState } from './compose.reducer';
import { isChannelPaneNode } from './panes';
import type { DraftScope, PaneInstanceId, PaneNode } from './view.types';

export type ComposeSize = 'AUTO' | 'LARGE';

export type ComposeSessionKey =
  | { scope: 'channel'; channelId: string }
  | {
      scope: 'pane';
      channelId: string;
      instanceId: PaneInstanceId;
    };

const areSessionKeysEqual = (a: ComposeSessionKey, b: ComposeSessionKey): boolean => {
  if (a.scope !== b.scope || a.channelId !== b.channelId) return false;
  if (a.scope === 'pane' && b.scope === 'pane') {
    return a.instanceId === b.instanceId;
  }
  return true;
};

export const composeAtomFamily = atomFamily(
  (_key: ComposeSessionKey) => atomWithReducer(makeInitialComposeState(), composeReducer),
  areSessionKeysEqual,
);

export const composeSizeAtom = atomWithStorage<ComposeSize>('composeSize', 'AUTO');

export const toComposeSessionKey = (
  channelId: string,
  instanceId: PaneInstanceId,
  draftScope: DraftScope = 'channel',
): ComposeSessionKey =>
  draftScope === 'pane'
    ? { scope: 'pane', channelId, instanceId }
    : { scope: 'channel', channelId };

export const releaseIsolatedComposeSessions = (removedNodes: PaneNode[]) => {
  for (const node of removedNodes) {
    if (isChannelPaneNode(node) && node.draftScope === 'pane') {
      composeAtomFamily.remove({
        scope: 'pane',
        channelId: node.data.channelId,
        instanceId: node.instanceId,
      });
    }
  }
};

export const useChannelComposeAtom = (
  channelId: string,
  instanceId: PaneInstanceId,
  draftScope: DraftScope = 'channel',
) => {
  const sessionKey = useMemo(
    () => toComposeSessionKey(channelId, instanceId, draftScope),
    [channelId, draftScope, instanceId],
  );
  return composeAtomFamily(sessionKey);
};
