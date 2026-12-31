import { refreshEntries } from '../entries/cache';
import { refreshUntilSharedScopeKnown } from '../scopes/space-scopes';
import { matchesCharactersBySpace } from '@boluo/hooks/useQueryCharacters';
import { useStore } from 'jotai';
import { useEffect } from 'react';
import { useSWRConfig } from 'swr';
import type { ChannelMembers, UserStatus } from '@boluo/api';
import { closeWebSocketNormally } from '@boluo/api/websocket/close';
import { recordWarn } from '../error';
import { startChatEffectWorker } from '../state/chat-effect-worker';
import { chatAtom, chatEffectsAtom } from '../state/chat.atoms';
import type { ChatEffect } from '../state/chat.types';

const swrKeyStartsWith =
  (...prefix: unknown[]) =>
  (key: unknown): boolean =>
    Array.isArray(key) && prefix.every((value, index) => key[index] === value);

const applyEffect = async (
  effect: ChatEffect,
  { mutate, cache }: Pick<ReturnType<typeof useSWRConfig>, 'mutate' | 'cache'>,
): Promise<void> => {
  switch (effect.type) {
    case 'CLOSE_CONNECTION':
      effect.connection.onclose = null;
      closeWebSocketNormally(effect.connection, effect.reason);
      return;
    case 'CHANNEL_CHANGED':
      if (effect.channel == null) {
        await Promise.all([
          mutate(['/channels/by_space', effect.spaceId]),
          mutate(['/channels/query', effect.channelId]),
        ]);
        return;
      }
      await Promise.all([
        mutate(['/channels/by_space', effect.spaceId]),
        mutate(['/channels/query', effect.channelId], effect.channel),
      ]);
      return;
    case 'CHANNEL_INVALIDATED':
      await Promise.all([
        mutate(['/channels/by_space', effect.spaceId]),
        mutate(['/channels/query', effect.channelId]),
        mutate(['/channels/members', effect.channelId]),
        mutate(swrKeyStartsWith('/documents/by_space', effect.spaceId)),
        mutate(swrKeyStartsWith('/characters/usages')),
      ]);
      return;
    case 'SPACE_CHANGED':
      await Promise.all([
        mutate(['/spaces/query', effect.spaceId], effect.space),
        mutate(['/spaces/members', effect.spaceId], effect.members, { revalidate: false }),
        mutate(['/spaces/my_space_member', effect.spaceId]),
        mutate(['/channels/by_space', effect.spaceId]),
        mutate(swrKeyStartsWith('/documents/by_space', effect.spaceId)),
      ]);
      return;
    case 'SPACE_INVALIDATED':
      await Promise.all([
        mutate(['/spaces/query', effect.spaceId]),
        mutate(['/spaces/members', effect.spaceId]),
        mutate(['/spaces/my_space_member', effect.spaceId]),
        mutate(['/spaces/users_status', effect.spaceId]),
        mutate(['/channels/by_space', effect.spaceId]),
        mutate(swrKeyStartsWith('/documents/by_space', effect.spaceId)),
      ]);
      return;
    case 'MEMBERS_UPDATED':
      await Promise.all([
        mutate<ChannelMembers>(['/channels/members', effect.channelId], (channelMembers) => {
          if (channelMembers != null) {
            return { ...channelMembers, members: effect.members };
          }
        }),
        mutate(swrKeyStartsWith('/documents/by_space', effect.spaceId)),
        mutate(swrKeyStartsWith('/characters/usages')),
      ]);
      return;
    case 'STATUS_UPDATED':
      await mutate<Record<string, UserStatus | undefined>>(
        ['/spaces/users_status', effect.spaceId],
        effect.statusMap,
      );
      return;
    case 'CHARACTER_CHANGED':
      await Promise.all([
        mutate(matchesCharactersBySpace(effect.spaceId)),
        mutate(['/characters/query', effect.spaceId, effect.characterId]),
        mutate(['/characters/usages', effect.spaceId, effect.characterId]),
      ]);
      return;
    case 'DOCUMENT_CHANGED':
      await mutate(swrKeyStartsWith('/documents/by_space', effect.spaceId));
      return;
    case 'DOCUMENT_PREVIEW_INVALIDATED':
      await mutate(
        swrKeyStartsWith('/documents/preview', effect.spaceId, effect.documentId),
        undefined,
        { revalidate: true },
      );
      return;
    case 'ENTRY_CHANGED':
      await Promise.all([
        refreshEntries(mutate, effect.spaceId, effect.scopeId, effect.entryId),
        refreshUntilSharedScopeKnown(cache, mutate, effect.spaceId, effect.scopeId),
      ]);
      return;
  }
};

const busyLanesByStore = new WeakMap<ReturnType<typeof useStore>, Set<string>>();

const busyLanesFor = (store: ReturnType<typeof useStore>): Set<string> => {
  let lanes = busyLanesByStore.get(store);
  if (lanes === undefined) {
    lanes = new Set<string>();
    busyLanesByStore.set(store, lanes);
  }
  return lanes;
};

export const useChatEffects = () => {
  const store = useStore();
  const { mutate, cache } = useSWRConfig();

  useEffect(
    () =>
      startChatEffectWorker({
        readQueue: () => store.get(chatEffectsAtom),
        subscribeQueue: (listener) => store.sub(chatEffectsAtom, listener),
        apply: (effect) => applyEffect(effect, { mutate, cache }),
        onHandled: (effectId) =>
          store.set(chatAtom, { type: 'effectsHandled', payload: { effectIds: [effectId] } }),
        onError: (error, { type }) =>
          recordWarn('Failed to apply a chat effect', { error, effect: type }),
        busyLanes: busyLanesFor(store),
      }),
    [cache, mutate, store],
  );
};
