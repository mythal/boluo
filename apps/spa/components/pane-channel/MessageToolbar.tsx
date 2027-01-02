import clsx from 'clsx';
import React, {
  Activity,
  type FC,
  type RefObject,
  use,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useTransition,
} from 'react';
import { type Message } from '@boluo/api';
import { type ReactNode } from 'react';
import Archive from '@boluo/icons/Archive';
import Check from '@boluo/icons/Check';
import ClipboardCopy from '@boluo/icons/ClipboardCopy';
import Edit from '@boluo/icons/Edit';
import EllipsisVertical from '@boluo/icons/EllipsisVertical';
import IndentDecrease from '@boluo/icons/IndentDecrease';
import IndentIncrease from '@boluo/icons/IndentIncrease';
import Pointer from '@boluo/icons/Pointer';
import Trash from '@boluo/icons/Trash';
import TriangleAlert from '@boluo/icons/TriangleAlert';
import X from '@boluo/icons/X';
import { SomethingWentWrong } from '@boluo/ui/SomethingWentWrong';
import { useCanCompose } from '../../hooks/useCanCompose';
import { useMember } from '../../hooks/useMember';
import { Delay } from '@boluo/ui/Delay';
import { useMutateMessageArchive } from '@boluo/hooks/useMutateMessageArchive';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { useComposeAtom } from '../../hooks/useComposeAtom';
import { atom, useAtom, useAtomValue, useSetAtom, useStore } from 'jotai';
import { generateDetailDate } from '../../date';
import { FormattedMessage, useIntl } from 'react-intl';
import {
  flip,
  offset,
  safePolygon,
  shift,
  useDismiss,
  useFloating,
  useHover,
  useInteractions,
} from '@floating-ui/react';
import Icon from '@boluo/ui/Icon';
import { PingIcon } from '@boluo/ui/chat/PingIcon';
import { MessageToolbarBox } from '@boluo/ui/chat/MessageToolbarBox';
import { MessageToolbarButton } from '@boluo/ui/chat/MessageToolbarButton';
import { CircleIndicator } from '@boluo/ui/CircleIndicator';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { useCopyText } from '@boluo/ui/hooks/useCopyText';
import { useIsTouch } from '@boluo/ui/hooks/useIsTouch';
import { messageToParsed, parseModifiers, toSimpleText } from '@boluo/interpreter';
import { useMutateMessageDelete } from '@boluo/hooks/useMutateMessageDelete';
import { empty, identity, neverMind } from '@boluo/utils/function';
import { ErrorBoundary } from '../ErrorBoundary';
import { resolveSpeaker } from '../../characters/resolveSpeaker';
import { useChannelCharacter } from '../../hooks/useChannelCharacter';
import { useDefaultInGame } from '../../hooks/useDefaultInGame';
import { useIsOptimistic } from '../../hooks/useIsOptimistic';
import { useIsDragging } from '../../hooks/useIsDragging';
import { useLongPressProgress } from '../../hooks/useLongPressProgress';
import { usePortrayableCharacters } from '../../hooks/usePortrayableCharacters';
import { useChannel } from '../../hooks/useChannel';
import { DEFAULT_PING_EMOJI, PING_EMOJIS, type PingEmoji } from '../../channel-ping/codec';
import { useSelfPingEmojiForMessage, useToggleChannelPing } from '../../channel-ping/hooks';
import { reportSwrError } from '../../swr-error';
import { useSetBanner } from '../../hooks/useBanner';
import { type MessageItem } from '../../state/channel.types';
import { isUnsentMessage } from '../../state/message';
import { clampMessageIndent, MAX_MESSAGE_INDENT } from './messageIndent';
import { TOOLBAR_INDENT_DEBOUNCE_MS, useSetMessageIndent } from './useSetMessageIndent';

type ToolbarDisplay =
  | { type: 'HIDDEN' }
  | { type: 'SHOW' }
  | { type: 'PING' }
  | { type: 'MORE' }
  | { type: 'CONFIRM_DELETE' }
  | { type: 'ERROR'; message: ReactNode };

const HIDDEN = { type: 'HIDDEN' } as const;
const SHOW = { type: 'SHOW' } as const;
const PING = { type: 'PING' } as const;
const MORE = { type: 'MORE' } as const;
const CONFIRM_DELETE = { type: 'CONFIRM_DELETE' } as const;

