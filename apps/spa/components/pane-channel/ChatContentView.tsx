import { type DragEndEvent, type DragStartEvent } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { post } from '@boluo/api-browser';
import { useAtomValue, useSetAtom, useStore } from 'jotai';
import type { FC } from 'react';
import { useEffect, useMemo, useRef } from 'react';
import { useCallback } from 'react';
import { useState } from 'react';
import { FormattedMessage } from 'react-intl';
import type { VirtuosoHandle } from 'react-virtuoso';
import { useSetBanner } from '../../hooks/useBanner';
import { useChannelId } from '../../hooks/useChannelId';
import { findNeighborPos, isDummySelfPreview, useChatList } from '../../hooks/useChatList';
import { type ChatItem, type MessageItem, type PreviewItem } from '../../state/channel.types';
import { chatAtom } from '../../state/chat.atoms';
import { ChatListDndContext } from './ChatContentDndContext';
import { ChatContentVirtualList } from './ChatContentVirtualList';
import { GoBottomButton } from './GoBottomButton';
import { ArchiveToast } from './ArchiveToast';
import { ChatContentPingBar } from './ChatContentPingBar';
import { channelReadFamily } from '../../state/unread.atoms';
import { ReadObserverContext } from '../../hooks/useReadObserve';
import { useMember } from '../../hooks/useMember';
import { recordWarn } from '../../error';
import { timeout } from '@boluo/utils/async';
import { useScrollToMessage } from '../../hooks/useScrollToMessage';
import { useMessageGcProtection } from '../../hooks/useMessageGc';
import { ImagePreviewProvider } from './ImagePreviewOverlay';
import { ChatContentContainer } from './ChatContentContainer';
import { useChatBottomFollow } from './useChatBottomFollow';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import {
  clampMessageIndent,
  classifyDragCommit,
  getMessageIndentStepPx,
  resolveDragIndent,
} from './messageIndent';
import {
  CLEAR_OPTIMISTIC_WITHOUT_EVENT_MS,
  OPTIMISTIC_REQUEST_TIMEOUT_MS,
  useSetMessageIndent,
} from './useSetMessageIndent';

interface Props {
  setIsScrolling: (isScrolling: boolean) => void;
  currentUserId?: string | undefined | null;
}

export interface DraggingItem {
  message: MessageItem;
  previews: ReadonlyMap<string, PreviewItem>;
  isKeyboardDrag: boolean;
  indentStepPx: number;
}

interface UseDragHandlesResult {
  handleDragStart: (event: DragStartEvent) => void;
  handleDragEnd: (event: DragEndEvent) => Promise<void>;
  active: DraggingItem | null;
  handleDragCancel: () => void;
}

