import { useCallback, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { type ChatRowMotion, createChatRowMotion } from './chatRowMotion';

/*
 * Bottom following for the chat list.
 *
 * Modes:
 * - following: size changes pin the list to the bottom.
 * - detached: the reader's position is left alone; the bottom button is offered.
 * - navigating: a jump to a message is in progress; nothing is adjusted.
 *
 * Reaching the bottom follows. An upward wheel, swipe or scroll key detaches at once, so pinning
 * cannot undo it before its first scroll event. Other upward scrolls detach only while a pointer
 * is pressed in the list, or shortly after a scrollbar press or after focus scrolled the list:
 * without input, an upward scroll may be the browser clamping the position while the content is
 * briefly shorter.
 */

const BOTTOM_TOLERANCE = 1;
const SHOW_BOTTOM_BUTTON_DELAY = 2000;
// How long after an input scrolls count as the reader's.
const INPUT_WINDOW = 300;
// Set by `PreviewBox` on the current user's own preview.
const SELF_PREVIEW_SELECTOR = '[data-self]';
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', ' ']);
const UPWARD_KEYS = new Set(['ArrowUp', 'PageUp', 'Home']);

export type FollowMode = 'following' | 'detached' | 'navigating';

export interface BottomFollowScroller extends EventTarget {
  scrollTop: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
  readonly firstElementChild: Element | null;
  scrollTo: (options: ScrollToOptions) => void;
  getBoundingClientRect: () => { readonly top: number };
  querySelector: (selectors: string) => Element | null;
}

export interface BottomFollowEnv {
  setTimeout: (handler: () => void, delay: number) => number;
  clearTimeout: (id: number | undefined) => void;
  requestAnimationFrame: (callback: FrameRequestCallback) => number;
  cancelAnimationFrame: (id: number) => void;
  createResizeObserver: (
    callback: ResizeObserverCallback,
  ) => Pick<ResizeObserver, 'observe' | 'disconnect'>;
  addWindowListener: (
    type: string,
    listener: (event: Event) => void,
    options: AddEventListenerOptions,
  ) => void;
}

export interface BottomFollowControllerOptions {
  initialNavigating: boolean;
  initialDragging: boolean;
  onShowButtonChange: (show: boolean) => void;
  /** Called when the reader scrolls or returns to the bottom, which ends any navigation. */
  onCancelNavigation?: () => void;
  isComposeFocused?: () => boolean;
  rowMotion?: ChatRowMotion;
  env?: BottomFollowEnv;
}

export interface BottomFollowController {
  setNavigating: (navigating: boolean) => void;
  setDragging: (dragging: boolean) => void;
  goBottom: () => void;
  dispose: () => void;
}

const defaultEnv = (): BottomFollowEnv => ({
  setTimeout: (handler, delay) => window.setTimeout(handler, delay),
  clearTimeout: (id) => window.clearTimeout(id),
  requestAnimationFrame: (callback) => window.requestAnimationFrame(callback),
  cancelAnimationFrame: (id) => window.cancelAnimationFrame(id),
  createResizeObserver: (callback) => new ResizeObserver(callback),
  addWindowListener: (type, listener, options) => window.addEventListener(type, listener, options),
});

const scrollLimit = (scroller: BottomFollowScroller) =>
  Math.max(0, scroller.scrollHeight - scroller.clientHeight);

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (target == null || typeof target !== 'object') return false;
  const element = target as {
    tagName?: string;
    isContentEditable?: boolean;
    closest?: (selector: string) => unknown;
  };
  if (element.isContentEditable) return true;
  const tag = element.tagName?.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return (
    element.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""]') !=
    null
  );
};

const isButtonTarget = (target: EventTarget | null): boolean => {
  const element = target as { closest?: (selector: string) => unknown } | null;
  return element?.closest?.('button, [role="button"], summary') != null;
};

export interface ScrollSample {
  mode: FollowMode;
  top: number;
  /** Position at the previous scroll event. */
  previousTop: number;
  limit: number;
  /** Whether the largest possible position changed since the previous scroll event. */
  layoutChanged: boolean;
  /** Whether the scroll follows user input, see `INPUT_WINDOW`. */
  byInput: boolean;
}

export type ScrollClass = 'follow' | 'detach' | 'none';

export const classifyScroll = ({
  mode,
  top,
  previousTop,
  limit,
  layoutChanged,
  byInput,
}: ScrollSample): ScrollClass => {
  // A jump to a message scrolls by itself; only scroll input ends it.
  if (mode === 'navigating') return 'none';
  if (limit - top <= BOTTOM_TOLERANCE) {
    // Moving down onto the bottom or clamped there by a layout change. Not the first step of a
    // smooth upward scroll, which can still be within the tolerance.
    return top > previousTop || layoutChanged ? 'follow' : 'none';
  }
  // During a layout change, an upward scroll may be the browser clamping the position, e.g. while
  // a preview is replaced by its message.
  return top < previousTop && byInput && !layoutChanged ? 'detach' : 'none';
};

