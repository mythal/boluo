import { atom, useAtomValue, useStore } from 'jotai';
import { type FC, useCallback, useEffect, useMemo, useState } from 'react';
import { chatAtom } from '../../state/chat.atoms';
import { FormattedMessage, useIntl } from 'react-intl';
import { COUNTER_COMPONENT_TYPE } from '@boluo/components/counter';
import { messageToParsed } from '@boluo/interpreter';
import { messageSummary } from '../../message-summary';
import { binarySearchPosList } from '@boluo/sort';
import { type LatestMessageAtom } from './SidebarChannelItem';
import { type MessageItem, type PreviewItem } from '../../state/channel.types';
import { useQuerySpaceMembers } from '@boluo/hooks/useQuerySpaceMembers';
import { useResolvePingNickname } from '../../channel-ping/hooks';
import type { ChannelPingEntry } from '../../channel-ping/store';
import { PingIcon } from '@boluo/ui/chat/PingIcon';
import clsx from 'clsx';
import type { List } from 'list';
import type { ComponentReportEntity, Message } from '@boluo/api';
import { useMessageComponentChanges } from '../pane-channel/MessageComponentChanges';
import { changeText } from '../pane-channel-export/component-report';

interface Props {
  hasUnread: boolean;
  latestMessageAtom: LatestMessageAtom;
  spaceId: string;
  channelId: string;
  myId: string | null | undefined;
  preloadedMessages: List<MessageItem> | undefined;
  primaryPing?: ChannelPingEntry | null;
}

const TYPING_TIMEOUT = 2000;

const soleStateChange = (message: Message): ComponentReportEntity | null => {
  if (message.whisperToUsers != null || !message.hasEntryEffects) return null;
  const [entity, ...others] = messageToParsed(message.text, message.entities).entities;
  return others.length === 0 &&
    entity?.type === 'ComponentReport' &&
    entity.report.type === 'Change'
    ? entity
    : null;
};

export const SidebarChannelItemPreview: FC<Props> = ({
  hasUnread,
  spaceId,
  channelId,
  latestMessageAtom,
  myId,
  preloadedMessages,
  primaryPing = null,
}) => {
  const intl = useIntl();
  const store = useStore();
  const previewMapAtom = useMemo(
    () => atom((read) => read(chatAtom).channels[channelId]?.previewMap),
    [channelId],
  );
  const messagesAtom = useMemo(
    () => atom((read) => read(chatAtom).channels[channelId]?.messages),
    [channelId],
  );

  // Sort by timestamp, ascending (oldest first), so we can schedule a single timeout
  // to re-check when the oldest preview expires.
  const [recentPreviews, setRecentPreviews] = useState<PreviewItem[]>([]);
  const updateRecentPreviews = useCallback(() => {
    const now = Date.now();
    const previewMap = store.get(previewMapAtom) ?? {};
    const messages = store.get(messagesAtom);
    const hasMessageAtPos = (pos: number): boolean => {
      if (messages) {
        const [, message] = binarySearchPosList(messages.ordered, pos);
        if (message) return true;
      }
      if (preloadedMessages) {
        const [, message] = binarySearchPosList(preloadedMessages, pos);
        if (message) return true;
      }
      return false;
    };
    const previews = Object.values(previewMap).filter(
      (preview) =>
        preview.senderId !== myId &&
        preview.edit == null &&
        !hasMessageAtPos(preview.pos) &&
        now - preview.timestamp < TYPING_TIMEOUT &&
        (preview.text == null || preview.text.length > 0),
    );
    previews.sort((a, b) => a.timestamp - b.timestamp);
    setRecentPreviews((oldPreviews): PreviewItem[] => {
      if (previews.length !== oldPreviews.length) {
        return previews;
      }
      for (let i = 0; i < previews.length; i++) {
        const newPreview = previews[i]!;
        const oldPreview = oldPreviews[i]!;
        if (newPreview.timestamp !== oldPreview.timestamp || newPreview.id !== oldPreview.id) {
          return previews;
        }
      }
      return oldPreviews;
    });
  }, [messagesAtom, myId, preloadedMessages, previewMapAtom, store]);

  // Update recent previews when previewMap/messages changes
  useEffect(() => {
    const handle = window.setTimeout(updateRecentPreviews, 0);
    const unsubscribe = store.sub(previewMapAtom, updateRecentPreviews);
    const unsubscribeMessages = store.sub(messagesAtom, updateRecentPreviews);
    return () => {
      window.clearTimeout(handle);
      unsubscribe();
      unsubscribeMessages();
    };
  }, [messagesAtom, previewMapAtom, store, updateRecentPreviews]);

  // Schedule re-check when the oldest preview expires
  const oldestRecentPreviewTimestamp = recentPreviews[0]?.timestamp;
  useEffect(() => {
    if (oldestRecentPreviewTimestamp == null) return;
    const now = Date.now();
    const distance = now - oldestRecentPreviewTimestamp;
    const delay = distance < TYPING_TIMEOUT ? TYPING_TIMEOUT - distance : 0;
    const handle = window.setTimeout(updateRecentPreviews, delay);
    return () => window.clearTimeout(handle);
  }, [oldestRecentPreviewTimestamp, updateRecentPreviews]);

  const latestMessage = useAtomValue(latestMessageAtom);
  const latestMessageText = useMemo(
    () => (typeof latestMessage === 'string' ? '' : messageSummary(intl, latestMessage)),
    [intl, latestMessage],
  );
  const stateChange = useMemo(
    () => (typeof latestMessage === 'string' ? null : soleStateChange(latestMessage)),
    [latestMessage],
  );
  const someoneIsTyping = recentPreviews.length > 0;
  if (primaryPing != null) {
    return <SidebarChannelPingPreview spaceId={spaceId} ping={primaryPing} />;
  }
  const containerClass: string = clsx(
    'col-start-2 h-5 w-full overflow-hidden',
    someoneIsTyping ? 'animate-pulse text-text-secondary' : '',
  );
  if (someoneIsTyping) {
    return (
      <div className={containerClass}>
        <TypingHint spaceId={spaceId} recentPreviews={recentPreviews} />
      </div>
    );
  }
  return (
    <div className={containerClass}>
      {typeof latestMessage !== 'string' && (
        <div data-is-action={latestMessage.isAction} className="truncate text-sm italic">
          {hasUnread && (
            <span className="bg-action-toggle-indicator-on my-px mr-1 inline-block h-2 w-2 rounded-full">
              <span className="sr-only">
                <FormattedMessage defaultMessage="[Unread]" />
              </span>
            </span>
          )}
          <span className="text-text-secondary group-hover:text-text-primary mr-1">
            {latestMessage.name}
            {latestMessage.isAction ? '' : ':'}
          </span>
          <span className="text-text-muted group-hover:text-text-secondary">
            {stateChange != null ? (
              <StateChangePreview
                spaceId={spaceId}
                message={latestMessage}
                entity={stateChange}
                fallback={latestMessageText}
              />
            ) : (
              latestMessageText || '…'
            )}
          </span>
        </div>
      )}
      {latestMessage === 'UNLOAD' && (
        <div className="bg-text-subtle/20 h-4 w-full rounded-md"></div>
      )}
      {latestMessage === 'UNREADABLE' && (
        <div className="text-text-muted truncate text-sm">
          <FormattedMessage
            defaultMessage="Not joined"
            description="Shown in place of the latest message of a secret channel the user is not a member of"
          />
        </div>
      )}
      {latestMessage === 'EMPTY' && (
        <div className="text-text-muted truncate text-sm">
          <FormattedMessage defaultMessage="No messages yet" />
        </div>
      )}
      {latestMessage === 'NONE_VISIBLE' && <div className="text-text-muted">-</div>}
    </div>
  );
};