export const makeMessageToolbarDisplayAtom = () => atom<ToolbarDisplay>(HIDDEN);
const defaultDisplayAtom = makeMessageToolbarDisplayAtom();
type DisplayAtom = typeof defaultDisplayAtom;
export const DisplayContext = React.createContext<DisplayAtom>(defaultDisplayAtom);

export const MessageToolbar: FC<{
  sendBySelf: boolean;
  message: MessageItem;
  messageBoxRef: RefObject<HTMLDivElement | null>;
  timestamp?: ReactNode;
  longPressStart: number | null;
  longPressDuration: number;
}> = ({ sendBySelf, messageBoxRef, message, timestamp, longPressStart, longPressDuration }) => {
  const optimistic = useIsOptimistic();
  const [, startTransition] = useTransition();
  const canCompose = useCanCompose();
  const member = useMember();
  const isUnsent = isUnsentMessage(message);
  const permsIndent = (sendBySelf || (member?.channel.isMaster ?? false)) && !isUnsent;
  const permsEdit = sendBySelf && canCompose && !isUnsent;
  const permsPing = member != null && message.whisperToUsers == null && !isUnsent;
  const [display, setDisplay] = useAtom(use(DisplayContext));
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const store = useStore();
  const isDragging = useIsDragging();

  useEffect(() => {
    if (!messageBoxRef.current) return;
    const messageBox = messageBoxRef.current;

    const handleMouseEnter = () => {
      if (isDragging) return;
      startTransition(() => {
        setDisplay((prevDisplay) => (prevDisplay.type === 'HIDDEN' ? SHOW : prevDisplay));
      });
    };
    const handleMouseLeave = () => {
      if (isDragging) return;
      if (
        document.activeElement instanceof Element &&
        messageBox.contains(document.activeElement) &&
        document.activeElement.matches(':focus-visible')
      ) {
        return;
      }
      startTransition(() => {
        setDisplay((prevDisplay) => (prevDisplay.type !== 'SHOW' ? prevDisplay : HIDDEN));
      });
    };
    const handleFocusIn = (event: FocusEvent) => {
      if (isDragging) return;
      if (!(event.target instanceof Element) || !event.target.matches(':focus-visible')) return;
      startTransition(() => {
        setDisplay((prevDisplay) => (prevDisplay.type === 'HIDDEN' ? SHOW : prevDisplay));
      });
    };
    const handleFocusOut = (event: FocusEvent) => {
      if (isDragging) return;
      const nextTarget = event.relatedTarget;
      if (nextTarget instanceof Node && messageBox.contains(nextTarget)) return;
      if (messageBox.matches(':hover')) return;
      const isFocusElsewhere = nextTarget instanceof Node;
      startTransition(() => {
        setDisplay((prevDisplay) =>
          prevDisplay.type === 'SHOW' || isFocusElsewhere ? HIDDEN : prevDisplay,
        );
      });
    };
    messageBox.addEventListener('mouseenter', handleMouseEnter);
    messageBox.addEventListener('mouseleave', handleMouseLeave);
    messageBox.addEventListener('focusin', handleFocusIn);
    messageBox.addEventListener('focusout', handleFocusOut);
    return () => {
      messageBox.removeEventListener('mouseenter', handleMouseEnter);
      messageBox.removeEventListener('mouseleave', handleMouseLeave);
      messageBox.removeEventListener('focusin', handleFocusIn);
      messageBox.removeEventListener('focusout', handleFocusOut);
    };
  }, [isDragging, messageBoxRef, setDisplay, store]);
  useEffect(() => {
    if (isDragging) {
      setDisplay(HIDDEN);
    }
  }, [isDragging, setDisplay]);
  useEffect(() => {
    if (!optimistic) return;
    setDisplay((prev) =>
      prev.type === 'PING' ? (messageBoxRef.current?.matches(':hover') ? SHOW : HIDDEN) : prev,
    );
  }, [messageBoxRef, optimistic, setDisplay]);
  const indentButtons = useMemo(() => {
    if (!permsIndent) return null;
    const indentOptimistic = optimistic && message.optimisticKind !== 'INDENT';
    return (
      <Delay
        fallback={
          <>
            <MessageToolbarButton optimistic={indentOptimistic}>
              <IndentDecrease />
            </MessageToolbarButton>
            <MessageToolbarButton optimistic={indentOptimistic}>
              <IndentIncrease />
            </MessageToolbarButton>
          </>
        }
      >
        <MessageIndent message={message} variant="toolbar" />
      </Delay>
    );
  }, [message, optimistic, permsIndent]);
  const pingButton = useMemo(() => {
    if (!permsPing) return null;
    return (
      <Delay
        fallback={
          <MessageToolbarButton optimistic={optimistic}>
            <Pointer />
          </MessageToolbarButton>
        }
      >
        <MessagePing message={message} variant="toolbar" messageBoxRef={messageBoxRef} />
      </Delay>
    );
  }, [message, messageBoxRef, optimistic, permsPing]);
  const editButton = useMemo(() => {
    if (!permsEdit) return null;
    return (
      <Delay
        fallback={
          <MessageToolbarButton optimistic={optimistic}>
            <Edit />
          </MessageToolbarButton>
        }
      >
        <MessageEdit message={message} variant="toolbar" />
      </Delay>
    );
  }, [message, optimistic, permsEdit]);
  const moreButton = useMemo(() => {
    return (
      <Delay
        fallback={
          <MessageToolbarButton>
            <EllipsisVertical />
          </MessageToolbarButton>
        }
      >
        <MessageToolbarMoreButton
          message={message}
          longPressStart={longPressStart}
          longPressDuration={longPressDuration}
        />
      </Delay>
    );
  }, [longPressDuration, longPressStart, message]);
  if (display.type === 'HIDDEN') return null;
  return (
    <MessageToolbarBox ref={toolbarRef} timestamp={timestamp}>
      {indentButtons}
      {editButton}
      {pingButton}
      {moreButton}
    </MessageToolbarBox>
  );
};

