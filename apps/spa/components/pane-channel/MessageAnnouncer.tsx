import { messageToParsed } from '@boluo/interpreter';
import { useAtomValue, useStore } from 'jotai';
import { empty, type List } from 'list';
import { type FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type IntlShape, useIntl } from 'react-intl';
import { useIsMobileViewport } from '../../breakpoint';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { matchesFilter } from '../../state/channel-filter';
import { useMember } from '../../hooks/useMember';
import { findArrivals } from '../../message-arrivals';
import { rolledScripts } from '../../script-rolls/evaluate';
import { useScriptStates } from '../../script-rolls/useScriptStates';
import type { MessageItem } from '../../state/channel.types';
import { chatAtom } from '../../state/chat.atoms';
import { desktopVisibleChannelIdsAtom, mobileVisibleChannelIdsAtom } from '../../state/view.atoms';
import { counterChangesText } from '../../counters/change-text';
import { SENT_CHANGE_QUERY_CONFIG, useMessageComponentChanges } from './MessageComponentChanges';
import { shownText } from './shown-text';
import type { Channel } from '@boluo/api';

const COLLECT_MS = 300;
/** Screen readers repeat themselves when several messages appear at once. */
const ANNOUNCE_INTERVAL_MS = 200;
const MAX_ANNOUNCED_ONE_BY_ONE = 5;
/** Long enough for screen readers. Afterwards, users would come across it again. */
const REMOVE_AFTER_MS = 10_000;

type Announcement =
  | { type: 'MESSAGE'; key: string; message: MessageItem }
  | { type: 'COUNT'; key: string; count: number };

const NO_MESSAGES: List<MessageItem> = empty();

const showsResult = ({ text, entities }: MessageItem): boolean =>
  messageToParsed(text, entities).entities.some(
    ({ type }) => type === 'Expr' || type === 'ComponentReport',
  );

const useAnnouncements = (channelId: string, myId: string | undefined) => {
  const store = useStore();
  const { filterAtom } = useChannelAtoms();
  const latestCreatedAtRef = useRef<number | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  useEffect(() => {
    const isWorthReading = (message: MessageItem): boolean =>
      message.senderId !== myId || showsResult(message);
    let waitingIds: string[] = [];
    let timer: number | undefined;
    const announce = () => {
      timer = undefined;
      const [key, ...otherIds] = waitingIds;
      if (key === undefined) return;
      if (waitingIds.length > MAX_ANNOUNCED_ONE_BY_ONE) {
        const count = waitingIds.length;
        waitingIds = [];
        setAnnouncements((prev) => [...prev, { type: 'COUNT', key, count }]);
        return;
      }
      waitingIds = otherIds;
      // State changes and the text of the user's own whispers come right after the message.
      const message = store.get(chatAtom).channels[channelId]?.messages.get(key);
      if (message && isWorthReading(message)) {
        setAnnouncements((prev) => [...prev, { type: 'MESSAGE', key, message }]);
      }
      if (waitingIds.length > 0) timer = window.setTimeout(announce, ANNOUNCE_INTERVAL_MS);
    };
    let checkedMessages: List<MessageItem> | null = null;
    const check = () => {
      const { context, channels } = store.get(chatAtom);
      if (context.initializedAt === null) return;
      const messages = channels[channelId]?.messages.ordered ?? NO_MESSAGES;
      if (messages === checkedMessages) return;
      checkedMessages = messages;
      const { latestCreatedAt, arrived } = findArrivals(
        messages,
        latestCreatedAtRef.current ?? context.initializedAt,
      );
      const isFirstCheck = latestCreatedAtRef.current === null;
      latestCreatedAtRef.current = latestCreatedAt;
      if (isFirstCheck) return;
      const filterType = store.get(filterAtom);
      for (const message of arrived) {
        if (message.folded || !matchesFilter(filterType, message)) continue;
        if (!isWorthReading(message) && message.whisperToUsers == null) continue;
        waitingIds.push(message.id);
      }
      if (waitingIds.length > 0) timer ??= window.setTimeout(announce, COLLECT_MS);
    };
    check();
    const unsubscribe = store.sub(chatAtom, check);
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
    };
  }, [channelId, filterAtom, myId, store]);
  const remove = useCallback(
    (key: string) => setAnnouncements((prev) => prev.filter((item) => item.key !== key)),
    [],
  );
  return { announcements, remove };
};

