import { useCallback, useEffect, useRef } from 'react';

interface PointerSessionOrigin {
  x: number;
  y: number;
}

interface PointerDragDelta {
  dx: number;
  dy: number;
  dragged: boolean;
}

interface PointerSessionHandlers {
  pointerId?: number;
  origin?: PointerSessionOrigin;
  dragThreshold?: number;
  onDragStart?: (event: globalThis.PointerEvent, delta: PointerDragDelta) => void;
  onMove?: (event: globalThis.PointerEvent, delta: PointerDragDelta) => void;
  onTap?: (event: globalThis.PointerEvent) => void;
  onEnd?: (event: globalThis.PointerEvent, delta: PointerDragDelta) => void;
  onCleanup?: () => void;
}

const DEFAULT_DRAG_THRESHOLD = 6;

export const useWindowPointerSession = () => {
  const cleanupRef = useRef<(() => void) | null>(null);

  const stopSession = useCallback(() => {
    const cleanup = cleanupRef.current;
    if (cleanup) {
      cleanupRef.current = null;
      cleanup();
    }
  }, []);

  useEffect(() => stopSession, [stopSession]);

  const startSession = useCallback(
    ({
      pointerId,
      origin,
      dragThreshold,
      onDragStart,
      onMove,
      onTap,
      onEnd,
      onCleanup,
    }: PointerSessionHandlers) => {
      stopSession();

      const threshold = dragThreshold ?? (origin ? DEFAULT_DRAG_THRESHOLD : 0);
      let dragged = threshold <= 0;
      let cleaned = false;

      const isTrackedPointer = (event: globalThis.PointerEvent): boolean =>
        pointerId == null || event.pointerId === pointerId;

      const computeDelta = (event: globalThis.PointerEvent): PointerDragDelta => {
        const dx = origin ? event.clientX - origin.x : 0;
        const dy = origin ? event.clientY - origin.y : 0;
        return { dx, dy, dragged };
      };

      const handleMove = (event: globalThis.PointerEvent) => {
        if (!isTrackedPointer(event)) return;
        const delta = computeDelta(event);
        if (!dragged) {
          if (Math.hypot(delta.dx, delta.dy) < threshold) return;
          dragged = delta.dragged = true;
          onDragStart?.(event, delta);
        }
        onMove?.(event, delta);
      };

      const teardown = () => {
        if (cleaned) return;
        cleaned = true;
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        window.removeEventListener('pointercancel', handleCancel);
        if (cleanupRef.current === teardown) {
          cleanupRef.current = null;
        }
        onCleanup?.();
      };

      const handleUp = (event: globalThis.PointerEvent) => {
        if (!isTrackedPointer(event)) return;
        const delta = computeDelta(event);
        teardown();
        if (!delta.dragged) {
          onTap?.(event);
        }
        onEnd?.(event, delta);
      };

      const handleCancel = (event: globalThis.PointerEvent) => {
        if (!isTrackedPointer(event)) return;
        teardown();
      };

      cleanupRef.current = teardown;
      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
      window.addEventListener('pointercancel', handleCancel);
    },
    [stopSession],
  );

  return startSession;
};
