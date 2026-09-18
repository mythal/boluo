import { useCallback, useRef, useState } from 'react';
import type { MoveMessageBetween } from '@boluo/api';
import { timeout } from '@boluo/utils/async';
import type { DragDropContextProps } from '@hello-pangea/dnd';
import { showFlash } from '../../actions';
import { get, post } from '../../api/request';
import type { ChatItemSet } from '../../states/chat-item-set';
import store, { type Dispatch, useDispatch } from '../../store';
import { throwErr } from '../../utils/errors';
import type { Id } from '../../utils/id';
import { prepareMessageMove } from './message-move';

const MOVE_TIMEOUT_MS = 8000;

async function syncMovedMessage(
  { channelId, messageId, expectPos }: MoveMessageBetween,
  dispatch: Dispatch,
) {
  const needsSync = () => {
    const item = store
      .getState()
      .chatStates.get(channelId)
      ?.itemSet.messages.find((item) => item.type === 'MESSAGE' && item.id === messageId);
    return (
      item?.type === 'MESSAGE' &&
      item.message.posP === expectPos?.[0] &&
      item.message.posQ === expectPos?.[1]
    );
  };

  // The POST and the WebSocket event can arrive in either order.
  if (!needsSync()) return;
  const result = await Promise.race([
    get('/messages/query', { id: messageId }),
    timeout(MOVE_TIMEOUT_MS),
  ]);
  if (!needsSync()) return;
  if (result !== 'TIMEOUT' && result.isOk && result.value) {
    dispatch({ type: 'REVEAL_MESSAGE', pane: channelId, message: result.value });
  } else {
    dispatch(showFlash('WARNING', '消息已移动，但未能刷新位置。'));
  }
}

export function useMessageDrag(
  channelId: Id,
  filteredMessages: ChatItemSet['messages'],
  previews: ChatItemSet['previews'],
) {
  const dispatch = useDispatch();
  const [snapshot, setSnapshot] = useState<ChatItemSet | null>(null);
  const snapshotRef = useRef<ChatItemSet | null>(null);
  const pendingIdsRef = useRef(new Set<Id>());

  // onBeforeCapture runs synchronously before the drag library measures the list.
  const onBeforeCapture = useCallback(() => {
    const captured = { messages: filteredMessages, previews };
    snapshotRef.current = captured;
    setSnapshot(captured);
  }, [filteredMessages, previews]);

  const onDragEnd: DragDropContextProps['onDragEnd'] = useCallback(
    async ({ draggableId, source, destination, reason }) => {
      const captured = snapshotRef.current;
      snapshotRef.current = null;
      setSnapshot(null);
      if (
        reason !== 'DROP' ||
        !destination ||
        source.index === destination.index ||
        destination.droppableId !== channelId ||
        !captured
      )
        return;

      if (pendingIdsRef.current.has(draggableId)) {
        dispatch(showFlash('WARNING', '上一次移动仍在同步，请稍后再拖动。'));
        return;
      }

      const messages = store.getState().chatStates.get(channelId)?.itemSet.messages;
      const request =
        messages && prepareMessageMove(captured.messages, messages, draggableId, destination.index);
      if (request === 'UNCHANGED') return;
      if (!request) {
        dispatch(showFlash('WARNING', '消息或放置目标已变化，请重新拖动。'));
        return;
      }
      pendingIdsRef.current.add(draggableId);
      try {
        const result = await Promise.race([
          post('/messages/move_between', request),
          timeout(MOVE_TIMEOUT_MS),
        ]);
        if (result === 'TIMEOUT') {
          dispatch(showFlash('WARNING', '移动请求超时，请确认消息位置后再试。'));
        } else if (result.isOk) {
          await syncMovedMessage(request, dispatch);
        } else {
          throwErr(dispatch)(result.value);
        }
      } finally {
        pendingIdsRef.current.delete(draggableId);
      }
    },
    [channelId, dispatch],
  );

  return {
    displayedMessages: snapshot?.messages ?? filteredMessages,
    displayedPreviews: snapshot?.previews ?? previews,
    isDragging: snapshot !== null,
    onBeforeCapture,
    onDragEnd,
  };
}