const MessageIndent: FC<{ message: MessageItem; variant: 'toolbar' | 'more' }> = ({
  message,
  variant,
}) => {
  const optimistic = useIsOptimistic();
  const member = useMember();
  const intl = useIntl();
  const displayAtom = use(DisplayContext);
  const store = useStore();
  const setDisplay = useSetAtom(displayAtom);
  const setBanner = useSetBanner();
  const setMessageIndent = useSetMessageIndent();

  const isUnsent = isUnsentMessage(message);
  const canIndent =
    (member?.user.id === message.senderId || (member?.channel.isMaster ?? false)) && !isUnsent;
  if (!canIndent) return null;

  const indent = clampMessageIndent(message.indent);
  const indentOptimistic = optimistic && message.optimisticKind !== 'INDENT';
  const decreaseDisabled = indent <= 0;
  const increaseDisabled = indent >= MAX_MESSAGE_INDENT;
  const decreaseLabel = intl.formatMessage({ defaultMessage: 'Decrease indent' });
  const increaseLabel = intl.formatMessage({ defaultMessage: 'Increase indent' });

  const applyIndent = (nextIndent: number) => {
    void setMessageIndent(message, nextIndent, {
      debounceMs: TOOLBAR_INDENT_DEBOUNCE_MS,
      onError: () => {
        if (store.get(displayAtom).type === 'HIDDEN') {
          setBanner({
            level: 'WARNING',
            content: <FormattedMessage defaultMessage="Failed to change message indent" />,
          });
        } else {
          setDisplay({
            type: 'ERROR',
            message: intl.formatMessage({ defaultMessage: 'Failed to change message indent' }),
          });
        }
      },
    });
  };

  if (variant === 'toolbar') {
    return (
      <>
        <MessageToolbarButton
          optimistic={indentOptimistic}
          disabled={decreaseDisabled}
          onClick={() => applyIndent(indent - 1)}
          aria-label={decreaseLabel}
          title={decreaseLabel}
        >
          <IndentDecrease />
        </MessageToolbarButton>
        <MessageToolbarButton
          optimistic={indentOptimistic}
          disabled={increaseDisabled}
          onClick={() => applyIndent(indent + 1)}
          aria-label={increaseLabel}
          title={increaseLabel}
        >
          <IndentIncrease />
        </MessageToolbarButton>
      </>
    );
  }

  return (
    <div className="MessageIndentMore flex gap-1">
      <MoreMenuItem
        icon={IndentDecrease}
        label={decreaseLabel}
        optimistic={indentOptimistic}
        disabled={decreaseDisabled}
        onClick={() => applyIndent(indent - 1)}
        className="flex-1"
      />
      <MoreMenuItem
        icon={IndentIncrease}
        label={increaseLabel}
        optimistic={indentOptimistic}
        disabled={increaseDisabled}
        onClick={() => applyIndent(indent + 1)}
        className="flex-1"
      />
    </div>
  );
};

