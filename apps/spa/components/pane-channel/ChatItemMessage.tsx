import {
  type FC,
  memo,
  type PointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type ParseResult, messageToParsed } from '@boluo/interpreter';
import { type MessageItem } from '../../state/channel.types';
import { MessageBox } from '@boluo/ui/chat/MessageBox';
import { MessagePingOverlay } from '@boluo/ui/chat/MessagePingOverlay';
import { InGameIndicator } from '@boluo/ui/chat/InGameIndicator';
import { MessageContentBox } from '@boluo/ui/chat/MessageContentBox';
import { MessageNamePlate } from '@boluo/ui/chat/MessageNamePlate';
import { SystemStateChangeRow } from '@boluo/ui/chat/SystemStateChangeRow';
import { ChatItemMessageWhisperIndicator } from './ChatItemMessageWhisperIndicator';
import { SystemChangeMessageBody } from './ChatItemSystemChangeRow';
import { stateChangeOfRow } from './pureComponentChange';
import { Name } from './Name';
import { LONG_PRESS_DURATION_MS } from '../../hooks/useLongPressProgress';
import { useReadObserve } from '../../hooks/useReadObserve';
import { useLocalizedSortable } from '../../hooks/useLocalizedDnd';
import { CSS } from '@dnd-kit/utilities';
import { MessageReorderHandle } from './MessageReorderHandle';
import { MessageTime } from './MessageTime';
import { UnsentMessageActions } from './UnsentMessageActions';
import { ChatItemMessageContent } from './ChatItemMessageContent';
import { Delay } from '@boluo/ui/Delay';
import {
  DisplayContext as ToolbarDisplayContext,
  MessageToolbar,
  makeMessageToolbarDisplayAtom,
} from './MessageToolbar';
import { useAtomValue, useStore } from 'jotai';
import { MESSAGE_CONTROLS_SELECTOR } from '@boluo/ui/chat/message-control';
import { PortraitPreviewRowContext } from '@boluo/ui/hooks/usePortraitPreviewTrigger';
import { useMember } from '../../hooks/useMember';
import { useIsInGameChannel } from '../../hooks/useIsInGameChannel';
import { useIsDragging } from '../../hooks/useIsDragging';
import { useChannel } from '../../hooks/useChannel';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { CHANNEL_PING_TOTAL_MS } from '../../channel-ping/constants';
import {
  useMessagePing,
  usePingsMastersFirst,
  useResolvePingNickname,
  useResolvePingSenderColor,
} from '../../channel-ping/hooks';
import type { MessagePing } from '../../channel-ping/store';
import { selectAtom } from 'jotai/utils';
import { clampMessageIndent } from './messageIndent';
import clsx from 'clsx';

const useMessageLongPress = (
  toolbarDisplayAtom: ReturnType<typeof makeMessageToolbarDisplayAtom>,
  store: ReturnType<typeof useStore>,
) => {
  const [longPressStart, setLongPressStart] = useState<number | null>(null);
  const longPressTimeoutRef = useRef<number | null>(null);
  const longPressActivatedToolbarRef = useRef(false);

  const clearLongPressTimeout = useCallback(() => {
    if (longPressTimeoutRef.current != null) {
      clearTimeout(longPressTimeoutRef.current);
      longPressTimeoutRef.current = null;
    }
  }, []);

  const resetLongPressState = useCallback(
    (hideToolbar = true) => {
      clearLongPressTimeout();
      if (hideToolbar && longPressActivatedToolbarRef.current) {
        store.set(toolbarDisplayAtom, { type: 'HIDDEN' });
      }
      longPressActivatedToolbarRef.current = false;
      setLongPressStart(null);
    },
    [clearLongPressTimeout, store, toolbarDisplayAtom],
  );

  const handlePointerDown = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (document.getSelection()?.toString()) return;
      // React events also come from popups, which are not inside the message on the screen.
      if (!(e.target instanceof Element) || !e.currentTarget.contains(e.target)) return;
      if (e.target.closest(MESSAGE_CONTROLS_SELECTOR)) return;
      const currentDisplay = store.get(toolbarDisplayAtom);
      if (currentDisplay.type === 'HIDDEN') {
        store.set(toolbarDisplayAtom, { type: 'SHOW' });
        longPressActivatedToolbarRef.current = true;
      } else {
        longPressActivatedToolbarRef.current = false;
      }
      const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
      setLongPressStart(start);
      clearLongPressTimeout();
      longPressTimeoutRef.current = window.setTimeout(() => {
        longPressTimeoutRef.current = null;
        longPressActivatedToolbarRef.current = false;
        setLongPressStart(null);
        store.set(toolbarDisplayAtom, { type: 'MORE' });
      }, LONG_PRESS_DURATION_MS);
    },
    [clearLongPressTimeout, store, toolbarDisplayAtom],
  );

  const handlePointerUp = useCallback(() => {
    resetLongPressState();
  }, [resetLongPressState]);
  const handlePointerLeave = useCallback(() => {
    resetLongPressState();
  }, [resetLongPressState]);
  const handlePointerCancel = useCallback(() => {
    resetLongPressState();
  }, [resetLongPressState]);

  useEffect(() => {
    return () => {
      clearLongPressTimeout();
    };
  }, [clearLongPressTimeout]);

  useEffect(() => {
    if (longPressStart == null) return;
    if (typeof document === 'undefined') return;
    const handleSelectionChange = () => {
      const selection = document.getSelection();
      if (selection != null && selection.toString() !== '') {
        resetLongPressState();
      }
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
    };
  }, [longPressStart, resetLongPressState]);

  return {
    longPressStart,
    handlePointerDown,
    handlePointerUp,
    handlePointerLeave,
    handlePointerCancel,
  };
};

