'use client';
import {
  autoUpdate,
  flip,
  FloatingPortal,
  offset,
  shift,
  useFloating,
  type Middleware,
  type Placement,
} from '@floating-ui/react';
import { getCachedPortraitFocalCrop } from '@boluo/utils/portrait-focal-crop';
import clsx from 'clsx';
import { type FC, useCallback, useEffect, useMemo, useState } from 'react';
import { useFloatingSetters } from '../hooks/useFloatingSetters';
import { type PortraitBlurLevel, PortraitCropImage } from './PortraitCropImage';

type PortraitBadgeStage = 'mini' | 'mid' | 'full';
type PortraitPreviewMode = 'desktop' | 'touch';

const PORTRAIT_MINI_PX = 15;
const PORTRAIT_EXPANDED_PX = 44;
const PORTRAIT_MID_FRAME_MS = 50;

const DESKTOP_TIP_OVERLAP_X = 10;
const DESKTOP_TIP_OVERLAP_Y = 4;
const TOUCH_VERTICAL_OVERLAP = 2;

type TipCorner = 'tl' | 'tr' | 'bl' | 'br';

const TIP_CORNER_CLASSES: Record<
  TipCorner,
  { align: string } & Record<PortraitBadgeStage, string>
> = {
  tl: {
    align: 'items-start justify-start',
    mini: 'rounded-full rounded-tl-[2px]',
    mid: 'rounded-full rounded-tl-[3px]',
    full: 'rounded-full rounded-tl-[4px]',
  },
  tr: {
    align: 'items-start justify-end',
    mini: 'rounded-full rounded-tr-[2px]',
    mid: 'rounded-full rounded-tr-[3px]',
    full: 'rounded-full rounded-tr-[4px]',
  },
  bl: {
    align: 'items-end justify-start',
    mini: 'rounded-full rounded-bl-[2px]',
    mid: 'rounded-full rounded-bl-[3px]',
    full: 'rounded-full rounded-bl-[4px]',
  },
  br: {
    align: 'items-end justify-end',
    mini: 'rounded-full rounded-br-[2px]',
    mid: 'rounded-full rounded-br-[3px]',
    full: 'rounded-full rounded-br-[4px]',
  },
};

const getTipCorner = (placement: Placement, mode: PortraitPreviewMode): TipCorner => {
  const isBelow = placement.startsWith('bottom');
  // Touch keeps the badge flush left, clear of the reorder handle and the message toolbar.
  if (mode === 'touch') return isBelow ? 'tl' : 'bl';
  return isBelow ? 'tr' : 'br';
};

const getFloatingMiddleware = (mode: PortraitPreviewMode): Middleware[] => [
  offset(
    mode === 'touch'
      ? { mainAxis: -TOUCH_VERTICAL_OVERLAP }
      : {
          mainAxis: -DESKTOP_TIP_OVERLAP_Y,
          crossAxis: DESKTOP_TIP_OVERLAP_X - PORTRAIT_EXPANDED_PX,
        },
  ),
  flip(),
  shift({ padding: mode === 'touch' ? 6 : 4 }),
];

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface PortraitCornerPreviewProps {
  anchorElement: Element | null;
  src: string;
  alt: string;
  buttonLabel: string;
  mode: PortraitPreviewMode;
  expanded: boolean;
  onActivate: () => void;
  onHoverChange?: (hovered: boolean) => void;
}

export const PortraitCornerPreview: FC<PortraitCornerPreviewProps> = ({
  anchorElement,
  src,
  alt,
  buttonLabel,
  mode,
  expanded,
  onActivate,
  onHoverChange,
}) => {
  const targetStage: PortraitBadgeStage = expanded ? 'full' : 'mini';
  const [visualStage, setVisualStage] = useState<PortraitBadgeStage>(() =>
    mode === 'touch' && !prefersReducedMotion() ? 'mid' : targetStage,
  );
  const [readySrc, setReadySrc] = useState<string | null>(() =>
    getCachedPortraitFocalCrop(src) != null ? src : null,
  );
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    if (visualStage === targetStage) return;
    const reducedMotion = prefersReducedMotion();
    const nextStage = reducedMotion || visualStage === 'mid' ? targetStage : 'mid';
    const delay = !reducedMotion && visualStage === 'mid' ? PORTRAIT_MID_FRAME_MS : 0;
    const timer = window.setTimeout(() => setVisualStage(nextStage), delay);
    return () => window.clearTimeout(timer);
  }, [targetStage, visualStage]);

  const middleware = useMemo(() => getFloatingMiddleware(mode), [mode]);

  const { refs, floatingStyles, placement } = useFloating({
    open: anchorElement != null,
    elements: { reference: anchorElement },
    placement: 'top-start',
    middleware,
    whileElementsMounted: autoUpdate,
  });
  const { setFloating } = useFloatingSetters(refs);

  const handleReady = useCallback(() => {
    setReadySrc(src);
  }, [src]);

  const handleError = useCallback(() => {
    setFailedSrc(src);
    onHoverChange?.(false);
  }, [onHoverChange, src]);

  if (anchorElement == null || failedSrc === src) return null;

  const midPx = Math.round((PORTRAIT_MINI_PX + PORTRAIT_EXPANDED_PX) / 2);
  const activePx =
    visualStage === 'full'
      ? PORTRAIT_EXPANDED_PX
      : visualStage === 'mid'
        ? midPx
        : PORTRAIT_MINI_PX;
  const cornerClasses = TIP_CORNER_CLASSES[getTipCorner(placement, mode)];
  const shapeClass = cornerClasses[visualStage];
  const blurLevel: PortraitBlurLevel =
    visualStage === 'full' ? 'none' : visualStage === 'mid' ? 'light' : 'strong';
  const isReady = readySrc === src;

  return (
    <FloatingPortal>
      <div
        ref={setFloating}
        style={{
          ...floatingStyles,
          width: PORTRAIT_EXPANDED_PX,
          height: PORTRAIT_EXPANDED_PX,
        }}
        className={clsx('z-message-preview pointer-events-none flex', cornerClasses.align)}
      >
        <button
          type="button"
          aria-label={buttonLabel}
          onPointerEnter={(event) => {
            if (mode === 'desktop' && event.pointerType === 'mouse') {
              onHoverChange?.(true);
            }
          }}
          onPointerLeave={(event) => {
            if (mode === 'desktop' && event.pointerType === 'mouse') {
              onHoverChange?.(false);
            }
          }}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onActivate();
          }}
          style={{ width: activePx, height: activePx }}
          className={clsx(
            'focus-visible:ring-border-focus pointer-events-auto block shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:outline-none',
            shapeClass,
            !isReady && 'invisible',
          )}
        >
          <PortraitCropImage
            src={src}
            alt={alt}
            blurLevel={blurLevel}
            className={clsx('h-full w-full shadow-md', shapeClass)}
            onReady={handleReady}
            onError={handleError}
          />
        </button>
      </div>
    </FloatingPortal>
  );
};
