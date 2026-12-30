import { useNameColorMapper } from '../state/colorVision';
import { useQueryChannelMembers } from '@boluo/hooks/useQueryChannelMembers';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { useQuerySpaceMembers } from '@boluo/hooks/useQuerySpaceMembers';
import { classifyLightOrDark } from '@boluo/theme';
import { atom, useAtomValue, useSetAtom } from 'jotai';
import { selectAtom } from 'jotai/utils';
import { useCallback, useEffect, useMemo } from 'react';
import type { ScrollToMessageRequest } from '../hooks/useChannelAtoms';
import { resolveMessageColor } from '../hooks/useMessageColor';
import { useResolvedTheme } from '../hooks/useResolvedTheme';
import { connectionStateAtom } from '../state/chat.atoms';
import { usePaneSlotContext } from '../state/view.context';
import type { ChannelPingTarget, PingEmoji } from './codec';
import {
  type ChannelPingEntry,
  type MessagePing,
  type WithMaster,
  areMessagePingsEqual,
  channelPingClockAtomFamily,
  channelPingProjectionAtomFamily,
  mastersFirst,
  reconnectedChannelPingsAtom,
  resetChannelPingsAtom,
  selectMessagePing,
  selfPingAtomFamily,
  toggleChannelPingAtom,
} from './store';

const pendingChannelJumpAtom = atom<Record<string, ScrollToMessageRequest | undefined>>({});

const claimPendingChannelJumpAtom = atom(
  null,
  (get, set, channelId: string): ScrollToMessageRequest | undefined => {
    const prev = get(pendingChannelJumpAtom);
    const pending = prev[channelId];
    if (pending == null) return undefined;
    const next = { ...prev };
    delete next[channelId];
    set(pendingChannelJumpAtom, next);
    return pending;
  },
);

/** Binds outbound channel ping reconnect/reset lifecycle to the active Space connection. */
export const useChannelPingConnection = (spaceId: string): void => {
  const connectionState = useAtomValue(connectionStateAtom);
  const connection = connectionState.type === 'CONNECTED' ? connectionState.connection : null;
  const reconnected = useSetAtom(reconnectedChannelPingsAtom);
  const reset = useSetAtom(resetChannelPingsAtom);

  useEffect(() => {
    return () => {
      reset();
    };
  }, [reset, spaceId]);

  useEffect(() => {
    if (connection != null) {
      reconnected();
    }
  }, [connection, reconnected]);
};

// Events keep loaded members up to date, so they are only requested if they are missing.
const MASTERS_QUERY_CONFIG = {
  refreshInterval: 0,
  revalidateIfStale: false,
  revalidateOnFocus: false,
};

/** Pings with those of Game Masters first. Members are only requested while there are pings. */
export const usePingsMastersFirst = <T extends { readonly senderId: string }>(
  channelId: string,
  spaceId: string | undefined,
  pings: readonly T[],
): readonly WithMaster<T>[] => {
  const { data } = useQueryChannelMembers(
    pings.length > 0 ? channelId : null,
    spaceId,
    MASTERS_QUERY_CONFIG,
  );
  return useMemo(() => {
    const masterIds = new Set(
      data?.members.filter(({ channel }) => channel.isMaster).map(({ user }) => user.id),
    );
    return mastersFirst(pings, masterIds);
  }, [data, pings]);
};

/**
 * Returns remote pings for `channelId` that have not been dismissed, those of Game Masters
 * first and then newest first, and drives the per-channel phase/expiry clock whenever a
 * ping has an upcoming `strong -> linger` or expiry boundary.
 */
export const useActiveRemotePings = (
  channelId: string,
  spaceId: string | undefined,
  selfUserId: string | null,
): readonly WithMaster<ChannelPingEntry>[] => {
  const projection = useAtomValue(channelPingProjectionAtomFamily({ channelId, selfUserId }));
  const setClock = useSetAtom(channelPingClockAtomFamily(channelId));

  useEffect(() => {
    const { nextTransitionAt } = projection;
    if (nextTransitionAt == null) return;
    const delay = Math.max(0, nextTransitionAt - Date.now());
    const timer = window.setTimeout(() => {
      setClock(nextTransitionAt);
    }, delay);
    return () => {
      window.clearTimeout(timer);
    };
  }, [projection, setClock]);

  const active = useMemo(
    () => projection.entries.filter((ping) => !ping.isSelf && !ping.dismissed),
    [projection],
  );
  return usePingsMastersFirst(channelId, spaceId, active);
};