const MessageArchive: FC<{ messageId: string; archived: boolean; variant: 'toolbar' | 'more' }> = ({
  messageId,
  archived,
  variant,
}) => {
  const setDisplay = useSetAtom(use(DisplayContext));
  const optimistic = useIsOptimistic();
  const intl = useIntl();
  const spaceId = useChannel()?.spaceId;
  const setUndoableArchive = useSetAtom(useChannelAtoms().undoableArchiveMessageIdAtom);
  const { trigger: toggle, isMutating: isToggling } = useMutateMessageArchive(messageId, spaceId, {
    revalidate: false,
    populateCache: identity,
    onSuccess: (message) => {
      if (message?.folded) setUndoableArchive(message.id);
    },
    onError: (error, key) => {
      reportSwrError(error, key);
      setDisplay({
        type: 'ERROR',
        message: intl.formatMessage({ defaultMessage: 'Failed to archive the message' }),
      });
    },
  });
  const handleToggle = () => void toggle().catch(neverMind);
  if (variant === 'toolbar') {
    return (
      <>
        <MessageToolbarButton
          optimistic={optimistic}
          loading={isToggling}
          onClick={isToggling ? empty : handleToggle}
          pressed={archived}
        >
          <Archive />
        </MessageToolbarButton>
      </>
    );
  } else {
    return (
      <MoreMenuItem
        icon={Archive}
        pressed={archived}
        optimistic={optimistic}
        onClick={isToggling ? empty : handleToggle}
        label={intl.formatMessage({ defaultMessage: 'Archive' })}
        className={clsx('flex-1', isToggling ? 'text-text-muted cursor-progress' : '')}
      />
    );
  }
};

const TOOLBAR_PICKER_EMOJIS = PING_EMOJIS.filter((emoji) => emoji !== DEFAULT_PING_EMOJI);

const getPingEmojiLabel = (intl: ReturnType<typeof useIntl>, emoji: PingEmoji): string => {
  switch (emoji) {
    case '👆':
      return intl.formatMessage({ defaultMessage: 'Point here' });
    case '👀':
      return intl.formatMessage({ defaultMessage: 'Looking' });
    case '👍':
      return intl.formatMessage({ defaultMessage: 'OK' });
    case '✋':
      return intl.formatMessage({ defaultMessage: 'Wait' });
    case '⏳':
      return intl.formatMessage({ defaultMessage: 'One moment' });
    case '🎲':
      return intl.formatMessage({ defaultMessage: 'Roll dice' });
    case '✨':
      return intl.formatMessage({ defaultMessage: 'Nice' });
  }
};

const MessagePing: FC<{
  message: MessageItem;
  variant: 'toolbar' | 'more';
  messageBoxRef?: RefObject<HTMLDivElement | null>;
}> = ({ message, variant, messageBoxRef }) => {
  const optimistic = useIsOptimistic();
  const member = useMember();
  if (!member || message.whisperToUsers != null || isUnsentMessage(message)) {
    return null;
  }
  if (variant === 'toolbar') {
    return <MessagePingToolbar message={message} messageBoxRef={messageBoxRef} />;
  }
  if (optimistic) return null;
  return <MessagePingMoreRow message={message} />;
};

const useResolveComposePingIdentity = (): (() => {
  senderName?: string;
  senderColor?: string;
  senderColorSeed?: string;
}) => {
  const store = useStore();
  const composeAtom = useComposeAtom();
  const defaultInGame = useDefaultInGame();
  const member = useMember();
  const channelCharacter = useChannelCharacter(member);
  const { resolve: resolveCharacter } = usePortrayableCharacters(member?.space.spaceId);

  return () => {
    if (member == null) return {};
    const compose = store.get(composeAtom);
    let parsedInGame: boolean | null = null;
    let asTarget = null;
    try {
      const modifiers = parseModifiers(compose.source);
      parsedInGame = modifiers.inGame ? modifiers.inGame.inGame : null;
      asTarget = modifiers.asTarget;
    } catch {
      // Fall back to default channel mode if modifier parsing fails.
    }
    const { speaker } = resolveSpeaker({
      nickname: member.user.nickname,
      defaultInGame,
      parsedInGame,
      asTarget,
      originalMessageAttribution: compose.originalMessageAttribution,
      channelCharacterId: member.channel.characterId ?? null,
      channelCharacterName: channelCharacter.name,
      channelCharacter:
        channelCharacter.type === 'Character' ? channelCharacter.character : undefined,
      resolveCharacter,
    });
    const senderName = speaker.name.trim() || member.user.nickname.trim() || undefined;
    const senderColor = speaker.inGame && speaker.color ? speaker.color : undefined;
    const senderColorSeed = senderColor != null ? (speaker.characterId ?? undefined) : undefined;
    return { senderName, senderColor, senderColorSeed };
  };
};