const useDndHandles = (channelId: string, sortableItems: ChatItem[]): UseDragHandlesResult => {
  const setBanner = useSetBanner();
  const store = useStore();
  const dispatch = useSetAtom(chatAtom);
  const setMessageIndent = useSetMessageIndent();
  const [draggingItem, setDraggingItem] = useState<DraggingItem | null>(null);

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      const data = event.active.data.current as { message?: MessageItem } | undefined;
      const message = data?.message;
      if (!message) return;
      const previews = new Map<string, PreviewItem>();
      for (const item of sortableItems) {
        if (item.type === 'PREVIEW') previews.set(item.id, item);
      }
      const isKeyboardDrag =
        typeof KeyboardEvent !== 'undefined' && event.activatorEvent instanceof KeyboardEvent;
      setDraggingItem({
        message,
        previews,
        isKeyboardDrag,
        indentStepPx: getMessageIndentStepPx(),
      });
    },
    [sortableItems],
  );
  const resetDragging = useCallback(() => setDraggingItem(null), []);

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      const active = draggingItem;
      if (active == null) return;
      resetDragging();
      const { over, delta } = event;
      if (!over) return;
      const { message: draggingMessage } = active;
      const targetIndex = sortableItems.findIndex((item) => item.id === over.id);
      const sourceIndex = sortableItems.findIndex(
        (item) =>
          item.id === draggingMessage.id &&
          (item.type === 'MESSAGE' || item.original?.id === draggingMessage.id),
      );
      const sourceItem = sortableItems[sourceIndex];
      if (!sourceItem) {
        setBanner({
          level: 'WARNING',
          content: (
            <FormattedMessage defaultMessage="The message you are trying to move is no longer available." />
          ),
        });
        return;
      }
      const targetItem = sortableItems[targetIndex];
      if (!targetItem) {
        setBanner({
          level: 'WARNING',
          content: (
            <FormattedMessage defaultMessage="The position you are trying to place the message is changed." />
          ),
        });
        return;
      }

      const baseIndent = clampMessageIndent(draggingMessage.indent);
      const { indent: targetIndent } = resolveDragIndent({
        baseIndent,
        deltaX: delta.x,
        stepPx: active.indentStepPx,
        positionChanged: sourceIndex !== targetIndex,
        isKeyboardDrag: active.isKeyboardDrag,
      });
      const commit = classifyDragCommit({ sourceIndex, targetIndex, baseIndent, targetIndent });
      if (commit.type === 'NONE') return;

      // An edit preview stands in for its message, so an optimistic copy would show it twice.
      const showOptimistic = sourceItem.type === 'MESSAGE';

      if (commit.type === 'INDENT_ONLY') {
        const latestMessage =
          sourceItem.type === 'MESSAGE' ? sourceItem : (sourceItem.original ?? draggingMessage);
        await setMessageIndent(latestMessage, commit.indent, {
          showOptimistic,
          onError: () => {
            setBanner({
              level: 'WARNING',
              content: <FormattedMessage defaultMessage="Failed to change message indent" />,
            });
          },
        });
        return;
      }

      const channelState = store.get(chatAtom).channels[channelId];
      let range: [[number, number] | null, [number, number] | null];
      let optimisticPos: number;
      if (sourceIndex < targetIndex) {
        const after = channelState ? findNeighborPos(channelState, targetItem.pos, 'AFTER') : null;
        range = [[targetItem.posP, targetItem.posQ], after];
        optimisticPos = after
          ? (targetItem.pos + after[0] / after[1]) / 2
          : (targetItem.posP + 1) / targetItem.posQ;
      } else {
        const before = channelState
          ? findNeighborPos(channelState, targetItem.pos, 'BEFORE')
          : null;
        range = [before, [targetItem.posP, targetItem.posQ]];
        optimisticPos = before
          ? (before[0] + targetItem.posP) / (before[1] + targetItem.posQ)
          : targetItem.posP / (targetItem.posQ + 1);
      }
      const timestamp = Date.now();
      if (showOptimistic) {
        const item: MessageItem = {
          ...draggingMessage,
          ...(commit.indent !== undefined ? { indent: commit.indent } : {}),
          optimistic: true,
          optimisticKind: 'MOVE',
        };
        dispatch({
          type: 'setOptimisticMessage',
          payload: {
            ref: draggingMessage,
            item: {
              kind: 'MOVE',
              ...(commit.indent !== undefined ? { targetIndent: commit.indent } : {}),
              optimisticPos,
              timestamp,
              item,
            },
          },
        });
      }
      const result = await Promise.race([
        post('/messages/move_between', null, {
          channelId,
          messageId: draggingMessage.id,
          expectPos: [draggingMessage.posP, draggingMessage.posQ],
          range,
          ...(commit.indent !== undefined ? { indent: commit.indent } : {}),
        }),
        timeout(OPTIMISTIC_REQUEST_TIMEOUT_MS),
      ]);
      if (result === 'TIMEOUT' || result.isErr) {
        dispatch({
          type: 'fail',
          payload: {
            failTo: { type: 'MOVE' },
            key: draggingMessage.id,
            timestamp,
            baseRev: draggingMessage.rev ?? 0,
            basePos: [draggingMessage.posP, draggingMessage.posQ],
          },
        });
      } else if (showOptimistic) {
        window.setTimeout(() => {
          dispatch({
            type: 'removeOptimisticMessage',
            payload: { id: draggingMessage.id, timestamp },
          });
        }, CLEAR_OPTIMISTIC_WITHOUT_EVENT_MS);
      }
    },
    [
      channelId,
      dispatch,
      draggingItem,
      resetDragging,
      setBanner,
      setMessageIndent,
      sortableItems,
      store,
    ],
  );

  const handleDragCancel = useCallback(() => {
    resetDragging();
  }, [resetDragging]);

  return { handleDragStart, handleDragEnd, active: draggingItem, handleDragCancel };
};