/**
 * Keeps the own preview fully visible when it or the viewport resized while it was partly visible.
 * Only size changes trigger it, so the reader can still scroll the preview out of view.
 */
const createSelfPreviewKeeper = (scroller: BottomFollowScroller) => {
  let preview: { element: Element; height: number } | undefined;
  let clientHeight = scroller.clientHeight;

  // Always called on resize to keep tracked sizes current; only scrolls when enabled.
  return (enabled: boolean, scrollTo: (top: number) => void) => {
    const previous = preview;
    const previousClientHeight = clientHeight;
    clientHeight = scroller.clientHeight;
    const element = scroller.querySelector(SELF_PREVIEW_SELECTOR);
    const rect = element?.getBoundingClientRect();
    preview = element && rect ? { element, height: rect.height } : undefined;
    if (!enabled || !element || !rect || previous?.element !== element) return;
    const sizeChanged =
      Math.round(rect.height) !== Math.round(previous.height) ||
      Math.round(clientHeight) !== Math.round(previousClientHeight);
    if (!sizeChanged) return;
    const viewTop = scroller.getBoundingClientRect().top;
    const viewBottom = viewTop + clientHeight;
    // Judged by the larger sizes, as a shrinking preview or viewport may have just hidden it.
    const visible =
      rect.top + Math.max(rect.height, previous.height) > viewTop &&
      rect.top < viewTop + Math.max(clientHeight, previousClientHeight);
    if (!visible) return;
    let delta = 0;
    const tall = rect.height > clientHeight;
    // A preview taller than the viewport is aligned by its end, where typing happens, also when
    // it shrank past the top edge.
    if (
      rect.bottom - viewBottom > BOTTOM_TOLERANCE ||
      (tall && rect.bottom - viewTop < BOTTOM_TOLERANCE)
    ) {
      delta = rect.bottom - viewBottom;
    } else if (viewTop - rect.top > BOTTOM_TOLERANCE && !tall) {
      delta = rect.top - viewTop;
    }
    if (delta !== 0) scrollTo(scroller.scrollTop + delta);
  };
};

