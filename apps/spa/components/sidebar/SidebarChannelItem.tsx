import type { Channel, ChannelType } from '@boluo/api';
import clsx from 'clsx';
import Drama from '@boluo/icons/Drama';
import Hash from '@boluo/icons/Hash';
import Lock from '@boluo/icons/Lock';
import MoveVertical from '@boluo/icons/MoveVertical';
import { type Atom, atom, useAtomValue, useSetAtom } from 'jotai';
import { type FC, useCallback, useMemo } from 'react';
import { useIntl } from 'react-intl';
import Icon from '@boluo/ui/Icon';
import { useRequestComposeFocus } from '../../hooks/useComposeFocusRequest';
import { useOpenPane } from '../../hooks/useOpenPane';
import { paneHrefWithRoute } from '../../href';
import { chatAtom, chatSessionGenerationAtom, isChatInitializedAtom } from '../../state/chat.atoms';
import { channelReadFamily } from '../../state/unread.atoms';
import { useIsReordering } from '../../hooks/useIsReordering';
import { findLast, last } from 'list';
import { type MessageItem } from '../../state/channel.types';
import { SidebarChannelItemPreview } from './SidebarChannelItemPreview';
import { SidebarChannelItemOrderableBox } from '../SidebarChannelItemOrderableBox';
import { SidebarChannelItemButtons } from './SidebarChannelItemButtons';
import {
  pingScrollRequest,
  useActiveRemotePings,
  useRequestChannelJump,
} from '../../channel-ping/hooks';
import { dismissChannelMessagePingsAtom } from '../../channel-ping/store';
import { isChannelHistoryFull, isChannelHistoryInitialized } from '../../state/channel.reducer';
import { useSidebarChannelMessages } from '../../hooks/useSidebarChannelMessages';

interface Props {
  channel: Channel;
  isMember: boolean;
  active: boolean;
  overlay?: boolean;
  myId: string | null | undefined;
  disableOrderingContainer?: boolean;
}
export type LatestMessageAtom = Atom<
  'UNREADABLE' | 'UNLOAD' | 'EMPTY' | 'NONE_VISIBLE' | MessageItem
>;

const styles = {
  container: clsx('px-3 py-0.5'),
  item: clsx(
    'group relative w-full py-1.5 text-sm px-1 rounded',
    'grid gap-1 grid-cols-[1.25rem_1fr_auto] grid-rows-[auto_auto] items-start',
  ),
};