export const ChatContentView: FC<Props> = ({ setIsScrolling, currentUserId }) => {
  const channelId = useChannelId();
  const store = useStore();
  const virtuosoRef = useRef<VirtuosoHandle | null>(null);
  const myMember = useMember();

  const myId: string | undefined = myMember?.user.id;
  const { scrollToMessageAtom, followBottomRequestAtom, composeFocusedAtom } = useChannelAtoms();
  const scrollToMessage = useAtomValue(scrollToMessageAtom);
  const setScrollToMessage = useSetAtom(scrollToMessageAtom);
  const [scroller, setScrollerState] = useState<HTMLDivElement | null>(null);
  const clearNavigation = useCallback(() => setScrollToMessage(null), [setScrollToMessage]);
  const isComposeFocused = useCallback(
    () => store.get(composeFocusedAtom),
    [store, composeFocusedAtom],
  );
  const { chatList, firstItemIndex, virtualListKey, filteredMessagesCount } = useChatList(
    channelId,
    myId,
  );
  const sortableItems = useMemo(
    () => chatList.filter((item) => item.type !== 'PREVIEW' || !isDummySelfPreview(item)),
    [chatList],
  );
  const { handleDragStart, handleDragEnd, active, handleDragCancel } = useDndHandles(
    channelId,
    sortableItems,
  );
  const { showButton, goBottom } = useChatBottomFollow({
    scroller,
    navigating: scrollToMessage !== null,
    dragging: active !== null,
    onCancelNavigation: clearNavigation,
    isComposeFocused,
  });
  useEffect(
    () => store.sub(followBottomRequestAtom, goBottom),
    [store, followBottomRequestAtom, goBottom],
  );
  const handleRangeStartChange = useMessageGcProtection(channelId, chatList);

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  useScrollToMessage({
    channelId,
    virtuosoRef,
    scrollerRef,
    chatList,
  });

  const positionObserverRef = useRef<IntersectionObserver | null>(null);
  const setScroller = useCallback((next: HTMLElement | Window | null) => {
    if (next !== null && !(next instanceof HTMLDivElement)) return;
    if (scrollerRef.current === next) return;
    positionObserverRef.current?.disconnect();
    positionObserverRef.current = null;
    scrollerRef.current = next;
    setScrollerState(next);
  }, []);

  type UnregisterOberver = () => void;

  const readObserve = useCallback(
    (node: Element): UnregisterOberver => {
      // Create the observer if not exists
      if (positionObserverRef.current == null) {
        const scroller = scrollerRef.current;
        if (!scroller) {
          return () => {};
        }
        positionObserverRef.current = new IntersectionObserver(
          (entries) => {
            // Update the read position record
            window.setTimeout(() => {
              let maxPos = Number.MIN_SAFE_INTEGER;
              for (const entry of entries) {
                if (entry.intersectionRatio > 0.7 && entry.isIntersecting) {
                  const rawPos = entry.target.getAttribute('data-read-position');
                  if (!rawPos) continue;
                  const pos = parseFloat(rawPos);
                  if (Number.isNaN(pos)) {
                    recordWarn(`Invalid read position: ${rawPos}`);
                    continue;
                  }
                  maxPos = Math.max(maxPos, pos);
                }
              }
              const prevReadPos = store.get(channelReadFamily(channelId));
              if (maxPos > prevReadPos) {
                store.set(channelReadFamily(channelId), maxPos);
              }
            }, 30);
          },
          { root: scroller, threshold: [0, 0.25, 0.5, 0.75, 0.8, 1] },
        );
      }
      const observer = positionObserverRef.current;
      observer.observe(node);
      return () => {
        observer.unobserve(node);
      };
    },
    [channelId, store],
  );

  return (
    <ChatContentContainer>
      <ImagePreviewProvider>
        <ReadObserverContext value={readObserve}>
          <ChatListDndContext
            active={active}
            onDragCancel={handleDragCancel}
            onDragStart={handleDragStart}
            onDragEnd={(event) => void handleDragEnd(event)}
          >
            <SortableContext items={sortableItems} strategy={verticalListSortingStrategy}>
              <ChatContentVirtualList
                key={virtualListKey}
                firstItemIndex={firstItemIndex}
                setIsScrolling={setIsScrolling}
                onRangeStartChange={handleRangeStartChange}
                filteredMessagesCount={filteredMessagesCount}
                virtuosoRef={virtuosoRef}
                setScroller={setScroller}
                chatList={chatList}
                dragPreviews={active?.previews}
                currentUserId={currentUserId}
              />
              <div className="pointer-events-none absolute inset-x-4 bottom-18 z-30 flex flex-col items-center gap-2">
                <ArchiveToast channelId={channelId} />
                <ChatContentPingBar channelId={channelId} scroller={scroller} chatList={chatList} />
              </div>
              {showButton && (
                <GoBottomButton channelId={channelId} chatList={chatList} onClick={goBottom} />
              )}
            </SortableContext>
          </ChatListDndContext>
        </ReadObserverContext>
      </ImagePreviewProvider>
    </ChatContentContainer>
  );
};

export default ChatContentView;