interface Props {
  message: MessageItem;
  className?: string;
  isLast: boolean;
  continuous?: boolean;
  overlay?: boolean;
  indentOverride?: number;
  prevIndent?: number | null;
  nextIndent?: number | null;
}

const ChatItemMessageComponent: FC<Props> = ({
  message,
  className,
  continuous = false,
  overlay = false,
  isLast,
  indentOverride,
  prevIndent = null,
  nextIndent = null,
}) => {
  const { highlightMessageAtom } = useChannelAtoms();
  const isHighlightedAtom = useMemo(
    () => selectAtom(highlightMessageAtom, (id) => id === message.id),
    [highlightMessageAtom, message.id],
  );
  const isHighlighted = useAtomValue(isHighlightedAtom);
  const member = useMember();
  const { displayed: displayedPing, exiting: isPingExiting } = useExitingPing(
    useMessagePing(message.channelId, message.id, member?.user.id ?? null, overlay),
  );

  // The badge of a ping sticks out by this much, and nothing below the last row makes room for it.
  const hasBadgeAtEdge = isLast && displayedPing != null;
  const rowClassName = clsx(className, hasBadgeAtEdge && 'border-b-10 border-b-transparent');

  const sendBySelf = member?.user.id === message.senderId;
  const iAmMaster = member?.channel.isMaster || false;
  const { isMaster, isAction, failTo } = message;
  const indent = clampMessageIndent(indentOverride ?? message.indent);
  const inGame = message.inGame ?? false;
  const readObserve = useReadObserve();
  const contentRef = useRef<HTMLDivElement>(null);
  const isInGameChannel = useIsInGameChannel();
  const isAnyMessageDragging = useIsDragging();
  const toolbarDisplayAtom = useMemo(() => makeMessageToolbarDisplayAtom(), []);
  const store = useStore();
  const messageBoxRef = useRef<HTMLDivElement | null>(null);
  const {
    longPressStart,
    handlePointerDown,
    handlePointerUp,
    handlePointerLeave,
    handlePointerCancel,
  } = useMessageLongPress(toolbarDisplayAtom, store);

  const parsed: ParseResult = useMemo(
    (): ParseResult => messageToParsed(message.text, message.entities),
    [message.entities, message.text],
  );
  const unsent = failTo?.type === 'SEND' ? failTo : null;
  const pureChange = useMemo(() => stateChangeOfRow(message, parsed), [message, parsed]);
  const isPureChange = pureChange != null;

  const nameNode = useMemo(
    () => (
      <Name
        inGame={inGame}
        name={message.name}
        isMaster={isMaster ?? false}
        self={sendBySelf}
        userId={message.senderId}
        messageColor={message.color}
        colorSeed={message.characterId}
        characterId={message.characterId}
        portraitId={message.portraitId}
        layout={isPureChange ? 'inline' : 'plate'}
        disablePortraitPreview={overlay || isAnyMessageDragging}
      />
    ),
    [
      isAnyMessageDragging,
      isPureChange,
      message.characterId,
      message.portraitId,
      message.color,
      inGame,
      message.name,
      isMaster,
      sendBySelf,
      message.senderId,
      overlay,
    ],
  );

  useEffect(() => {
    if (overlay) return;
    if (contentRef.current == null) return;
    return readObserve(contentRef.current);
  }, [isPureChange, overlay, readObserve]);
  const shouldConcealNameOnLeft = continuous || isAction;

  const timestamp = useMemo(
    () => <MessageTime message={message} failTo={failTo} />,
    [failTo, message],
  );

  const inGameIndicator = useMemo(
    () => (inGame !== isInGameChannel ? <InGameIndicator inGame={inGame} /> : null),
    [inGame, isInGameChannel],
  );

  const namePlate = useMemo(() => {
    return (
      <MessageNamePlate
        shouldConcealNameOnLeft={shouldConcealNameOnLeft}
        inGameIndicator={inGameIndicator}
        timestamp={timestamp}
      >
        {nameNode}
      </MessageNamePlate>
    );
  }, [shouldConcealNameOnLeft, inGameIndicator, nameNode, timestamp]);
  const draggable = sendBySelf || iAmMaster;
  const content = useMemo(() => {
    return (
      <ChatItemMessageContent
        message={message}
        parsed={parsed}
        nameNode={nameNode}
        inGameIndicator={inGameIndicator}
      />
    );
  }, [message, inGameIndicator, nameNode, parsed]);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
    setActivatorNodeRef,
  } = useLocalizedSortable({
    id: message.id,
    data: { message },
    disabled: !draggable || failTo != null,
  });

  const setRef = useCallback(
    (node: HTMLDivElement | null) => {
      messageBoxRef.current = node;
      setNodeRef(node);
    },
    [setNodeRef],
  );
  const setSystemRowRef = useCallback(
    (node: HTMLDivElement | null) => {
      contentRef.current = node;
      setRef(node);
    },
    [setRef],
  );

  const style = useMemo(
    () => ({
      transform: transform ? CSS.Transform.toString(transform) : undefined,
      transition,
    }),
    [transform, transition],
  );
  const handle = useMemo(
    () => (
      <MessageReorderHandle
        draggable={draggable}
        lifting={overlay}
        ref={setActivatorNodeRef}
        attributes={attributes}
        listeners={listeners}
        failTo={failTo}
      />
    ),
    [attributes, draggable, failTo, listeners, overlay, setActivatorNodeRef],
  );
  const toolbar = useMemo(() => {
    if (isDragging || overlay) return null;
    return (
      <Delay fallback={null}>
        <MessageToolbar
          message={message}
          messageBoxRef={messageBoxRef}
          sendBySelf={sendBySelf}
          timestamp={timestamp}
          longPressStart={longPressStart}
          longPressDuration={LONG_PRESS_DURATION_MS}
        />
      </Delay>
    );
  }, [isDragging, longPressStart, message, overlay, sendBySelf, timestamp]);
  if (pureChange != null) {
    return (
      <ToolbarDisplayContext value={toolbarDisplayAtom}>
        <PortraitPreviewRowContext value={messageBoxRef}>
          <SystemStateChangeRow
            messageId={overlay ? undefined : message.id}
            pos={message.pos}
            indent={indent}
            prevIndent={prevIndent}
            nextIndent={nextIndent}
            isLast={isLast}
            archived={message.folded ?? false}
            highlighted={isHighlighted}
            lifting={overlay}
            isDragging={isDragging}
            disableHoverEffect={isAnyMessageDragging}
            style={style}
            setRef={setSystemRowRef}
            handlePointerDown={handlePointerDown}
            handlePointerUp={handlePointerUp}
            handlePointerLeave={handlePointerLeave}
            handlePointerCancel={handlePointerCancel}
            className={rowClassName}
            handle={handle}
            characterNode={nameNode}
            timestamp={timestamp}
            toolbar={toolbar}
            overlay={
              displayedPing != null && (
                <ChatItemMessagePing messagePing={displayedPing} exiting={isPingExiting} />
              )
            }
          >
            <SystemChangeMessageBody
              messageId={message.id}
              messageRevision={message.rev}
              hasEntryEffects={Boolean(message.hasEntryEffects)}
              entity={pureChange}
              source={parsed.text}
            />
          </SystemStateChangeRow>
        </PortraitPreviewRowContext>
      </ToolbarDisplayContext>
    );
  }

  return (
    <ToolbarDisplayContext value={toolbarDisplayAtom}>
      <PortraitPreviewRowContext value={messageBoxRef}>
        <MessageBox
          messageId={overlay ? undefined : message.id}
          inGame={inGame}
          pos={message.pos}
          indent={indent}
          prevIndent={prevIndent}
          nextIndent={nextIndent}
          continued={shouldConcealNameOnLeft}
          highlighted={isHighlighted}
          lifting={overlay}
          isInGameChannel={isInGameChannel}
          isDragging={isDragging}
          disableHoverEffect={isAnyMessageDragging}
          style={style}
          setRef={setRef}
          handlePointerDown={handlePointerDown}
          handlePointerUp={handlePointerUp}
          handlePointerLeave={handlePointerLeave}
          handlePointerCancel={handlePointerCancel}
          className={rowClassName}
          timestamp={timestamp}
          toolbar={toolbar}
        >
          {displayedPing != null && (
            <ChatItemMessagePing messagePing={displayedPing} exiting={isPingExiting} />
          )}
          {handle}
          {namePlate}
          <MessageContentBox ref={contentRef} pos={message.pos} isLast={isLast}>
            <ChatItemMessageWhisperIndicator message={message} parsed={parsed} />
            {content}
            {unsent != null && <UnsentMessageActions messageId={message.id} failTo={unsent} />}
          </MessageContentBox>
        </MessageBox>
      </PortraitPreviewRowContext>
    </ToolbarDisplayContext>
  );
};

