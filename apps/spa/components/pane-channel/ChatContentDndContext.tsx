import {
  closestCenter,
  DndContext,
  type DndContextProps,
  type KeyboardCoordinateGetter,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { type FC, type ReactNode, useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { DraggingItem } from './ChatContentView';
import { DraggingOverlay } from './DraggingOverlay';
import { useLocalizedDndAccessibility } from '../../hooks/useLocalizedDnd';
import { IsDraggingContext } from '../../hooks/useIsDragging';
import type { MessageItem } from '../../state/channel.types';
import { clampMessageIndent, getMessageIndentStepPx, stepKeyboardIndentX } from './messageIndent';

const messageKeyboardCoordinates: KeyboardCoordinateGetter = (event, args) => {
  if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
    event.preventDefault();
    const step = getMessageIndentStepPx();
    const data = args.context.active?.data.current as { message?: MessageItem } | undefined;
    const baseIndent = clampMessageIndent(data?.message?.indent);
    const initialX = args.context.active?.rect.current.initial?.left ?? args.currentCoordinates.x;
    return {
      x: stepKeyboardIndentX({
        initialX,
        currentX: args.currentCoordinates.x,
        baseIndent,
        direction: event.code === 'ArrowRight' ? 1 : -1,
        stepPx: step,
      }),
      y: args.currentCoordinates.y,
    };
  }
  const next = sortableKeyboardCoordinates(event, args);
  if (next == null) return undefined;
  return {
    x: args.currentCoordinates.x,
    y: next.y,
  };
};

// A new options object would rebuild the DnD context and re-render every sortable row.
const KEYBOARD_SENSOR_OPTIONS = { coordinateGetter: messageKeyboardCoordinates };

interface Props extends Pick<DndContextProps, 'onDragCancel' | 'onDragStart' | 'onDragEnd'> {
  children: ReactNode;
  active: DraggingItem | null;
}

export const ChatListDndContext: FC<Props> = ({ children, active, ...rest }) => {
  const dndAccessibility = useLocalizedDndAccessibility({ allowHorizontalIndent: true });
  const mouseSensor = useSensor(MouseSensor);
  const touchSensor = useSensor(TouchSensor);
  const keyboardSensor = useSensor(KeyboardSensor, KEYBOARD_SENSOR_OPTIONS);
  const sensors = useSensors(mouseSensor, touchSensor, keyboardSensor);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (!active) return;
    document.body.style.cursor = 'grabbing';
    return () => {
      document.body.style.cursor = 'unset';
    };
  }, [active]);
  return (
    <DndContext
      accessibility={dndAccessibility}
      sensors={sensors}
      collisionDetection={closestCenter}
      {...rest}
    >
      <IsDraggingContext value={!!active}>
        {children}

        {createPortal(<DraggingOverlay active={active} />, document.body)}
      </IsDraggingContext>
    </DndContext>
  );
};