export const createBottomFollowController = (
  scroller: BottomFollowScroller,
  options: BottomFollowControllerOptions,
): BottomFollowController => {
  const env = options.env ?? defaultEnv();
  const keepSelfPreview = createSelfPreviewKeeper(scroller);
  let mode: FollowMode = options.initialNavigating ? 'navigating' : 'following';
  let dragging = options.initialDragging;
  let frame: number | undefined;
  let buttonTimer: number | undefined;
  let offerBottom = false;
  let buttonShown = false;
  // Both as of the previous scroll event, never updated elsewhere: an update may observe the next
  // position of a smooth scroll, or a layout change, before the scroll event reporting it.
  let lastEventTop = scroller.scrollTop;
  let lastLimit = scrollLimit(scroller);
  let touchY: number | undefined;
  let inputTimer: number | undefined;
  let pressedArea: 'scrollbar' | 'content' | undefined;
  // Whether the next frame update may pin: the last scroll was not the reader's.
  let pinOnFrame = false;
  // A dropped row is already shown in its new place, before the list is reordered to match.
  let dropping = false;

  const setMode = (next: FollowMode) => {
    mode = next;
    if (next !== 'following') options.rowMotion?.sync(false);
  };

  const setButtonVisible = (visible: boolean) => {
    if (buttonShown === visible) return;
    buttonShown = visible;
    options.onShowButtonChange(visible);
  };

  const syncButton = () => {
    const show =
      mode === 'detached' && scrollLimit(scroller) - scroller.scrollTop > BOTTOM_TOLERANCE;
    if (show === offerBottom) return;
    offerBottom = show;
    env.clearTimeout(buttonTimer);
    buttonTimer = undefined;
    if (show) {
      buttonTimer = env.setTimeout(() => {
        buttonTimer = undefined;
        setButtonVisible(true);
      }, SHOW_BOTTOM_BUTTON_DELAY);
    } else {
      setButtonVisible(false);
    }
  };

  const scrollOwn = (top: number) => {
    if (!dragging) scroller.scrollTo({ top, behavior: 'instant' });
  };

  // Not pinning after the reader's scrolls lets a smooth upward scroll leave the bottom tolerance.
  const update = (pin: boolean) => {
    if (mode === 'following' && pin && scroller.clientHeight > 0) {
      const limit = scrollLimit(scroller);
      if (limit - scroller.scrollTop > BOTTOM_TOLERANCE) scrollOwn(limit);
    }
    options.rowMotion?.sync(
      mode === 'following' && !dragging && !dropping && scroller.clientHeight > 0,
    );
    syncButton();
  };

  const handleResize = () => {
    // Content that shrinks to a position already at the bottom reports no scroll event.
    if (
      mode === 'detached' &&
      scroller.clientHeight > 0 &&
      lastLimit - scrollLimit(scroller) > BOTTOM_TOLERANCE
    ) {
      setMode(modeAtPosition());
    }
    const keep =
      mode === 'detached' && scroller.clientHeight > 0 && (options.isComposeFocused?.() ?? false);
    keepSelfPreview(keep, scrollOwn);
    update(true);
  };

  const scheduleUpdate = () => {
    frame ??= env.requestAnimationFrame(() => {
      frame = undefined;
      const pin = pinOnFrame;
      pinOnFrame = false;
      dropping = false;
      update(pin);
    });
  };

  const modeAtPosition = (): FollowMode =>
    scrollLimit(scroller) - scroller.scrollTop <= BOTTOM_TOLERANCE ? 'following' : 'detached';

  const interruptNavigation = () => {
    if (mode !== 'navigating') return;
    setMode(modeAtPosition());
    options.onCancelNavigation?.();
  };

  const goBottom = () => {
    options.onCancelNavigation?.();
    setMode('following');
    update(true);
  };

  const markInput = () => {
    env.clearTimeout(inputTimer);
    inputTimer = env.setTimeout(() => {
      inputTimer = undefined;
    }, INPUT_WINDOW);
  };

  const handleScroll = () => {
    const top = scroller.scrollTop;
    const byInput = pressedArea !== undefined || inputTimer !== undefined;
    const limit = scrollLimit(scroller);
    const layoutChanged = Math.abs(limit - lastLimit) > BOTTOM_TOLERANCE;
    const result = classifyScroll({
      mode,
      top,
      previousTop: lastEventTop,
      limit,
      layoutChanged,
      byInput,
    });
    // A scroll without input, by script or a clamp, can leave a following list off the bottom
    // with no resize left to report it.
    pinOnFrame = !byInput;
    lastEventTop = top;
    lastLimit = limit;
    if (result === 'detach') setMode('detached');
    else if (result === 'follow') setMode('following');
    scheduleUpdate();
  };

  const detachUpward = () => {
    // The browser may have scrolled to the top before it reports the input.
    const canScrollUp = scroller.scrollTop > 0 || lastEventTop > 0;
    if (mode === 'following' && canScrollUp) {
      setMode('detached');
      scheduleUpdate();
    }
  };

  const handleWheel = (event: Event) => {
    const wheel = event as WheelEvent;
    if (wheel.ctrlKey || Math.abs(wheel.deltaY) <= Math.abs(wheel.deltaX)) return;
    interruptNavigation();
    if (wheel.deltaY < 0) detachUpward();
  };

  const handleKey = (event: Event) => {
    const key = event as KeyboardEvent;
    if (key.defaultPrevented || isEditableTarget(key.target)) return;
    if (key.key === 'End') {
      key.preventDefault();
      goBottom();
    } else if (SCROLL_KEYS.has(key.key)) {
      interruptNavigation();
      // Space on a button activates it instead of scrolling.
      const upwardSpace = key.key === ' ' && key.shiftKey && !isButtonTarget(key.target);
      if (UPWARD_KEYS.has(key.key) || upwardSpace) detachUpward();
    }
  };

  const handleTouchStart = (event: Event) => {
    const touch = event as TouchEvent;
    touchY = touch.touches.length === 1 ? touch.touches[0]?.clientY : undefined;
  };

  const handleTouchMove = (event: Event) => {
    const touch = event as TouchEvent;
    const y = touch.touches.length === 1 ? touch.touches[0]?.clientY : undefined;
    if (y == null || touchY == null || Math.abs(y - touchY) <= 4) return;
    interruptNavigation();
    // A finger moving down scrolls the list up.
    if (y > touchY) detachUpward();
    touchY = y;
  };

  const handlePointerDown = (event: Event) => {
    // The native scrollbar belongs to the scroller itself, outside its viewport element.
    pressedArea = (event as PointerEvent).target === scroller ? 'scrollbar' : 'content';
    if (pressedArea === 'scrollbar') interruptNavigation();
  };

  const releasePointer = () => {
    if (pressedArea === 'scrollbar') markInput();
    pressedArea = undefined;
  };

  const handlePointerMove = (event: Event) => {
    // In case the release went unreported, e.g. after a scrollbar drag.
    if ((event as PointerEvent).buttons === 0) releasePointer();
  };

  const handleFocusIn = (event: Event) => {
    if (Math.abs(scroller.scrollTop - lastEventTop) > BOTTOM_TOLERANCE) {
      markInput();
      return;
    }
    // WebKit can report focus before scrolling the target into view.
    const target = event.target as Element | null;
    const rect = target?.getBoundingClientRect?.();
    if (rect && rect.top < scroller.getBoundingClientRect().top - BOTTOM_TOLERANCE) {
      markInput();
    }
  };

  const listeners = new AbortController();
  const passiveOptions = { passive: true, signal: listeners.signal };
  scroller.addEventListener('scroll', handleScroll, passiveOptions);
  scroller.addEventListener('wheel', handleWheel, passiveOptions);
  scroller.addEventListener('keydown', handleKey, { signal: listeners.signal });
  scroller.addEventListener('touchstart', handleTouchStart, passiveOptions);
  scroller.addEventListener('touchmove', handleTouchMove, passiveOptions);
  scroller.addEventListener('pointerdown', handlePointerDown, passiveOptions);
  scroller.addEventListener('focusin', handleFocusIn, passiveOptions);
  // The pointer may be released outside the list.
  env.addWindowListener('pointerup', releasePointer, passiveOptions);
  env.addWindowListener('pointercancel', releasePointer, passiveOptions);
  env.addWindowListener('pointermove', handlePointerMove, passiveOptions);

  // Notified after layout and before paint, so pinning here paints no frame off the bottom.
  const observer = env.createResizeObserver(handleResize);
  observer.observe(scroller as unknown as Element);
  // Virtuoso's viewport children (Header and List, see `ListRoot` in the fork), with border-box so
  // that virtualized padding changes count as well as item reflows.
  const viewport = scroller.firstElementChild;
  if (viewport) {
    for (const child of Array.from(viewport.children)) {
      observer.observe(child, { box: 'border-box' });
    }
  }

  handleResize();

  return {
    setNavigating: (navigating: boolean) => {
      if (navigating === (mode === 'navigating')) return;
      // A jump that ends at the bottom follows again.
      setMode(navigating ? 'navigating' : modeAtPosition());
      scheduleUpdate();
    },
    setDragging: (nextDragging: boolean) => {
      if (dragging === nextDragging) return;
      dragging = nextDragging;
      dropping = !dragging;
      update(!dragging);
      if (dropping) scheduleUpdate();
    },
    goBottom,
    dispose: () => {
      listeners.abort();
      options.rowMotion?.dispose();
      observer.disconnect();
      env.clearTimeout(buttonTimer);
      env.clearTimeout(inputTimer);
      if (frame !== undefined) env.cancelAnimationFrame(frame);
      setButtonVisible(false);
    },
  };
};