/** Toggles a ping on `message`, tagged with the speaker the compose box would currently send as. */
const usePingMessage = (message: Message): ((emoji?: PingEmoji) => void) => {
  const togglePing = useToggleChannelPing(message.channelId);
  const resolveComposePingIdentity = useResolveComposePingIdentity();
  return (emoji) => {
    togglePing({
      messageId: message.id,
      pos: message.pos,
      inGame: message.inGame ?? false,
      archived: message.folded ?? false,
      ...(emoji != null ? { emoji } : {}),
      ...resolveComposePingIdentity(),
    });
  };
};

const PingEmojiButton: FC<{ emoji: PingEmoji; active: boolean; onPick: () => void }> = ({
  emoji,
  active,
  onPick,
}) => {
  const intl = useIntl();
  const label = getPingEmojiLabel(intl, emoji);
  return (
    <button
      type="button"
      onClick={onPick}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={clsx(
        'group/ping flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm transition-colors',
        active
          ? 'bg-surface-selectable-selected ring-brand-strong/60 ring-1'
          : 'hover:bg-surface-interactive-hover active:bg-surface-interactive-active',
      )}
    >
      <PingIcon emoji={emoji} animate="hover" className="h-[18px] w-[18px]" />
    </button>
  );
};

const MessagePingToolbar: FC<{
  message: Message;
  messageBoxRef?: RefObject<HTMLDivElement | null>;
}> = ({ message, messageBoxRef }) => {
  const optimistic = useIsOptimistic();
  const intl = useIntl();
  const [display, setDisplay] = useAtom(use(DisplayContext));
  const pingMessage = usePingMessage(message);
  const selfPingEmoji = useSelfPingEmojiForMessage(message.channelId, message.id);
  const isSelfPinging = selfPingEmoji != null;
  const open = !optimistic && display.type === 'PING';

  const { refs, floatingStyles, context, update } = useFloating<HTMLButtonElement>({
    open,
    onOpenChange: (isOpen, _event, reason) => {
      switch (reason) {
        case 'outside-press':
        case 'escape-key':
        case 'ancestor-scroll':
          setDisplay(HIDDEN);
          break;
        default:
          setDisplay((prev) => {
            if (isOpen) return PING;
            if (prev.type !== 'PING') return prev;
            return messageBoxRef?.current?.matches(':hover') ? SHOW : HIDDEN;
          });
      }
    },
    placement: 'top-end',
    middleware: [offset(4), flip(), shift({ padding: 8 })],
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  useEffect(() => {
    if (open) {
      update();
    }
  }, [open, update, message]);

  const hover = useHover(context, {
    enabled: !optimistic,
    delay: { open: 180, close: 100 },
    handleClose: safePolygon({ buffer: 6, blockPointerEvents: true }),
  });
  const dismiss = useDismiss(context);
  const { getFloatingProps, getReferenceProps } = useInteractions([hover, dismiss]);

  const label = isSelfPinging
    ? intl.formatMessage({ defaultMessage: 'Cancel ping' })
    : intl.formatMessage({ defaultMessage: 'Ping message' });

  const closePicker = () => {
    setDisplay(messageBoxRef?.current?.matches(':hover') ? SHOW : HIDDEN);
  };

  const handlePing = (emoji?: PingEmoji) => {
    pingMessage(emoji);
    closePicker();
  };

  return (
    <>
      <MessageToolbarButton
        ref={setReference}
        {...getReferenceProps()}
        onClick={() => handlePing()}
        pressed={isSelfPinging}
        optimistic={optimistic}
        aria-label={label}
        title={label}
      >
        {selfPingEmoji != null ? (
          <PingIcon emoji={selfPingEmoji} className="h-[18px] w-[18px]" />
        ) : (
          <Pointer />
        )}
      </MessageToolbarButton>
      <Activity mode={open ? 'visible' : 'hidden'}>
        <div
          style={floatingStyles}
          ref={setFloating}
          {...getFloatingProps()}
          role="group"
          aria-label={intl.formatMessage({ defaultMessage: 'Ping message' })}
          className="bg-surface-raised border-border-default z-20 flex items-center gap-0.5 rounded border p-1 shadow-md"
        >
          {TOOLBAR_PICKER_EMOJIS.map((emoji) => (
            <PingEmojiButton
              key={emoji}
              emoji={emoji}
              active={selfPingEmoji === emoji}
              onPick={() => handlePing(emoji)}
            />
          ))}
        </div>
      </Activity>
    </>
  );
};

const MessagePingMoreRow: FC<{ message: Message }> = ({ message }) => {
  const intl = useIntl();
  const setDisplay = useSetAtom(use(DisplayContext));
  const pingMessage = usePingMessage(message);
  const selfPingEmoji = useSelfPingEmojiForMessage(message.channelId, message.id);

  return (
    <div
      role="group"
      aria-label={intl.formatMessage({ defaultMessage: 'Ping message' })}
      className="flex items-center justify-between gap-0.5 px-0.5 py-0.5"
    >
      {PING_EMOJIS.map((emoji) => (
        <PingEmojiButton
          key={emoji}
          emoji={emoji}
          active={selfPingEmoji === emoji}
          onPick={() => {
            pingMessage(emoji);
            setDisplay(HIDDEN);
          }}
        />
      ))}
    </div>
  );
};

const MessageEdit: FC<{ message: MessageItem; variant: 'toolbar' | 'more' }> = ({
  message,
  variant,
}) => {
  const optimistic = useIsOptimistic();
  const composeAtom = useComposeAtom();
  const intl = useIntl();
  const label = intl.formatMessage({ defaultMessage: 'Edit' });
  const dispatch = useSetAtom(composeAtom);
  const isTouch = useIsTouch();
  const member = useMember();
  const canCompose = useCanCompose();
  if (member?.user.id !== message.senderId || !canCompose || isUnsentMessage(message)) {
    return null;
  }

  const handleEditMessage = () => {
    dispatch({ type: 'editMessage', payload: { message } });
    // On a touch screen this would bring up the keyboard.
    if (!isTouch) dispatch({ type: 'focus', payload: {} });
  };

  if (variant === 'toolbar') {
    return (
      <MessageToolbarButton
        onClick={handleEditMessage}
        optimistic={optimistic}
        aria-label={label}
        title={label}
      >
        <Edit />
      </MessageToolbarButton>
    );
  } else {
    return (
      <MoreMenuItem icon={Edit} onClick={handleEditMessage} optimistic={optimistic} label={label} />
    );
  }
};

const shoudShowMore = (type: ToolbarDisplay['type']) => {
  switch (type) {
    case 'MORE':
    case 'ERROR':
    case 'CONFIRM_DELETE':
      return true;
    default:
      return false;
  }
};

const isPressedWithoutPointer = (event: React.MouseEvent): boolean => event.detail === 0;

const MessageToolbarMoreButton: FC<{
  message: MessageItem;
  longPressStart: number | null;
  longPressDuration: number;
}> = ({ message, longPressStart, longPressDuration }) => {
  const intl = useIntl();
  const label = intl.formatMessage({ defaultMessage: 'More' });
  const displayAtom = use(DisplayContext);
  const [display, setDisplay] = useAtom(displayAtom);
  const open = shoudShowMore(display.type);
  const { refs, floatingStyles, context, update } = useFloating<HTMLButtonElement>({
    open,
    onOpenChange: (isOpen, _event, reason) => {
      switch (reason) {
        case 'outside-press':
        case 'ancestor-scroll':
          setDisplay(HIDDEN);
          break;
        case 'escape-key':
          setDisplay(
            refs.domReference.current === document.activeElement ||
              refs.floating.current?.contains(document.activeElement)
              ? SHOW
              : HIDDEN,
          );
          break;
        default:
          setDisplay((prev) => (isOpen ? MORE : shoudShowMore(prev.type) ? SHOW : prev));
      }
    },
    placement: 'top-end',
    middleware: [flip()],
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const openMenuRef = useRef<HTMLElement | null>(null);
  // Otherwise the focus is lost with the menu, or with the item that replaced its content.
  useLayoutEffect(() => {
    const previousMenu = openMenuRef.current;
    // React clears the ref of a hidden `Activity`.
    openMenuRef.current = open ? refs.floating.current : null;
    if (previousMenu === null) return;
    if (openMenuRef.current === null) {
      if (previousMenu.contains(document.activeElement)) refs.domReference.current?.focus();
    } else if (document.activeElement === document.body) {
      previousMenu.focus({ preventScroll: true });
    }
  }, [display.type, open, refs]);
  useEffect(() => {
    if (shoudShowMore(display.type)) {
      update();
    }
  }, [
    display.type,
    update,
    // Update when message changes
    message,
  ]);
  const hover = useHover(context, { delay: { open: 200, close: 0 }, handleClose: safePolygon() });
  const dismiss = useDismiss(context);
  const { getFloatingProps, getReferenceProps } = useInteractions([hover, dismiss]);
  const more = useMemo(() => <MessageToolbarMore message={message} />, [message]);
  const showLongPressProgress = longPressStart != null && !open;
  const { progress } = useLongPressProgress(
    longPressStart,
    longPressDuration,
    showLongPressProgress,
  );

  return (
    <>
      <MessageToolbarButton
        expanded={open}
        loading={showLongPressProgress}
        ref={setReference}
        {...getReferenceProps({
          onClick: (event) => {
            // The mouse opens it by hovering.
            if (isPressedWithoutPointer(event)) setDisplay(open ? SHOW : MORE);
          },
        })}
        aria-label={label}
        title={label}
      >
        {showLongPressProgress ? (
          <CircleIndicator className="h-4 w-4" progress={progress} />
        ) : (
          <EllipsisVertical />
        )}
      </MessageToolbarButton>
      <Activity mode={open ? 'visible' : 'hidden'}>
        <div
          style={floatingStyles}
          ref={setFloating}
          {...getFloatingProps()}
          role="group"
          aria-label={label}
          className="bg-surface-default border-border-default text-text-primary z-20 flex w-56 flex-col gap-1 rounded-md border p-2 shadow-md transition-colors focus:outline-none"
        >
          {more}
        </div>
      </Activity>
    </>
  );
};

const MessageToolbarMore: FC<{ message: MessageItem }> = ({ message }) => {
  const display = useAtomValue(use(DisplayContext));
  const detailDate = useMemo(
    () => <MessageDetailDate created={message.created} edited={message.modified} />,
    [message.created, message.modified],
  );
  if (display.type === 'ERROR') {
    return (
      <div className="flex gap-2 p-1 text-sm">
        <TriangleAlert className="text-state-warning-text h-6 w-6 self-center" />
        {display.message}
      </div>
    );
  }
  return (
    <ErrorBoundary fallback={<SomethingWentWrong className="text-state-warning-text text-sm" />}>
      {detailDate}
      {display.type === 'CONFIRM_DELETE' ? (
        <MessageDeleteConfirm message={message} />
      ) : (
        <>
          <MessagePing message={message} variant="more" />
          <MessageIndent message={message} variant="more" />
          <CopyMessageSource source={message.text} />
          <MessageEdit message={message} variant="more" />
          <MessageArchiveOrDelete message={message} />
        </>
      )}
    </ErrorBoundary>
  );
};

const MessageDeleteButton: FC<{ messageId: string }> = ({ messageId }) => {
  const setDisplay = useSetAtom(use(DisplayContext));
  const intl = useIntl();
  const spaceId = useChannel()?.spaceId;
  const { trigger: deleteMessage, isMutating: deleting } = useMutateMessageDelete(
    messageId,
    spaceId,
    {
      revalidate: false,
      onError: (error, key) => {
        reportSwrError(error, key);
        setDisplay({
          type: 'ERROR',
          message: intl.formatMessage({ defaultMessage: 'Failed to delete the message' }),
        });
      },
    },
  );
  const handleDelete = () => void deleteMessage().catch(neverMind);
  return (
    <MoreMenuItem
      icon={Trash}
      label={intl.formatMessage({ defaultMessage: 'Delete' })}
      onClick={deleting ? empty : handleDelete}
      className={deleting ? 'text-text-muted cursor-progress' : 'text-state-danger-text'}
    />
  );
};

const MessageDeleteConfirm: FC<{ message: Message }> = ({ message }) => {
  const intl = useIntl();
  const parsed = messageToParsed(message.text, message.entities);
  const simpleText = toSimpleText(intl, parsed.text, parsed.entities);
  const setDisplay = useSetAtom(use(DisplayContext));
  return (
    <div className="MessageDeleteConfirm px-1.5">
      <div className="text-text-muted py-1 text-xs">
        <FormattedMessage defaultMessage="Are you sure you want to delete this message?" />
      </div>
      <div className="truncate py-1.5 text-sm text-nowrap">{simpleText}</div>
      <div className="flex justify-end">
        <MoreMenuItem
          label={intl.formatMessage({ defaultMessage: 'Nevermind' })}
          icon={X}
          onClick={() => setDisplay(MORE)}
          className="text-text-muted"
        />
        <MessageDeleteButton messageId={message.id} />
      </div>
    </div>
  );
};
const MessageArchiveOrDelete: FC<{ message: Message }> = ({ message }) => {
  const intl = useIntl();
  const member = useMember();
  const optimistic = useIsOptimistic();
  const sendBySelf = message.senderId === member?.user.id;
  const premsDelete = member?.space.isAdmin || sendBySelf;
  const premsArchive = member?.channel.isMaster || sendBySelf;
  const setDisplay = useSetAtom(use(DisplayContext));
  const archived = message.folded;
  const archiveButton = useMemo(
    () => <MessageArchive variant="more" messageId={message.id} archived={archived ?? false} />,
    [archived, message.id],
  );
  const confirmDeleteButton = useMemo(
    () => (
      <MoreMenuItem
        icon={Trash}
        optimistic={optimistic}
        label={intl.formatMessage({ defaultMessage: 'Delete' })}
        onClick={() => {
          setDisplay(CONFIRM_DELETE);
        }}
        className="text-state-danger-text"
      />
    ),
    [intl, optimistic, setDisplay],
  );
  if (!premsDelete && !premsArchive) return null;
  if (!premsDelete) return archiveButton;
  return (
    <div className="MessageArchiveOrDelete flex gap-1">
      {archived ? <MessageDeleteButton messageId={message.id} /> : confirmDeleteButton}
      {archiveButton}
    </div>
  );
};

const CopyMessageSource: FC<{ source: string }> = ({ source }) => {
  const setDisplay = useSetAtom(use(DisplayContext));
  const { copied, failed, copy } = useCopyText();
  const intl = useIntl();
  const showingResult = copied || failed;
  useEffect(() => {
    if (!showingResult) return;
    return () => setDisplay((prev) => (prev.type === 'MORE' ? SHOW : prev));
  }, [setDisplay, showingResult]);
  let icon = ClipboardCopy;
  let label = intl.formatMessage({ defaultMessage: 'Copy Source' });
  if (copied) {
    icon = Check;
    label = intl.formatMessage({ defaultMessage: 'Copied' });
  } else if (failed) {
    icon = TriangleAlert;
    label = intl.formatMessage({ defaultMessage: 'Failed to copy' });
  }
  return (
    <MoreMenuItem
      icon={icon}
      label={label}
      onClick={() => void copy(source)}
      className={failed ? 'text-state-warning-text' : ''}
    />
  );
};

const MessageDetailDate: FC<{ created: string; edited: string }> = ({ created, edited }) => {
  const isEdited = created !== edited;
  const createdDate = generateDetailDate(new Date(created));
  const editedDate = generateDetailDate(new Date(edited));
  return (
    <div className="MessageDetailDate text-text-muted pb-2 text-right text-xs select-text">
      <div className="">
        <FormattedMessage defaultMessage="Created at" />{' '}
        <time className="font-mono">{createdDate}</time>
      </div>
      {isEdited && (
        <div className="pt-0.5">
          <FormattedMessage defaultMessage="Edited at" />{' '}
          <time className="font-mono">{editedDate}</time>
        </div>
      )}
    </div>
  );
};

const MoreMenuItem: FC<{
  icon: typeof Trash;
  label: string;
  className?: string;
  pressed?: boolean;
  optimistic?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}> = ({ icon, label, className, pressed, onClick, optimistic = false, disabled = false }) => {
  const isDisabled = optimistic || disabled;
  return (
    <button
      aria-pressed={pressed}
      disabled={isDisabled}
      className={clsx(
        'MoreMenuItem flex gap-1 rounded-sm p-1.5 text-sm transition-colors',
        optimistic ? 'cursor-progress' : disabled ? 'cursor-default opacity-35' : '',
        pressed
          ? 'bg-surface-interactive-active shadow-inner'
          : 'enabled:hover:bg-surface-interactive-hover',
        className,
      )}
      onClick={isDisabled ? empty : onClick}
    >
      <Icon icon={icon} /> <span>{label}</span>
    </button>
  );
};