const TypingHint: FC<{ spaceId: string; recentPreviews: PreviewItem[] }> = ({
  spaceId,
  recentPreviews,
}) => {
  const intl = useIntl();
  const { data: members } = useQuerySpaceMembers(spaceId);
  const typingNames: string[] = useMemo(() => {
    const previews: PreviewItem[] = [];
    const masterPreview = recentPreviews.find((preview) => preview.isMaster);
    if (masterPreview) {
      previews.push(masterPreview);
    }
    for (const preview of recentPreviews) {
      if (preview.isMaster) continue;
      if (previews.find((x) => x.senderId === preview.senderId)) continue;
      previews.push(preview);
    }
    return previews.map(
      ({ name, senderId }) =>
        name ||
        members?.[senderId]?.user.nickname ||
        intl.formatMessage({ defaultMessage: 'No Name' }),
    );
  }, [intl, members, recentPreviews]);
  const [first, second, ...others] = typingNames;
  if (second == null) {
    return <FormattedMessage defaultMessage="{name} is composing…" values={{ name: first }} />;
  }
  if (others.length === 0) {
    return (
      <FormattedMessage
        defaultMessage="{a} and {b} are composing…"
        values={{ a: first, b: second }}
      />
    );
  }
  return (
    <FormattedMessage
      defaultMessage="{name} and {count} others are composing…"
      values={{ name: first, count: typingNames.length - 1 }}
    />
  );
};

// A sent change stays the same, and `useSend` refreshes the user's own ones.
const STATE_CHANGE_QUERY_CONFIG = { refreshInterval: 0, revalidateOnFocus: false };

const StateChangePreview: FC<{
  spaceId: string;
  message: Message;
  entity: ComponentReportEntity;
  fallback: string;
}> = ({ spaceId, message, entity, fallback }) => {
  const intl = useIntl();
  const { changes } = useMessageComponentChanges(spaceId, message.id, {
    messageRevision: message.rev,
    entity,
    historyConfig: STATE_CHANGE_QUERY_CONFIG,
  });
  if (
    changes.length === 0 ||
    changes.some(({ component }) => component.componentType !== COUNTER_COMPONENT_TYPE)
  ) {
    return fallback;
  }
  return changes
    .map(
      ({ component, displayName, before, after }) =>
        `${displayName || component.key} ${changeText(intl, component.componentType, before, after)}`,
    )
    .join(', ');
};

const SidebarChannelPingPreview: FC<{ spaceId: string; ping: ChannelPingEntry }> = ({
  spaceId,
  ping,
}) => {
  const resolveNickname = useResolvePingNickname(spaceId);
  const nickname = ping.state.senderName ?? resolveNickname(ping.senderId, ping.isSelf);
  const isStrong = ping.phase === 'strong';
  return (
    <div
      className={clsx(
        'col-start-2 flex h-5 w-full items-center gap-1 overflow-hidden text-sm',
        isStrong ? 'text-text-primary' : 'text-text-secondary',
      )}
    >
      <PingIcon emoji={ping.state.emoji} className="h-3.5 w-3.5 shrink-0" />
      <span className={clsx('truncate', isStrong && 'font-medium')}>
        <FormattedMessage defaultMessage="{name} marked a message" values={{ name: nickname }} />
      </span>
    </div>
  );
};
