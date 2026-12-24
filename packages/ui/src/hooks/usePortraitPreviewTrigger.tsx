import { createContext, type RefObject, use, useCallback, useEffect, useState } from 'react';
import { MESSAGE_CONTROLS_SELECTOR } from '../chat/message-control';

/** Long enough that sweeping across the chat does not download every portrait on the way. */
const ROW_HOVER_OPEN_DELAY_MS = 120;
const HOVER_CLOSE_GRACE_MS = 80;

export const PortraitPreviewRowContext = createContext<RefObject<HTMLElement | null> | null>(null);

// Native listeners, because React events also bubble up from portaled cards and menus.
const useMouseHover = (
  target: Element | RefObject<Element | null> | null,
  enabled: boolean,
): [boolean, (hovered: boolean) => void] => {
  const [hovered, setHovered] = useState(false);
  useEffect(() => {
    const element = target != null && 'current' in target ? target.current : target;
    if (!enabled || element == null) return;
    const handleEnter = (event: Event) => {
      if ((event as PointerEvent).pointerType === 'mouse') setHovered(true);
    };
    const handleLeave = (event: Event) => {
      if ((event as PointerEvent).pointerType === 'mouse') setHovered(false);
    };
    element.addEventListener('pointerenter', handleEnter);
    element.addEventListener('pointerleave', handleLeave);
    return () => {
      element.removeEventListener('pointerenter', handleEnter);
      element.removeEventListener('pointerleave', handleLeave);
      setHovered(false);
    };
  }, [enabled, target]);
  return [hovered, setHovered];
};

const useDelayedFlag = (active: boolean, onDelayMs: number, offDelayMs: number): boolean => {
  const [flag, setFlag] = useState(false);
  useEffect(() => {
    if (flag === active) return;
    const timer = window.setTimeout(() => setFlag(active), active ? onDelayMs : offDelayMs);
    return () => window.clearTimeout(timer);
  }, [active, flag, offDelayMs, onDelayMs]);
  return flag;
};

const useRowTap = (rowRef: RefObject<HTMLElement | null> | null, enabled: boolean) => {
  const [active, setActive] = useState(false);

  useEffect(() => {
    const row = rowRef?.current;
    if (!enabled || row == null) return;
    const handleClick = (event: MouseEvent) => {
      if (document.getSelection()?.toString()) return;
      if (
        event.target instanceof Element &&
        event.target.closest(`${MESSAGE_CONTROLS_SELECTOR}, .NameBox, a, button`)
      ) {
        return;
      }
      setActive((prev) => !prev);
    };
    row.addEventListener('click', handleClick);
    return () => row.removeEventListener('click', handleClick);
  }, [enabled, rowRef]);

  useEffect(() => {
    if (!active) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && rowRef?.current?.contains(event.target)) return;
      setActive(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [active, rowRef]);

  return [active, setActive] as const;
};

interface Options {
  nameElement: Element | null;
  isTouch: boolean;
  cardOpen: boolean;
}

export const usePortraitPreviewTrigger = ({ nameElement, isTouch, cardOpen }: Options) => {
  const rowRef = use(PortraitPreviewRowContext);
  const [rowHovered] = useMouseHover(rowRef, !isTouch);
  const [nameHovered, setNameHovered] = useMouseHover(nameElement, !isTouch);
  const [previewHovered, setPreviewHovered] = useState(false);
  const [touchActive, setTouchActive] = useRowTap(rowRef, isTouch);

  // Otherwise the preview would reappear by itself once the card closes.
  useEffect(() => {
    if (cardOpen) return;
    return () => {
      setNameHovered(false);
      setPreviewHovered(false);
      setTouchActive(false);
    };
  }, [cardOpen, setNameHovered, setTouchActive]);

  const hoverEnabled = !isTouch && !cardOpen;
  const nameOrPreviewHovered = hoverEnabled && (nameHovered || previewHovered);
  const previewOpen = useDelayedFlag(
    nameOrPreviewHovered || (hoverEnabled && rowHovered),
    ROW_HOVER_OPEN_DELAY_MS,
    HOVER_CLOSE_GRACE_MS,
  );
  const hoverExpanded = useDelayedFlag(nameOrPreviewHovered, 0, HOVER_CLOSE_GRACE_MS);
  const dismissTouch = useCallback(() => setTouchActive(false), [setTouchActive]);

  return {
    show: !cardOpen && (isTouch ? touchActive : previewOpen || nameOrPreviewHovered),
    expanded: isTouch || hoverExpanded,
    setPreviewHovered,
    touchActive,
    dismissTouch,
  };
};
