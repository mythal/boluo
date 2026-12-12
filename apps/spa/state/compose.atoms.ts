import { atomFamily } from 'jotai-family';
import { atomWithReducer, atomWithStorage } from 'jotai/utils';
import { useMemo } from 'react';
import { composeReducer, makeInitialComposeState } from './compose.reducer';
import type { PaneInstanceId, PaneNode } from './view.types';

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
  isolated = false,
): ComposeSessionKey =>
  isolated ? { scope: 'pane', channelId, instanceId } : { scope: 'channel', channelId };

export const releaseIsolatedComposeSessions = (removedNodes: PaneNode[]) => {
  for (const node of removedNodes) {
    if (node.data.type === 'CHANNEL' && node.isolated) {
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
  isolated = false,
) => {
  const sessionKey = useMemo(
    () => toComposeSessionKey(channelId, instanceId, isolated),
    [channelId, instanceId, isolated],
  );
  return composeAtomFamily(sessionKey);
};
