import { refreshEntries } from '../entries/cache';
import { refreshUntilSharedScopeKnown } from '../scopes/space-scopes';
import { matchesCharactersBySpace } from '@boluo/hooks/useQueryCharacters';
import { useAtomValue, useSetAtom } from 'jotai';
import { useEffect } from 'react';
import { useSWRConfig } from 'swr';
import type { ChannelMembers, UserStatus } from '@boluo/api';
import { closeWebSocketNormally } from '@boluo/api/websocket/close';
import { chatAtom, chatEffectsAtom } from '../state/chat.atoms';
import type { ChatEffect } from '../state/chat.types';

const swrKeyStartsWith =
  (...prefix: unknown[]) =>
  (key: unknown): boolean =>
    Array.isArray(key) && prefix.every((value, index) => key[index] === value);

export const applyEffect = async (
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
        await mutate(['/channels/by_space', effect.spaceId]);
        await mutate(['/channels/query', effect.channelId]);
        return;
      }
      await mutate(['/channels/by_space', effect.spaceId]);
      await mutate(['/channels/query', effect.channelId], effect.channel);
      return;
    case 'CHANNEL_INVALIDATED':
      await mutate(['/channels/by_space', effect.spaceId]);
      await mutate(['/channels/query', effect.channelId]);
      await mutate(['/channels/members', effect.channelId]);
      await mutate(swrKeyStartsWith('/characters/usages'));
      return;
    case 'SPACE_CHANGED':
      await Promise.all([
        mutate(['/spaces/query', effect.spaceId], effect.space),
        mutate(['/spaces/members', effect.spaceId], effect.members, { revalidate: false }),
        mutate(['/spaces/my_space_member', effect.spaceId]),
        mutate(['/channels/by_space', effect.spaceId]),
      ]);
      return;
    case 'SPACE_INVALIDATED':
      await mutate(['/spaces/query', effect.spaceId]);
      await mutate(['/spaces/members', effect.spaceId]);
      await mutate(['/spaces/my_space_member', effect.spaceId]);
      await mutate(['/spaces/users_status', effect.spaceId]);
      await mutate(['/channels/by_space', effect.spaceId]);
      return;
    case 'MEMBERS_UPDATED':
      await mutate<ChannelMembers>(['/channels/members', effect.channelId], (channelMembers) => {
        if (channelMembers != null) {
          return { ...channelMembers, members: effect.members };
        }
      });
      await mutate(swrKeyStartsWith('/characters/usages'));
      return;
    case 'STATUS_UPDATED':
      await mutate<Record<string, UserStatus | undefined>>(
        ['/spaces/users_status', effect.spaceId],
        effect.statusMap,
      );
      return;
    case 'CHARACTER_CHANGED':
      await mutate(matchesCharactersBySpace(effect.spaceId));
      await mutate(['/characters/query', effect.spaceId, effect.characterId]);
      await mutate(['/characters/usages', effect.spaceId, effect.characterId]);
      return;
    case 'ENTRY_CHANGED':
      await Promise.all([
        refreshEntries(mutate, effect.spaceId, effect.scopeId, effect.entryId),
        refreshUntilSharedScopeKnown(cache, mutate, effect.spaceId, effect.scopeId),
      ]);
      return;
  }
};

export const useChatEffects = () => {
  const effects = useAtomValue(chatEffectsAtom);
  const dispatch = useSetAtom(chatAtom);
  const { mutate, cache } = useSWRConfig();

  useEffect(() => {
    if (effects.length === 0) return;
    let active = true;
    const run = async () => {
      for (const effect of effects) {
        await applyEffect(effect, { mutate, cache });
      }
      if (!active) return;
      dispatch({
        type: 'effectsHandled',
        payload: { effectIds: effects.map((effect) => effect.id) },
      });
    };
    void run();
    return () => {
      active = false;
    };
  }, [cache, dispatch, effects, mutate]);
};
