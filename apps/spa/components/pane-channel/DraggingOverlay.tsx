import { DragOverlay, useDndMonitor } from '@dnd-kit/core';
import { restrictToFirstScrollableAncestor, restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { memo, useMemo, useRef, useState } from 'react';
import { useIntl } from 'react-intl';
import type { DraggingItem } from './ChatContentView';
import { ChatItemMessage } from './ChatItemMessage';
import { DisableDelay } from '@boluo/ui/Delay';
import { MessageIndentDragRuler } from '@boluo/ui/chat/MessageIndentRuler';
import { useChatContainerClassnames } from '../../hooks/useChatContainerClassnames';
import { clampMessageIndent, resolveDragIndent } from './messageIndent';

interface Props {
  active: DraggingItem | null;
}

export const DraggingOverlay = memo<Props>(({ active }: Props) => {
  const intl = useIntl();
  const classNames = useChatContainerClassnames();
  const baseIndent = clampMessageIndent(active?.message.indent);
  const pointerDotRef = useRef<HTMLDivElement | null>(null);
  const [previewIndent, setPreviewIndent] = useState<number | null>(null);
  const modifiers = useMemo(() => [restrictToVerticalAxis, restrictToFirstScrollableAncestor], []);

  const updateDragPreview = (event: {
    active: { id: string | number };
    over: { id: string | number } | null;
    delta: { x: number };
  }) => {
    if (!active) return;
    const { indent: nextIndent, rulerPointerX } = resolveDragIndent({
      baseIndent,
      deltaX: event.delta.x,
      stepPx: active.indentStepPx,
      positionChanged: event.over != null && event.over.id !== event.active.id,
      isKeyboardDrag: active.isKeyboardDrag,
    });
    setPreviewIndent((prev) => (prev == null && nextIndent === baseIndent ? null : nextIndent));
    if (pointerDotRef.current != null) {
      pointerDotRef.current.style.transform = `translateX(${rulerPointerX}px)`;
    }
  };

  useDndMonitor({
    onDragStart: () => {
      setPreviewIndent(null);
    },
    onDragMove: updateDragPreview,
    onDragOver: updateDragPreview,
    onDragEnd: () => {
      setPreviewIndent(null);
    },
    onDragCancel: () => {
      setPreviewIndent(null);
    },
  });

  if (!active) {
    return null;
  }
  const { message } = active;
  const shownIndent = previewIndent ?? baseIndent;
  return (
    <DragOverlay modifiers={modifiers} style={{ zIndex: 'var(--z-index-overlay)' }}>
      <DisableDelay.Provider value={true}>
        <div className={`@container relative ${classNames}`}>
          <ChatItemMessage
            overlay={true}
            message={message}
            indentOverride={shownIndent}
            isLast={false}
          />
          <MessageIndentDragRuler
            indent={shownIndent}
            baseIndent={baseIndent}
            pointerDotRef={pointerDotRef}
            className="left-message-indent-ruler absolute -top-2.5"
          />
          {previewIndent != null && (
            <span className="sr-only" aria-live="polite" aria-atomic="true">
              {intl.formatMessage(
                { defaultMessage: 'Indent level {level}' },
                { level: shownIndent },
              )}
            </span>
          )}
        </div>
      </DisableDelay.Provider>
    </DragOverlay>
  );
});
DraggingOverlay.displayName = 'DraggingOverlay';
