import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { resizePair } from './sizing';
import type { PaneColumn } from './workspace.types';

interface Props {
  layout: readonly PaneColumn[];
  orientation: 'horizontal' | 'vertical';
  label: string;
  sizes: number[];
  index: number;
  minimum: number;
  style: React.CSSProperties;
  onPreview: (sizes: number[] | null) => void;
  onCommit: (sizes: number[]) => void;
}

export const ResizeSeparator = ({
  layout,
  orientation,
  label,
  sizes,
  index,
  minimum,
  style,
  onPreview,
  onCommit,
}: Props) => {
  const session = useRef<{
    layout: readonly PaneColumn[];
    pointerId: number;
    origin: number;
    sizes: number[];
  } | null>(null);
  const coordinate = (event: PointerEvent) =>
    orientation === 'vertical' ? event.clientX : event.clientY;
  const cancel = () => {
    session.current = null;
    onPreview(null);
  };
  const finish = (event: PointerEvent<HTMLDivElement>) => {
    const active = session.current;
    if (!active || active.pointerId !== event.pointerId) return;
    if (active.layout !== layout) {
      cancel();
      return;
    }
    const delta = coordinate(event) - active.origin;
    cancel();
    if (delta !== 0) onCommit(resizePair(active.sizes, index, delta, minimum));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancel();
      return;
    }
    if (session.current) return;
    const negative = orientation === 'vertical' ? 'ArrowLeft' : 'ArrowUp';
    const positive = orientation === 'vertical' ? 'ArrowRight' : 'ArrowDown';
    if (event.key !== negative && event.key !== positive) return;
    event.preventDefault();
    onCommit(
      resizePair(
        sizes,
        index,
        (event.key === positive ? 1 : -1) * (event.shiftKey ? 48 : 16),
        minimum,
      ),
    );
  };
  return (
    <div
      role="separator"
      aria-label={label}
      aria-orientation={orientation}
      aria-valuemin={Math.round(minimum)}
      aria-valuemax={Math.round(sizes[index]! + sizes[index + 1]! - minimum)}
      aria-valuenow={Math.round(sizes[index]!)}
      tabIndex={0}
      style={style}
      className={`hover:bg-brand-strong/40 focus-visible:bg-brand-strong/40 absolute z-10 touch-none select-none focus-visible:outline-none ${orientation === 'vertical' ? 'cursor-col-resize' : 'cursor-row-resize'}`}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        session.current = { layout, pointerId: event.pointerId, origin: coordinate(event), sizes };
      }}
      onPointerMove={(event) => {
        const active = session.current;
        if (!active || active.pointerId !== event.pointerId) return;
        if (active.layout !== layout) {
          cancel();
          return;
        }
        onPreview(resizePair(active.sizes, index, coordinate(event) - active.origin, minimum));
      }}
      onPointerUp={finish}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
    />
  );
};