const PING_EXIT_MS = 300;

const useExitingPing = (
  ping: MessagePing | undefined,
): { displayed: MessagePing | null; exiting: boolean } => {
  const [prevPing, setPrevPing] = useState(ping);
  const [exitingPing, setExitingPing] = useState<MessagePing | null>(null);

  if (prevPing !== ping) {
    setPrevPing(ping);
    if (ping != null) {
      setExitingPing(null);
    } else if (prevPing != null) {
      setExitingPing(prevPing);
    }
  }

  useEffect(() => {
    if (exitingPing == null) return;
    const timer = window.setTimeout(() => {
      setExitingPing(null);
    }, PING_EXIT_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [exitingPing]);

  return {
    displayed: ping ?? exitingPing,
    exiting: ping == null && exitingPing != null,
  };
};

const ChatItemMessagePing: FC<{ messagePing: MessagePing; exiting: boolean }> = ({
  messagePing,
  exiting,
}) => {
  const channel = useChannel();
  if (channel == null) return null;
  return (
    <ChatItemMessagePingResolved
      channelId={channel.id}
      spaceId={channel.spaceId}
      messagePing={messagePing}
      exiting={exiting}
    />
  );
};

const ChatItemMessagePingResolved: FC<{
  channelId: string;
  spaceId: string;
  messagePing: MessagePing;
  exiting: boolean;
}> = ({ channelId, spaceId, messagePing, exiting }) => {
  const resolveNickname = useResolvePingNickname(spaceId);
  const resolveSenderColor = useResolvePingSenderColor(spaceId);
  const pingSenders = usePingsMastersFirst(channelId, spaceId, messagePing.senders);
  const senders = useMemo(
    () =>
      pingSenders.map((sender) => ({
        id: sender.senderId,
        name: sender.senderName ?? resolveNickname(sender.senderId, sender.isSelf),
        emoji: sender.emoji,
        isMaster: sender.isMaster,
      })),
    [pingSenders, resolveNickname],
  );
  const primarySender = pingSenders[0];
  const accentColor = primarySender != null ? resolveSenderColor(primarySender) : undefined;

  return (
    <MessagePingOverlay
      phase={messagePing.phase}
      senders={senders}
      accentColor={accentColor}
      expiresAt={messagePing.expiresAt}
      durationMs={CHANNEL_PING_TOTAL_MS}
      exiting={exiting}
    />
  );
};

export const ChatItemMessage = memo(ChatItemMessageComponent);
ChatItemMessage.displayName = 'ChatItemMessage';
