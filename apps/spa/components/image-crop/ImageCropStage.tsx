/* eslint-disable @next/next/no-img-element */
import { useElementSize } from '@boluo/hooks/useElementSize';
import { Spinner } from '@boluo/ui/Spinner';
import clsx from 'clsx';
import {
  type Dispatch,
  type FC,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useIntl } from 'react-intl';
import {
  computeCropFrameSize,
  computeImageRenderLayout,
  type CropCamera,
  type ImageDimensions,
  panCropCamera,
  zoomCropCameraAtPoint,
} from './crop-math';

interface Props {
  src: string | null;
  aspect: number;
  camera: CropCamera;
  naturalSize: ImageDimensions | null;
  disabled: boolean;
  onCameraChange: Dispatch<SetStateAction<CropCamera>>;
  onImageLoad: (size: ImageDimensions) => void;
  onImageError: () => void;
}

const STAGE_INSET_PX = 16;
const WHEEL_PINCH_SENSITIVITY = 0.01;
const WHEEL_SCROLL_SENSITIVITY = 0.002;
const WHEEL_LINE_HEIGHT_PX = 16;
const KEYBOARD_PAN_STEP_PX = 12;
const KEYBOARD_PAN_LARGE_STEP_PX = 36;

const CHECKERBOARD_STYLE = {
  backgroundImage:
    'repeating-conic-gradient(color-mix(in srgb, var(--color-text-muted) 12%, transparent) 0% 25%, transparent 0% 50%)',
  backgroundSize: '16px 16px',
} as const;