const speech = (
  intl: IntlShape,
  { name, isAction }: MessageItem,
  text: string,
  isMine: boolean,
): string => {
  if (isMine) return text;
  if (isAction) return `${name} ${text}`;
  return intl.formatMessage(
    { defaultMessage: '{name}: {text}', description: 'Read out when a message arrives' },
    { name, text },
  );
};

/** Screen readers would read out every change of the text. */
const Announced: FC<{ text: string; onExpire: () => void }> = ({ text, onExpire }) => {
  const [firstText] = useState(text);
  useEffect(() => {
    const timer = window.setTimeout(onExpire, REMOVE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [onExpire]);
  return <p>{firstText}</p>;
};

const AnnouncedMessage: FC<{
  message: MessageItem;
  spaceId: string;
  isMine: boolean;
  prefix: string;
  onExpire: () => void;
}> = ({ message, spaceId, isMine, prefix, onExpire }) => {
  const intl = useIntl();
  const { entities } = useMemo(
    () => messageToParsed(message.text, message.entities),
    [message.text, message.entities],
  );
  const scripts = useMemo(() => rolledScripts(entities, message.seed), [entities, message.seed]);
  const { read } = useScriptStates(spaceId, scripts);
  const changeEntity = entities.find(
    (entity) => entity.type === 'ComponentReport' && entity.report.type === 'Change',
  );
  const { changes, loadState } = useMessageComponentChanges(spaceId, message.id, {
    messageRevision: message.rev,
    entity: changeEntity?.type === 'ComponentReport' ? changeEntity : undefined,
    hasEntryEffects: Boolean(message.hasEntryEffects),
    historyConfig: SENT_CHANGE_QUERY_CONFIG,
  });
  if (loadState === 'loading' || scripts.some((node) => read(node).type === 'Pending')) return null;

  const changesText = counterChangesText(intl, changes);
  const shown = shownText(intl, message, { readScript: read, changes: changesText });
  const text = [
    shown,
    changeEntity === undefined ? changesText : null,
    message.mediaId != null ? intl.formatMessage({ defaultMessage: 'Attachment' }) : null,
  ]
    .filter(Boolean)
    .join(' ');
  return <Announced text={prefix + speech(intl, message, text, isMine)} onExpire={onExpire} />;
};

const AnnouncementItem: FC<{
  announcement: Announcement;
  spaceId: string;
  myId: string | undefined;
  prefix: string;
  remove: (key: string) => void;
}> = ({ announcement, spaceId, myId, prefix, remove }) => {
  const intl = useIntl();
  const { key } = announcement;
  const handleExpire = useCallback(() => remove(key), [key, remove]);
  if (announcement.type === 'COUNT') {
    const text = intl.formatMessage(
      { defaultMessage: '{count, plural, one {# new message} other {# new messages}}' },
      { count: announcement.count },
    );
    return <Announced text={prefix + text} onExpire={handleExpire} />;
  }
  const { message } = announcement;
  const isMine = message.senderId === myId;
  const isCoveredInChat = message.whisperToUsers != null && !isMine;
  if (isCoveredInChat) {
    const text = intl.formatMessage(
      { defaultMessage: '{name} sent a whisper' },
      { name: message.name },
    );
    return <Announced text={prefix + text} onExpire={handleExpire} />;
  }
  return (
    <AnnouncedMessage
      message={message}
      spaceId={spaceId}
      isMine={isMine}
      prefix={prefix}
      onExpire={handleExpire}
    />
  );
};

export const MessageAnnouncer: FC<{ channel: Channel }> = ({ channel }) => {
  const myId = useMember()?.user.id;
  const { announcements, remove } = useAnnouncements(channel.id, myId);
  const isMobile = useIsMobileViewport();
  const visibleChannelIds = useAtomValue(
    isMobile ? mobileVisibleChannelIdsAtom : desktopVisibleChannelIdsAtom,
  );
  const prefix = visibleChannelIds.length > 1 ? `${channel.name}, ` : '';
  return (
    <div role="log" className="sr-only">
      {announcements.map((announcement) => (
        <AnnouncementItem
          key={announcement.key}
          announcement={announcement}
          spaceId={channel.spaceId}
          myId={myId}
          prefix={prefix}
          remove={remove}
        />
      ))}
    </div>
  );
};
