import { useWindowPointerSession } from '@boluo/hooks/useWindowPointerSession';
import { throttleToFrame } from '@boluo/utils/frame';
import { clamp } from '@boluo/utils/number';
import { useSetAtom } from 'jotai';
import { type FC, type PointerEvent, type ReactNode, useCallback, useRef, useState } from 'react';
import { DEFAULT_BOTTOM_RATIO, MAX_BOTTOM_RATIO, MIN_BOTTOM_RATIO } from '../../state/panes';
import { paneWorkspaceAtom } from '../../state/view.atoms';
import type { VerticalSplitTarget } from '../../state/view.types';

const HANDLE_STYLES = {
  main: {
    handle: 'bg-border-pane hover:bg-brand-strong/50 h-1.5 transition-colors',
    grip: 'bg-text-subtle/70 w-8',
  },
  mobile: {
    handle: 'bg-border-pane hover:bg-brand-strong/50 h-2',
    grip: 'bg-text-subtle/70 w-10',
  },
  tiled: {
    handle: 'group h-tiled-gap transition-colors',
    grip: 'group-hover:bg-brand-strong/70 w-8 bg-transparent transition-colors',
  },
} as const;

interface Props {
  target: VerticalSplitTarget;
  bottomRatio: number;
  top: ReactNode;
  bottom: ReactNode | null;
  variant: keyof typeof HANDLE_STYLES;
}

export const VerticalSplitView: FC<Props> = ({ target, bottomRatio, top, bottom, variant }) => {
  const dispatch = useSetAtom(paneWorkspaceAtom);
  const startPointerSession = useWindowPointerSession();
  const containerRef = useRef<HTMLDivElement>(null);
  const [draggingRatio, setDraggingRatio] = useState<number | null>(null);

  const handleStartResize = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const height = containerRef.current?.getBoundingClientRect().height;
      if (!height) return;
      let currentRatio = bottomRatio;
      const scheduleRatio = throttleToFrame(setDraggingRatio);
      setDraggingRatio(bottomRatio);
      startPointerSession({
        pointerId: e.pointerId,
        origin: { x: e.clientX, y: e.clientY },
        dragThreshold: 0,
        onMove: (_event, { dy }) => {
          currentRatio = clamp(bottomRatio - dy / height, MIN_BOTTOM_RATIO, MAX_BOTTOM_RATIO);
          scheduleRatio(currentRatio);
        },
        onEnd: () => {
          if (currentRatio !== bottomRatio) {
            dispatch({ type: 'SET_BOTTOM_RATIO', target, ratio: currentRatio });
          }
        },
        onCleanup: () => {
          scheduleRatio.cancel();
          setDraggingRatio(null);
        },
      });
    },
    [bottomRatio, dispatch, startPointerSession, target],
  );

  const handleResetRatio = useCallback(() => {
    dispatch({ type: 'SET_BOTTOM_RATIO', target, ratio: DEFAULT_BOTTOM_RATIO });
  }, [dispatch, target]);

  const styles = HANDLE_STYLES[variant];
  const slotClass = variant === 'tiled' ? 'min-h-0' : 'min-h-0 overflow-hidden';
  return (
    <div ref={containerRef} className="relative flex min-h-0 w-full flex-1 flex-col">
      <div style={{ flex: bottom ? `${1 - bottomRatio} 1 0%` : '1 1 0%' }} className={slotClass}>
        {top}
      </div>
      {bottom && (
        <>
          <div
            data-split-resize-handle
            onPointerDown={handleStartResize}
            onDoubleClick={handleResetRatio}
            className={`flex shrink-0 cursor-row-resize touch-none items-center justify-center ${styles.handle}`}
          >
            <span className={`h-0.5 rounded-full ${styles.grip}`} />
          </div>
          <div style={{ flex: `${bottomRatio} 1 0%` }} className={slotClass}>
            {bottom}
          </div>
        </>
      )}
      {draggingRatio != null && (
        <div
          aria-hidden
          style={{ bottom: `${draggingRatio * 100}%` }}
          className="bg-brand-strong z-overlay pointer-events-none absolute inset-x-0 h-0.5 translate-y-1/2 rounded-full"
        />
      )}
    </div>
  );
};