export const SidebarChannelItem: FC<Props> = ({
  channel,
  isMember,
  active,
  overlay = false,
  myId,
  disableOrderingContainer = false,
}) => {
  const openPane = useOpenPane();
  const intl = useIntl();
  const isReordering = useIsReordering();
  const isOrderingEnabled = isReordering && !disableOrderingContainer;

  const channelStateAtom = useMemo(
    () => atom((read) => read(chatAtom).channels[channel.id]),
    [channel.id],
  );
  const historyStateAtom = useMemo(
    () => atom((read) => read(channelStateAtom)?.historyState),
    [channelStateAtom],
  );
  const historyState = useAtomValue(historyStateAtom);
  const chatInitialized = useAtomValue(isChatInitializedAtom);
  const sessionGeneration = useAtomValue(chatSessionGenerationAtom);
  const isReadable = channel.isPublic || isMember;
  const shouldPreload =
    isReadable &&
    chatInitialized &&
    !active &&
    (historyState == null || historyState === 'UNINITIALIZED');
  const { data: preloaded } = useSidebarChannelMessages(
    channel.spaceId,
    sessionGeneration,
    channel.id,
    shouldPreload,
  );
  const preloadedHistoryExhausted = preloaded?.historyExhausted ?? false;
  const formalHistoryInitialized = historyState === 'PARTIAL' || historyState === 'FULL';
  const preloadedMessages = formalHistoryInitialized ? undefined : preloaded?.messages;
  const latestMessageAtom: LatestMessageAtom = useMemo(
    () =>
      atom((read) => {
        if (!isReadable) return 'UNREADABLE';
        const channelState = read(channelStateAtom);
        const messages = channelState?.messages.ordered;
        const latestMessage = messages
          ? findLast((message) => !message.folded, messages)
          : undefined;
        if (channelState && isChannelHistoryInitialized(channelState)) {
          if (latestMessage) return latestMessage;
          return channelState.messages.ordered.length === 0 && isChannelHistoryFull(channelState)
            ? 'EMPTY'
            : 'NONE_VISIBLE';
        }

        const preloadedLatestMessage = preloadedMessages
          ? findLast((message) => !message.folded, preloadedMessages)
          : undefined;
        if (latestMessage && preloadedLatestMessage) {
          return latestMessage.pos >= preloadedLatestMessage.pos
            ? latestMessage
            : preloadedLatestMessage;
        }
        if (latestMessage) return latestMessage;
        if (preloadedLatestMessage) return preloadedLatestMessage;
        if ((messages && last(messages)) || (preloadedMessages && last(preloadedMessages))) {
          return 'NONE_VISIBLE';
        }
        return preloadedHistoryExhausted ? 'EMPTY' : 'UNLOAD';
      }),
    [channelStateAtom, isReadable, preloadedHistoryExhausted, preloadedMessages],
  );
  const hasUnread = useAtomValue(
    useMemo(() => {
      const ReadPositionAtom = channelReadFamily(channel.id);
      return atom((get) => {
        const latestMessage = get(latestMessageAtom);
        const readPosition = get(ReadPositionAtom);
        if (typeof latestMessage === 'string') return false;
        return readPosition < latestMessage.pos;
      });
    }, [channel.id, latestMessageAtom]),
  );
  const labelReorder = intl.formatMessage({ defaultMessage: 'Reorder channel' });
  const requestComposeFocus = useRequestComposeFocus();
  const requestChannelJump = useRequestChannelJump();
  const dismissMessagePings = useSetAtom(dismissChannelMessagePingsAtom);
  const primaryRemotePing = useActiveRemotePings(channel.id, myId ?? null)[0] ?? null;
  const handleClick: React.MouseEventHandler<HTMLAnchorElement> = useCallback(
    (e) => {
      e.preventDefault();
      if (isOrderingEnabled) {
        return;
      }
      if (primaryRemotePing != null) {
        requestChannelJump(channel.id, pingScrollRequest(primaryRemotePing.state));
        dismissMessagePings({
          channelId: channel.id,
          messageId: primaryRemotePing.state.messageId,
        });
      }
      requestComposeFocus(channel.id, e);
      openPane({ type: 'CHANNEL', channelId: channel.id }, 'auto');
    },
    [
      channel.id,
      dismissMessagePings,
      isOrderingEnabled,
      openPane,
      primaryRemotePing,
      requestChannelJump,
      requestComposeFocus,
    ],
  );
  const channelHref = paneHrefWithRoute(channel.spaceId, {
    type: 'CHANNEL',
    channelId: channel.id,
  });
  const iconButton = useMemo(
    () => (
      <button
        className={clsx(
          'group/icon relative h-full',
          active ? 'text-text-primary' : 'text-text-subtle group-hover:text-text-secondary',
          isOrderingEnabled ? 'cursor-grab' : '',
        )}
        aria-label={isOrderingEnabled ? labelReorder : undefined}
      >
        <ChannelItemIcon channelType={channel.type} isReordering={isOrderingEnabled} />
      </button>
    ),
    [active, channel.type, isOrderingEnabled, labelReorder],
  );
  const channelName = (
    <span className="text-left">
      {channel.isPublic ? '' : <Icon className="text-text-secondary mr-1" icon={Lock} />}
      <span className="font-semibold">{channel.name}</span>
    </span>
  );
  const messagePreview = useMemo(
    () => (
      <SidebarChannelItemPreview
        myId={myId}
        latestMessageAtom={latestMessageAtom}
        spaceId={channel.spaceId}
        channelId={channel.id}
        hasUnread={hasUnread}
        preloadedMessages={preloadedMessages}
        primaryPing={primaryRemotePing}
      />
    ),
    [
      channel.id,
      channel.spaceId,
      hasUnread,
      latestMessageAtom,
      myId,
      preloadedMessages,
      primaryRemotePing,
    ],
  );
  const buttons = useMemo(() => <SidebarChannelItemButtons channelId={channel.id} />, [channel.id]);
  if (isOrderingEnabled) {
    return (
      <SidebarChannelItemOrderableBox
        channelId={channel.id}
        ordering={isReordering}
        overlay={overlay}
      >
        <div className={styles.container}>
          <span
            className={clsx(styles.item, 'bg-sidebar-item-hover-bg cursor-grab')}
            onClick={handleClick}
          >
            {iconButton}
            {channelName}
            {messagePreview}
          </span>
        </div>
      </SidebarChannelItemOrderableBox>
    );
  }

  if (disableOrderingContainer) {
    return (
      <div className={styles.container}>
        <a
          href={channelHref}
          className={clsx(
            styles.item,
            'cursor-pointer',
            active ? 'bg-sidebar-item-active-bg' : 'hover:bg-sidebar-item-hover-bg',
          )}
          onClick={handleClick}
        >
          {iconButton}
          {channelName}
          {messagePreview}
          {buttons}
        </a>
      </div>
    );
  }

  return (
    <SidebarChannelItemOrderableBox
      channelId={channel.id}
      ordering={isReordering}
      overlay={overlay}
    >
      <div className={styles.container}>
        <a
          href={channelHref}
          className={clsx(
            styles.item,
            'cursor-pointer',
            active ? 'bg-sidebar-item-active-bg' : 'hover:bg-sidebar-item-hover-bg',
          )}
          onClick={handleClick}
        >
          {iconButton}
          {channelName}
          {messagePreview}
          {buttons}
        </a>
      </div>
    </SidebarChannelItemOrderableBox>
  );
};

const ChannelItemIcon: FC<{ channelType: ChannelType; isReordering: boolean }> = ({
  channelType,
  isReordering,
}) => {
  let icon = Hash;
  if (isReordering) {
    icon = MoveVertical;
  } else if (channelType === 'IN_GAME') {
    icon = Drama;
  }
  return <Icon className="ChannelItemIcon" icon={icon} />;
};