/** Narrow per-message ping selector so un-pinged rows never re-render or read member/theme hooks. */
export const useMessagePing = (
  channelId: string,
  messageId: string,
  selfUserId: string | null,
  disabled = false,
): MessagePing | undefined => {
  const messagePingAtom = useMemo(
    () =>
      selectAtom(
        channelPingProjectionAtomFamily({ channelId, selfUserId }),
        (projection) => (disabled ? undefined : selectMessagePing(projection, messageId)),
        areMessagePingsEqual,
      ),
    [channelId, disabled, messageId, selfUserId],
  );
  return useAtomValue(messagePingAtom);
};

export const useSelfPingEmojiForMessage = (
  channelId: string,
  messageId: string,
): PingEmoji | null => {
  const selfPingEmojiAtom = useMemo(
    () =>
      selectAtom(selfPingAtomFamily(channelId), (self) =>
        self?.state.messageId === messageId ? self.state.emoji : null,
      ),
    [channelId, messageId],
  );
  return useAtomValue(selfPingEmojiAtom);
};

/** Looks up a ping sender's user, preferring the current user for self pings. */
const useResolvePingUser = (spaceId: string) => {
  const { data: currentUser } = useQueryCurrentUser();
  const { data: members } = useQuerySpaceMembers(spaceId);
  return useCallback(
    (senderId: string, isSelf: boolean) =>
      (isSelf && currentUser?.id === senderId ? currentUser : undefined) ??
      members?.[senderId]?.user,
    [currentUser, members],
  );
};

/** Resolves display nickname for ping senders on demand. */
export const useResolvePingNickname = (
  spaceId: string,
): ((senderId: string, isSelf: boolean) => string) => {
  const resolveUser = useResolvePingUser(spaceId);
  return useCallback(
    (senderId: string, isSelf: boolean) => resolveUser(senderId, isSelf)?.nickname?.trim() || '...',
    [resolveUser],
  );
};

/** Resolves theme-adapted accent color for a ping sender (character color with user color fallback). */
export const useResolvePingSenderColor = (
  spaceId: string,
): ((sender: {
  senderId: string;
  isSelf: boolean;
  senderColor?: string;
  senderColorSeed?: string;
}) => string | undefined) => {
  const resolveUser = useResolvePingUser(spaceId);
  const mapNameColor = useNameColorMapper();
  const lightOrDark = classifyLightOrDark(useResolvedTheme());

  return useCallback(
    ({ senderId, isSelf, senderColor, senderColorSeed }) => {
      const user = resolveUser(senderId, isSelf);
      if (!senderColor && user == null) return undefined;
      return mapNameColor(
        resolveMessageColor(
          senderId,
          user?.defaultColor ?? '',
          senderColor,
          senderColorSeed,
          lightOrDark,
        ),
      );
    },
    [mapNameColor, lightOrDark, resolveUser],
  );
};

/** Scroll request that brings a ping's target message into view. */
export const pingScrollRequest = ({
  messageId,
  pos,
  inGame,
  archived,
}: ChannelPingEntry['state']): ScrollToMessageRequest => ({ messageId, pos, inGame, archived });

export const useToggleChannelPing = (channelId: string): ((target: ChannelPingTarget) => void) => {
  const toggle = useSetAtom(toggleChannelPingAtom);
  return useCallback(
    (target: ChannelPingTarget) => {
      toggle({ channelId, target });
    },
    [channelId, toggle],
  );
};

export const useRequestChannelJump = () => {
  const setPending = useSetAtom(pendingChannelJumpAtom);
  return useCallback(
    (channelId: string, request: ScrollToMessageRequest) => {
      setPending((prev) => ({ ...prev, [channelId]: request }));
    },
    [setPending],
  );
};

export const useConsumePendingChannelJump = (
  channelId: string,
  setScrollToMessage: (request: ScrollToMessageRequest) => void,
): void => {
  const { focused } = usePaneSlotContext();
  const pendingMap = useAtomValue(pendingChannelJumpAtom);
  const claimPending = useSetAtom(claimPendingChannelJumpAtom);
  const pending = pendingMap[channelId];

  useEffect(() => {
    if (!focused || pending == null) return;
    const claimed = claimPending(channelId);
    if (claimed != null) {
      setScrollToMessage(claimed);
    }
  }, [channelId, claimPending, focused, pending, setScrollToMessage]);
};
