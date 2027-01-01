import { useAtomValue, useSetAtom, useStore, type Atom } from 'jotai';
import { selectAtom } from 'jotai/utils';
import {
  type ChangeEventHandler,
  type CompositionEventHandler,
  type FC,
  type KeyboardEvent,
  type PointerEventHandler,
  startTransition,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { useIntl } from 'react-intl';
import { useChannel } from '../../hooks/useChannel';
import { browserKeepsInputAboveKeyboard } from '../../hooks/useUpdateViewHeight';
import { useChannelId } from '../../hooks/useChannelId';
import { type ComposeActionUnion } from '../../state/compose.actions';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { RichTextarea, type RichTextareaHandle } from 'rich-textarea';
import { type CaretRestorer, createCaretRestorer } from './caretRestorer';
import { composeRender } from './render';
import { hasCommandSyntax } from '../../interpreter/commandSyntax';
import { type ParseResult } from '@boluo/interpreter';
import { chatAtom } from '../../state/chat.atoms';
import * as L from 'list';
import { useDefaultInGame } from '../../hooks/useDefaultInGame';
import { useInGameKey } from '../../hooks/useInGameKey';
import { useCancelEdit } from '../../hooks/useCancelEdit';
import { isInGameKeyPress } from '../../in-game-key';
import { composeSizeAtom } from '../../state/compose.atoms';
import { COMPOSE_AUTO_MAX_HEIGHT, COMPOSE_LARGE_TEXT_HEIGHT } from './composeSize';
import { indentShortcutDelta } from './indentShortcut';
import { canUndoExpansion, type ComposeState } from '../../state/compose.reducer';
import { clampMessageIndent } from '../pane-channel/messageIndent';

interface Props {
  myId: string;
  parsed: ParseResult;
  enterSend: boolean;
  send: () => Promise<void>;
}

const focusAction: ComposeActionUnion & { type: 'focus' } = { type: 'focus', payload: {} };
const blurAction: ComposeActionUnion & { type: 'blur' } = { type: 'blur', payload: {} };

const useEnterKeyHint = (enterSend: boolean, ref: React.RefObject<RichTextareaHandle | null>) =>
  useEffect(() => {
    const textarea = ref.current;
    if (!textarea) return;
    textarea.enterKeyHint = enterSend ? 'send' : 'enter';
  }, [enterSend, ref]);

const useReflectRangeChange = (
  rangeAtom: Atom<ComposeState['range']>,
  sourceAtom: Atom<string>,
  caretRestorer: CaretRestorer,
  ref: React.RefObject<RichTextareaHandle | null>,
) => {
  const store = useStore();

  return useEffect(() => {
    const unsub = store.sub(rangeAtom, () => {
      const [start, end] = store.get(rangeAtom);
      const textArea = ref.current;
      caretRestorer.cancel();
      if (!textArea) return;
      // The browser moves the caret to the end when the value is replaced with another text.
      const isTextUpToDate = textArea.value === store.get(sourceAtom);
      if (isTextUpToDate && textArea.selectionStart === start && textArea.selectionEnd === end) {
        return;
      }
      caretRestorer.schedule(textArea);
    });
    return () => {
      unsub();
      caretRestorer.cancel();
    };
  }, [caretRestorer, rangeAtom, ref, sourceAtom, store]);
};

const MAX_FIND_LENGTH = 64;

const TYPING_INPUT_TYPES = ['insertText', 'insertCompositionText', 'insertFromComposition'];

const inputTypeOf = (event: Event): string => (event instanceof InputEvent ? event.inputType : '');

export const ComposeTextArea: FC<Props> = ({ parsed, enterSend, send, myId }) => {
  const { composeAtom, parsedAtom, tryConfirmCompletionAtom, draftIndentAtom } = useChannelAtoms();
  const tryConfirmCompletion = useSetAtom(tryConfirmCompletionAtom);
  const defaultInGame = useDefaultInGame();
  const cancelEdit = useCancelEdit();
  const intl = useIntl();
  const ref = useRef<RichTextareaHandle | null>(null);
  const channelId = useChannelId();
  const channelName = useChannel()?.name;
  const isCompositionRef = useRef(false);
  // Avoid overriding a user-clicked caret position when focus is regained via pointer.
  const skipFocusSelectionRef = useRef(false);
  const dispatch = useSetAtom(composeAtom);
  const store = useStore();
  const size = useAtomValue(composeSizeAtom);
  const autoSize = size === 'AUTO';
  const style = useMemo(
    (): React.CSSProperties => ({
      width: '100%',
      height: !autoSize ? COMPOSE_LARGE_TEXT_HEIGHT : undefined,
      maxHeight: !autoSize ? COMPOSE_LARGE_TEXT_HEIGHT : COMPOSE_AUTO_MAX_HEIGHT,
      scrollbarWidth: 'none',
      WebkitTextSizeAdjust: 'none',
      MozTextSizeAdjust: 'none',
      textSizeAdjust: 'none',
    }),
    [autoSize],
  );
  const lastMessageAtom = useMemo(
    () =>
      selectAtom(chatAtom, (chat) => {
        const channel = chat.channels[channelId];
        if (!channel) return null;
        const len = channel.messages.length;
        if (len === 0) return null;
        let count = 0;
        for (const message of L.backwards(channel.messages.ordered)) {
          if (message.folded) continue;
          if (message.senderId === myId) {
            return message;
          }
          if (++count >= MAX_FIND_LENGTH) break;
        }
      }),
    [channelId, myId],
  );
  const rangeAtom = useMemo(
    () => selectAtom(composeAtom, (compose) => compose.range),
    [composeAtom],
  );
  const focused = useAtomValue(
    useMemo(() => selectAtom(composeAtom, ({ focused }) => focused), [composeAtom]),
  );
  const sourceAtom = useMemo(
    () => selectAtom(composeAtom, (compose) => compose.source),
    [composeAtom],
  );
  const source = useAtomValue(sourceAtom);

  const caretRestorer = useMemo(
    () => createCaretRestorer(() => store.get(rangeAtom)),
    [rangeAtom, store],
  );
  useEnterKeyHint(enterSend, ref);
  const inGameKey = useInGameKey();
  useReflectRangeChange(rangeAtom, sourceAtom, caretRestorer, ref);
  useEffect(() => {
    if (!focused) return;
    const textArea = ref.current;
    if (!textArea) return;
    if (skipFocusSelectionRef.current) {
      skipFocusSelectionRef.current = false;
      return;
    }
    caretRestorer.schedule(textArea);
    // The browser's own scrolling would cancel a smooth scroll of the tiled strip.
    textArea.focus({ preventScroll: !browserKeepsInputAboveKeyboard() });
    return () => caretRestorer.cancel();
  }, [caretRestorer, focused]);

  const updateRange = () => {
    startTransition(() => {
      if (caretRestorer.isPending()) return;
      const textArea = ref.current;
      if (!textArea) return;
      const { selectionStart, selectionEnd } = textArea;
      dispatch({ type: 'setRange', payload: { range: [selectionStart, selectionEnd] } });
    });
  };

  const handleChange: ChangeEventHandler<HTMLTextAreaElement> = (e) => {
    const { value } = e.target;
    const inputType = inputTypeOf(e.nativeEvent);
    const compose = store.get(composeAtom);
    if (
      inputType === 'deleteContentBackward' &&
      canUndoExpansion(compose) &&
      value === compose.source.slice(0, -1)
    ) {
      dispatch({ type: 'undoExpansion', payload: {} });
      return;
    }
    // Typing moves the caret on from any range that is still waiting to be applied.
    caretRestorer.cancel();
    const isTyping = TYPING_INPUT_TYPES.includes(inputType) && !isCompositionRef.current;
    if (isTyping && tryConfirmCompletion(value, e.target.selectionStart)) return;
    dispatch({
      type: 'setSource',
      payload: { channelId, source: value },
    });
    updateRange();
  };

  const handlePaste: React.ClipboardEventHandler<HTMLTextAreaElement> = (e) => {
    const files = e.clipboardData.files;
    if (files.length === 0) return;
    e.preventDefault();
    const media = files[0]!;
    dispatch({ type: 'media', payload: { media } });
  };

  const handleCompositionStart = () => {
    isCompositionRef.current = true;
    dispatch({ type: 'compositionStart', payload: {} });
  };

  const handleCompositionEnd: CompositionEventHandler<HTMLTextAreaElement> = ({ data }) => {
    isCompositionRef.current = false;
    // Browsers disagree on whether the last input comes before or after this event.
    const { source } = store.get(composeAtom);
    const isCanceled = data === '';
    const caret = ref.current?.selectionStart;
    if (caret != null && !isCanceled) {
      tryConfirmCompletion(source, caret);
    }
    dispatch({ type: 'compositionEnd', payload: {} });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (isCompositionRef.current) {
      return;
    }
    const compose = store.get(composeAtom);
    if (isInGameKeyPress(inGameKey, e)) {
      e.preventDefault();
      dispatch({
        type: 'toggleInGame',
        payload: { defaultInGame },
      });
      return;
    }
    const indentDelta =
      compose.edit == null && e.ctrlKey && !e.metaKey && !e.altKey ? indentShortcutDelta(e) : null;
    if (indentDelta != null) {
      e.preventDefault();
      const { indent, inGame } = store.get(draftIndentAtom);
      const nextIndent = clampMessageIndent(indent + indentDelta);
      if (nextIndent !== indent) {
        dispatch({
          type: 'setIndent',
          payload: {
            indent: nextIndent,
            inGame,
          },
        });
      }
      return;
    }
    if (e.key === 'Escape' && compose.edit != null) {
      // Keeps `useEscapeLayer` from closing the sheet or drawer around the message box.
      e.preventDefault();
      cancelEdit();
      return;
    }
    if (e.code === 'ArrowUp' && compose.edit == null) {
      const parsed = store.get(parsedAtom);
      const lastMessage = store.get(lastMessageAtom);
      if (parsed.entities.length === 0 && lastMessage) {
        const textArea = e.target;
        if (!(textArea instanceof HTMLTextAreaElement)) return;

        // https://stackoverflow.com/a/9185820
        // As the comment in the above link says, this solution is not perfect.
        // But in our case, the text is unlikely to overflow the textarea.
        const lineCount = textArea.value.substring(0, textArea.selectionStart).split('\n').length;
        if (lineCount !== 1) return;
        e.preventDefault();
        dispatch({ type: 'editMessage', payload: { message: lastMessage } });
      }
    }
    if (isCompositionRef.current || e.key !== 'Enter') {
      return;
    }
    if (enterSend) {
      if (!e.shiftKey) {
        e.preventDefault();
        void send();
      }
    } else {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        void send();
      }
    }
  };

  const handlePointerDown: PointerEventHandler<HTMLTextAreaElement> = (e) => {
    // Only skip selection restoration when the textarea is not already focused.
    // `ref.current` is a proxy, which never equals the element.
    skipFocusSelectionRef.current = e.currentTarget !== document.activeElement;
  };
  return (
    <RichTextarea
      ref={ref}
      aria-label={intl.formatMessage(
        { defaultMessage: 'Message in {channel}' },
        { channel: channelName },
      )}
      value={source}
      onChange={handleChange}
      onFocus={() => dispatch(focusAction)}
      onBlur={() => dispatch(blurAction)}
      onPasteCapture={handlePaste}
      onCompositionStart={handleCompositionStart}
      onCompositionEnd={handleCompositionEnd}
      onKeyDown={handleKeyDown}
      data-variant="normal"
      onPointerDown={handlePointerDown}
      onSelectionChange={updateRange}
      spellCheck={!hasCommandSyntax(source)}
      style={style}
      autoHeight={autoSize}
      rows={1}
      className="resize-none px-2 py-2 outline-none"
    >
      {composeRender(parsed)}
    </RichTextarea>
  );
};