export const ImageCropStage: FC<Props> = ({
  src,
  aspect,
  camera,
  naturalSize,
  disabled,
  onCameraChange,
  onImageLoad,
  onImageError,
}) => {
  const intl = useIntl();
  const stageRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    stageRef.current?.focus({ preventScroll: true });
  }, []);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const [isInteracting, setIsInteracting] = useState(false);

  const stageSize = useElementSize(stageRef);
  const frameSize = useMemo(
    () =>
      stageSize && stageSize.width > 0 && stageSize.height > 0
        ? computeCropFrameSize(stageSize.width, stageSize.height, aspect, STAGE_INSET_PX)
        : null,
    [aspect, stageSize],
  );

  const renderLayout = useMemo(() => {
    if (naturalSize == null || frameSize == null) return null;
    return computeImageRenderLayout(camera, naturalSize, aspect, frameSize);
  }, [aspect, camera, frameSize, naturalSize]);

  const frameWidth = frameSize?.width ?? 0;

  const isInteractive = !disabled && naturalSize != null && frameWidth > 0;

  const pan = (deltaX: number, deltaY: number) => {
    if (naturalSize == null) return;
    onCameraChange((prev) => panCropCamera(prev, naturalSize, aspect, frameWidth, deltaX, deltaY));
  };

  const zoomAround = useCallback(
    (factor: number, offsetFromCenterX: number, offsetFromCenterY: number) => {
      if (naturalSize == null) return;
      onCameraChange((prev) =>
        zoomCropCameraAtPoint(
          prev,
          naturalSize,
          aspect,
          frameWidth,
          prev.zoom * factor,
          offsetFromCenterX,
          offsetFromCenterY,
        ),
      );
    },
    [aspect, frameWidth, naturalSize, onCameraChange],
  );

  const handleWheel = useCallback(
    (event: WheelEvent) => {
      if (!isInteractive) return;
      event.preventDefault();
      const target = stageRef.current;
      if (target == null) return;
      const rect = target.getBoundingClientRect();
      const offsetX = event.clientX - rect.left - rect.width / 2;
      const offsetY = event.clientY - rect.top - rect.height / 2;
      const deltaY =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? event.deltaY * WHEEL_LINE_HEIGHT_PX
          : event.deltaY;
      const isTrackpadPinch = event.ctrlKey;
      const sensitivity = isTrackpadPinch ? WHEEL_PINCH_SENSITIVITY : WHEEL_SCROLL_SENSITIVITY;
      zoomAround(Math.exp(-deltaY * sensitivity), offsetX, offsetY);
    },
    [isInteractive, zoomAround],
  );

  useEffect(() => {
    const stage = stageRef.current;
    if (stage == null) return undefined;
    stage.addEventListener('wheel', handleWheel, { passive: false });
    return () => stage.removeEventListener('wheel', handleWheel);
  }, [handleWheel]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!isInteractive) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    setIsInteracting(true);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!isInteractive) return;
    const pointers = pointersRef.current;
    const prevPoint = pointers.get(event.pointerId);
    if (prevPoint == null) return;

    const nextPoint = { x: event.clientX, y: event.clientY };

    if (pointers.size === 1) {
      pointers.set(event.pointerId, nextPoint);
      pan(nextPoint.x - prevPoint.x, nextPoint.y - prevPoint.y);
      return;
    }

    const [first, second] = [...pointers.entries()];
    const [idA, oldA] = first!;
    const [idB, oldB] = second!;
    pointers.set(event.pointerId, nextPoint);
    if (event.pointerId !== idA && event.pointerId !== idB) return;

    const newA = idA === event.pointerId ? nextPoint : oldA;
    const newB = idB === event.pointerId ? nextPoint : oldB;

    const oldMidX = (oldA.x + oldB.x) / 2;
    const oldMidY = (oldA.y + oldB.y) / 2;
    const newMidX = (newA.x + newB.x) / 2;
    const newMidY = (newA.y + newB.y) / 2;
    const oldDist = Math.hypot(oldB.x - oldA.x, oldB.y - oldA.y);
    const newDist = Math.hypot(newB.x - newA.x, newB.y - newA.y);

    const rect = event.currentTarget.getBoundingClientRect();
    const focalOffsetX = newMidX - rect.left - rect.width / 2;
    const focalOffsetY = newMidY - rect.top - rect.height / 2;
    pan(newMidX - oldMidX, newMidY - oldMidY);
    if (oldDist > 0 && newDist > 0) zoomAround(newDist / oldDist, focalOffsetX, focalOffsetY);
  };

  const releasePointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size === 0) {
      setIsInteracting(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!isInteractive) return;
    const isBrowserShortcut = event.ctrlKey || event.metaKey || event.altKey;
    if (isBrowserShortcut) return;
    const step = event.shiftKey ? KEYBOARD_PAN_LARGE_STEP_PX : KEYBOARD_PAN_STEP_PX;
    switch (event.key) {
      case 'ArrowLeft':
        pan(step, 0);
        break;
      case 'ArrowRight':
        pan(-step, 0);
        break;
      case 'ArrowUp':
        pan(0, step);
        break;
      case 'ArrowDown':
        pan(0, -step);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    <div
      ref={stageRef}
      tabIndex={0}
      role="application"
      aria-label={intl.formatMessage({
        defaultMessage:
          'Image crop area. Drag to move, scroll or pinch to zoom, or use arrow keys to move.',
      })}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={releasePointer}
      onPointerCancel={releasePointer}
      onLostPointerCapture={releasePointer}
      onKeyDown={handleKeyDown}
      style={CHECKERBOARD_STYLE}
      className={clsx(
        'bg-pane-canvas border-border-default focus-visible:ring-border-focus relative min-h-40 w-full shrink basis-[28rem] touch-none overflow-hidden rounded-md border select-none focus-visible:ring-2 focus-visible:outline-none',
        naturalSize != null && !disabled
          ? isInteracting
            ? 'cursor-grabbing'
            : 'cursor-grab'
          : 'cursor-default',
      )}
    >
      {src != null && (
        <img
          src={src}
          alt=""
          draggable={false}
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            if (naturalWidth > 0 && naturalHeight > 0) {
              onImageLoad({ width: naturalWidth, height: naturalHeight });
            } else {
              onImageError();
            }
          }}
          onError={onImageError}
          style={
            renderLayout != null
              ? {
                  width: renderLayout.unrotatedWidthPx,
                  height: renderLayout.unrotatedHeightPx,
                  transform: `translate(calc(-50% + ${renderLayout.centerOffsetXPx}px), calc(-50% + ${renderLayout.centerOffsetYPx}px)) rotate(${renderLayout.clockwiseDegrees}deg)`,
                }
              : undefined
          }
          className={clsx(
            'pointer-events-none absolute top-1/2 left-1/2 max-h-none max-w-none origin-center',
            renderLayout == null && 'invisible',
          )}
        />
      )}

      {frameSize != null && naturalSize != null && (
        <div
          aria-hidden
          style={{
            width: frameSize.width,
            height: frameSize.height,
            boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.52)',
          }}
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-md border border-white/85"
        >
          <div
            className={clsx(
              'absolute inset-0 transition-opacity duration-150',
              isInteracting ? 'opacity-100' : 'opacity-0',
            )}
          >
            <div className="absolute inset-y-0 left-1/3 w-px bg-white/45 shadow-[0_0_1px_rgba(0,0,0,0.45)]" />
            <div className="absolute inset-y-0 left-2/3 w-px bg-white/45 shadow-[0_0_1px_rgba(0,0,0,0.45)]" />
            <div className="absolute inset-x-0 top-1/3 h-px bg-white/45 shadow-[0_0_1px_rgba(0,0,0,0.45)]" />
            <div className="absolute inset-x-0 top-2/3 h-px bg-white/45 shadow-[0_0_1px_rgba(0,0,0,0.45)]" />
          </div>
        </div>
      )}

      {naturalSize == null && (
        <div className="absolute inset-0 flex items-center justify-center">
          <Spinner />
        </div>
      )}
    </div>
  );
};