interface UseChatBottomFollowOptions {
  scroller: HTMLDivElement | null;
  navigating: boolean;
  dragging: boolean;
  onCancelNavigation?: () => void;
  isComposeFocused?: () => boolean;
}

interface UseChatBottomFollowReturn {
  showButton: boolean;
  goBottom: () => void;
}

export const useChatBottomFollow = ({
  scroller,
  navigating,
  dragging,
  onCancelNavigation,
  isComposeFocused,
}: UseChatBottomFollowOptions): UseChatBottomFollowReturn => {
  const [showButton, setShowButton] = useState(false);
  const controllerRef = useRef<BottomFollowController | null>(null);
  const isNavigating = useEffectEvent(() => navigating);
  const isDragging = useEffectEvent(() => dragging);
  const cancelNavigation = useEffectEvent(() => onCancelNavigation?.());
  const composeFocused = useEffectEvent(() => isComposeFocused?.() ?? false);

  useLayoutEffect(() => {
    controllerRef.current?.setNavigating(navigating);
    controllerRef.current?.setDragging(dragging);
  }, [navigating, dragging]);

  useLayoutEffect(() => {
    if (!scroller) return;
    const controller = createBottomFollowController(scroller, {
      initialNavigating: isNavigating(),
      initialDragging: isDragging(),
      onShowButtonChange: setShowButton,
      onCancelNavigation: cancelNavigation,
      isComposeFocused: composeFocused,
      rowMotion: createChatRowMotion(scroller),
    });
    controllerRef.current = controller;
    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, [scroller]);

  const goBottom = useCallback(() => {
    controllerRef.current?.goBottom();
  }, []);

  return { showButton: showButton && scroller !== null && !navigating, goBottom };
};
