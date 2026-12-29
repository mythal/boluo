import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyScroll,
  createBottomFollowController,
  type BottomFollowEnv,
  type BottomFollowScroller,
  type ScrollClass,
  type ScrollSample,
} from './useChatBottomFollow';

interface ListenerEntry {
  listener: EventListenerOrEventListenerObject;
  signal?: AbortSignal | undefined;
}

/** A draft in content coordinates. */
interface Draft {
  top: number;
  height: number;
}

const createHarness = (initial?: {
  scrollHeight?: number;
  clientHeight?: number;
  scrollTop?: number;
  initialNavigating?: boolean;
  draft?: Draft;
  composeFocused?: boolean;
}) => {
  const scrollerListeners = new Map<string, Set<ListenerEntry>>();
  const windowListeners = new Map<string, Set<ListenerEntry>>();
  const observed: Array<{ target: Element; options: ResizeObserverOptions | undefined }> = [];
  let resizeCallback: ResizeObserverCallback | null = null;
  let observerDisconnected = false;

  const headerEl = { tagName: 'DIV' } as unknown as Element;
  const listEl = { tagName: 'DIV' } as unknown as Element;
  const viewportEl = { children: [headerEl, listEl] } as unknown as Element;

  let scrollHeight = initial?.scrollHeight ?? 1000;
  let clientHeight = initial?.clientHeight ?? 400;
  let scrollTop = initial?.scrollTop ?? 600;
  let draft: Draft | null = initial?.draft ?? null;
  let composeFocused = initial?.composeFocused ?? true;
  // Like browsers, a scroll made by script reports its scroll event before the next frame.
  let pendingScrollEvent = false;

  // The scroller's top edge is at 0, so an element's rect top is its content top minus scrollTop.
  const draftElement = {
    getBoundingClientRect: () => {
      const current = draft ?? { top: 0, height: 0 };
      const top = current.top - scrollTop;
      return { top, bottom: top + current.height, height: current.height };
    },
  } as unknown as Element;

  const addEntry = (
    map: Map<string, Set<ListenerEntry>>,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ) => {
    if (!listener) return;
    const signal = typeof options === 'object' ? options?.signal : undefined;
    if (signal?.aborted) return;
    let set = map.get(type);
    if (!set) {
      set = new Set();
      map.set(type, set);
    }
    const entry: ListenerEntry = { listener, signal };
    set.add(entry);
    signal?.addEventListener('abort', () => {
      set.delete(entry);
    });
  };

  const dispatch = (
    map: Map<string, Set<ListenerEntry>>,
    type: string,
    event: Record<string, unknown> = {},
  ) => {
    const set = map.get(type);
    if (!set) return;
    for (const { listener } of Array.from(set)) {
      if (typeof listener === 'function') {
        listener(event as unknown as Event);
      } else {
        listener.handleEvent(event as unknown as Event);
      }
    }
  };

  const clampTop = (value: number) =>
    Math.max(0, Math.min(value, Math.max(0, scrollHeight - clientHeight)));

  const scroller: BottomFollowScroller = {
    get scrollTop() {
      return scrollTop;
    },
    set scrollTop(value: number) {
      scrollTop = clampTop(value);
    },
    get scrollHeight() {
      return scrollHeight;
    },
    get clientHeight() {
      return clientHeight;
    },
    firstElementChild: viewportEl,
    getBoundingClientRect: () => ({ top: 0 }),
    querySelector: () => (draft ? draftElement : null),
    scrollTo: ({ top }) => {
      if (top == null) return;
      const next = clampTop(top);
      if (next !== scrollTop) pendingScrollEvent = true;
      scrollTop = next;
    },
    addEventListener: (type, listener, options) => {
      addEntry(scrollerListeners, type, listener, options);
    },
    removeEventListener: () => {},
    dispatchEvent: () => true,
  };

  let now = 0;
  let nextTimerId = 1;
  const timers = new Map<number, { due: number; handler: () => void }>();
  let nextFrameId = 1;
  const frames = new Map<number, FrameRequestCallback>();

  const env: BottomFollowEnv = {
    setTimeout: (handler, delay) => {
      const id = nextTimerId++;
      timers.set(id, { due: now + delay, handler });
      return id;
    },
    clearTimeout: (id) => {
      if (id != null) timers.delete(id);
    },
    requestAnimationFrame: (callback) => {
      const id = nextFrameId++;
      frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame: (id) => {
      frames.delete(id);
    },
    createResizeObserver: (callback) => {
      resizeCallback = callback;
      return {
        observe: (target, options) => {
          observed.push({ target, options });
        },
        disconnect: () => {
          observerDisconnected = true;
        },
      };
    },
    addWindowListener: (type, listener, options) => {
      addEntry(windowListeners, type, listener, options);
    },
  };

  const buttonStates: boolean[] = [];
  const rowMotionSyncs: boolean[] = [];
  let cancelNavigationCalls = 0;
  const controller = createBottomFollowController(scroller, {
    initialNavigating: initial?.initialNavigating ?? false,
    initialDragging: false,
    onShowButtonChange: (show) => buttonStates.push(show),
    onCancelNavigation: () => {
      cancelNavigationCalls += 1;
    },
    isComposeFocused: () => composeFocused,
    rowMotion: { sync: (enabled) => rowMotionSyncs.push(enabled), dispose: () => {} },
    env,
  });

  const flushFrames = () => {
    while (pendingScrollEvent || frames.size > 0) {
      if (pendingScrollEvent) {
        pendingScrollEvent = false;
        dispatch(scrollerListeners, 'scroll');
      }
      const batch = Array.from(frames.values());
      frames.clear();
      for (const cb of batch) {
        cb(now);
      }
    }
  };

  const advanceTime = (ms: number) => {
    const target = now + ms;
    while (true) {
      let next: [number, { due: number; handler: () => void }] | undefined;
      for (const entry of timers.entries()) {
        if (entry[1].due <= target && (!next || entry[1].due < next[1].due)) {
          next = entry;
        }
      }
      if (!next) break;
      const [id, timer] = next;
      timers.delete(id);
      now = timer.due;
      timer.handler();
      flushFrames();
    }
    now = target;
  };

  /** Delivers a resize notification without running the next frame. */
  const notifyResize = () => {
    resizeCallback?.([], {} as ResizeObserver);
  };

  const triggerResize = () => {
    notifyResize();
    flushFrames();
  };

  const setMetrics = (next: { scrollHeight?: number; clientHeight?: number }) => {
    if (next.scrollHeight != null) scrollHeight = next.scrollHeight;
    if (next.clientHeight != null) clientHeight = next.clientHeight;
    const limit = Math.max(0, scrollHeight - clientHeight);
    if (scrollTop > limit) {
      // The browser clamps the position during layout and reports it with the next frame, after
      // the resize notification.
      scrollTop = limit;
      pendingScrollEvent = true;
    }
  };

  const resizeDraft = (height: number) => {
    if (!draft) throw new Error('No draft');
    const growth = height - draft.height;
    draft = { ...draft, height };
    setMetrics({ scrollHeight: scrollHeight + growth });
    triggerResize();
  };

  const emitScroller = (type: string, event: Record<string, unknown> = {}) =>
    dispatch(scrollerListeners, type, event);

  const emitWindow = (type: string, event: Record<string, unknown> = {}) =>
    dispatch(windowListeners, type, event);

  /** Moves focus into the list, which the browser scrolls to `top` before reporting the focus. */
  const focusScrollingTo = (top: number) => {
    scroller.scrollTop = top;
    emitScroller('focusin');
  };

  /** A scroll that does not come from the controller, without any input event. */
  const externalScrollTo = (top: number) => {
    scroller.scrollTop = top;
    emitScroller('scroll');
    flushFrames();
  };

  const wheelUpTo = (top: number) => {
    emitScroller('wheel', { deltaX: 0, deltaY: -100, ctrlKey: false });
    externalScrollTo(top);
  };

  return {
    scroller,
    controller,
    observed,
    headerEl,
    listEl,
    buttonStates,
    rowMotionSyncs,
    get cancelNavigationCalls() {
      return cancelNavigationCalls;
    },
    get observerDisconnected() {
      return observerDisconnected;
    },
    get activeListenerCount() {
      let count = 0;
      for (const set of scrollerListeners.values()) count += set.size;
      for (const set of windowListeners.values()) count += set.size;
      return count;
    },
    get activeTimerCount() {
      return timers.size;
    },
    get activeFrameCount() {
      return frames.size;
    },
    set composeFocused(focused: boolean) {
      composeFocused = focused;
    },
    /** How far the draft extends past the bottom of the viewport. */
    get draftOverflow() {
      if (!draft) throw new Error('No draft');
      return draft.top + draft.height - scrollTop - clientHeight;
    },
    flushFrames,
    advanceTime,
    notifyResize,
    triggerResize,
    setMetrics,
    resizeDraft,
    emitScroller,
    emitWindow,
    focusScrollingTo,
    externalScrollTo,
    wheelUpTo,
  };
};

const sample = (overrides: Partial<ScrollSample>): ScrollSample => ({
  mode: 'following',
  top: 600,
  previousTop: 600,
  limit: 600,
  layoutChanged: false,
  byInput: false,
  ...overrides,
});

test('classifyScroll', async (t) => {
  const cases: Array<[string, Partial<ScrollSample>, ScrollClass]> = [
    ['ignores any scroll while navigating', { mode: 'navigating', top: 100 }, 'none'],
    ['follows when moving down onto the bottom', { top: 600, previousTop: 500 }, 'follow'],
    [
      'follows when a layout change clamps onto the bottom',
      { top: 500, previousTop: 600, limit: 500, layoutChanged: true },
      'follow',
    ],
    [
      'stays when the first smooth upward step is within the tolerance',
      { top: 599, previousTop: 600 },
      'none',
    ],
    ['detaches on an upward scroll after input', { top: 300, byInput: true }, 'detach'],
    [
      'ignores an upward scroll without input, e.g. a clamp while the content is briefly shorter',
      { top: 300 },
      'none',
    ],
    [
      'ignores an upward scroll during a layout change, e.g. a clamp before regrowing',
      { top: 540, previousTop: 660, limit: 588, layoutChanged: true, byInput: true },
      'none',
    ],
    ['ignores a downward scroll above the bottom', { top: 400, previousTop: 300 }, 'none'],
  ];
  for (const [name, overrides, expected] of cases) {
    await t.test(name, () => {
      assert.equal(classifyScroll(sample(overrides)), expected);
    });
  }
});

test('observes scroller and viewport children with border-box and follows height changes', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 0 });

  assert.equal(h.scroller.scrollTop, 600);
  assert.deepEqual(
    h.observed.map(({ target, options }) => ({ target, box: options?.box })),
    [
      { target: h.scroller as unknown as Element, box: undefined },
      { target: h.headerEl, box: 'border-box' },
      { target: h.listEl, box: 'border-box' },
    ],
  );

  h.setMetrics({ scrollHeight: 1300 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 900);

  h.setMetrics({ clientHeight: 300 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 1000);
});

test('stays in follow mode when the browser clamps the position after content shrinks', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  h.setMetrics({ scrollHeight: 900 });
  h.flushFrames();
  assert.equal(h.scroller.scrollTop, 500);

  h.setMetrics({ scrollHeight: 1100 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 700);
});

test('pauses bottom following through a resize and resumes when the drag ends', () => {
  const h = createHarness();
  h.controller.setDragging(true);
  h.setMetrics({ scrollHeight: 1200 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 600);

  h.controller.setDragging(false);
  assert.equal(h.scroller.scrollTop, 800);
});

test('detaches on upward wheel, delays GoBottomButton, and resumes on goBottom', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  h.wheelUpTo(420);

  h.setMetrics({ scrollHeight: 1200 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 420);

  h.advanceTime(1999);
  assert.deepEqual(h.buttonStates, []);
  h.advanceTime(1);
  assert.deepEqual(h.buttonStates, [true]);

  h.controller.goBottom();
  assert.equal(h.scroller.scrollTop, 800);
  assert.equal(h.cancelNavigationCalls, 1);
  assert.deepEqual(h.buttonStates, [true, false]);

  h.setMetrics({ scrollHeight: 1400 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 1000);
});

test('resumes following on downward scroll to bottom even when scrollHeight grows concurrently', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();
  h.wheelUpTo(400);

  // Scroll back down while another player grows a draft at the same time
  h.emitScroller('wheel', { deltaX: 0, deltaY: 300, ctrlKey: false });
  h.setMetrics({ scrollHeight: 1080 });
  h.externalScrollTo(680);

  h.setMetrics({ scrollHeight: 1250 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 850);
});

test('resumes following when a taller viewport clamps a detached reader to the bottom', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();
  h.wheelUpTo(550);

  // The viewport grows, so the position is clamped from 550 to the new limit 500
  h.setMetrics({ clientHeight: 500 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 500);

  h.setMetrics({ scrollHeight: 1200 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 700);
});

test('resumes following when a detached list at its top shrinks to fit the viewport', () => {
  const h = createHarness({ scrollHeight: 500, clientHeight: 400, scrollTop: 100 });
  h.wheelUpTo(0);

  // Hiding the empty own preview. The position stays 0, so there is no scroll event.
  h.setMetrics({ scrollHeight: 390 });
  h.triggerResize();
  h.setMetrics({ scrollHeight: 520 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 120);
});

test('an upward wheel detaches when it has already scrolled to the top', () => {
  const h = createHarness();
  h.scroller.scrollTop = 0;
  h.emitScroller('wheel', { deltaX: 0, deltaY: -3000, ctrlKey: false });
  h.emitScroller('scroll');
  h.flushFrames();
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 0);
});

test('an upward wheel or swipe detaches before its first scroll event', () => {
  const inputs: Array<[string, (h: ReturnType<typeof createHarness>) => void]> = [
    ['wheel', (h) => h.emitScroller('wheel', { deltaX: 0, deltaY: -100, ctrlKey: false })],
    [
      'swipe',
      (h) => {
        h.emitScroller('touchstart', { touches: [{ clientY: 100 }] });
        h.emitScroller('touchmove', { touches: [{ clientY: 140 }] });
      },
    ],
  ];
  for (const [name, input] of inputs) {
    const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
    h.flushFrames();
    input(h);
    // Content grows before the browser applies the scroll: pinning must not fight the reader.
    h.setMetrics({ scrollHeight: 1100 });
    h.triggerResize();
    assert.equal(h.scroller.scrollTop, 600, name);
    h.externalScrollTo(500);
    h.setMetrics({ scrollHeight: 1200 });
    h.triggerResize();
    assert.equal(h.scroller.scrollTop, 500, name);
  }
});

test('keeps following when the content is briefly shorter and regrows to the same height', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  // The browser clamped the position to 460, and the content regrew before the next frame, so
  // neither the scroll limit nor any size changed.
  h.externalScrollTo(460);
  assert.equal(h.scroller.scrollTop, 600);
  h.setMetrics({ scrollHeight: 1200 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 800);
});

test('detaches when focus scrolls the list up', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  h.focusScrollingTo(300);
  h.emitScroller('scroll');
  h.flushFrames();
  h.setMetrics({ scrollHeight: 1200 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 300);
  h.advanceTime(2000);
  assert.deepEqual(h.buttonStates, [true]);
});

test('detaches on an upward key even while the layout changes', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  h.emitScroller('keydown', { key: 'ArrowUp', defaultPrevented: false, target: h.scroller });
  // Another player's preview grows in the same frame as the key scrolls the list.
  h.scroller.scrollTop = 560;
  h.setMetrics({ scrollHeight: 1100 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 560);
});

test('keeps following when an upward key does not move the list', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  // e.g. Shift+Space on a focused button inside a message
  const button = {
    tagName: 'BUTTON',
    closest: (selector: string) => (selector.startsWith('button') ? button : null),
  };
  h.emitScroller('keydown', { key: ' ', shiftKey: true, defaultPrevented: false, target: button });
  h.setMetrics({ scrollHeight: 1100 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 700);
});

test('detaches on a smooth upward scroll whose first step stays within the tolerance', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  h.emitScroller('keydown', { key: 'ArrowUp', defaultPrevented: false, target: h.scroller });
  h.scroller.scrollTop = 599;
  h.emitScroller('scroll');
  // The frame update scheduled by that scroll event already observes the next position and must
  // not pin it back...
  h.scroller.scrollTop = 595;
  h.flushFrames();
  assert.equal(h.scroller.scrollTop, 595);
  // ...before the scroll event for it arrives.
  h.emitScroller('scroll');
  h.flushFrames();

  h.setMetrics({ scrollHeight: 1200 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 595);
});

test('resumes following when keeping the own draft visible reaches the bottom', () => {
  // The draft is the last item, so keeping it visible scrolls onto the bottom.
  const h = createHarness({
    scrollHeight: 1000,
    clientHeight: 400,
    scrollTop: 600,
    draft: { top: 900, height: 100 },
  });
  h.flushFrames();
  h.wheelUpTo(520);

  h.resizeDraft(150);
  assert.equal(h.scroller.scrollTop, 650);

  h.setMetrics({ scrollHeight: 1250 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 850);
});

test('does not detach when content shrinks and regrows between two observations', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  // A preview replaced by its message: the browser clamps to 540 while the content is shorter,
  // and the scroll event arrives only after the content grew back.
  h.scroller.scrollTop = 540;
  h.setMetrics({ scrollHeight: 988 });
  h.emitScroller('scroll');
  h.flushFrames();
  // The size change is then reported and pins the list again.
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 588);

  h.setMetrics({ scrollHeight: 1100 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 700);
});

test('pins again when a layout change moves a following list off the bottom without a resize', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  // The content grows and the resize notification pins to the new bottom...
  h.setMetrics({ scrollHeight: 1300 });
  h.notifyResize();
  assert.equal(h.scroller.scrollTop, 900);
  // ...but before that scroll is reported, the content shrinks and regrows (e.g. Virtuoso
  // re-measuring after a width change): the browser clamped the position, and no resize is left.
  h.scroller.scrollTop = 600;
  h.flushFrames();
  assert.equal(h.scroller.scrollTop, 900);
});

test('End on a focused message child returns to the bottom and ends a jump', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();
  h.controller.setNavigating(true);
  h.externalScrollTo(300);

  let prevented = false;
  h.emitScroller('keydown', {
    key: 'End',
    defaultPrevented: false,
    target: { tagName: 'A', closest: () => null },
    preventDefault: () => {
      prevented = true;
    },
  });
  assert.equal(prevented, true);
  assert.equal(h.cancelNavigationCalls, 1);
  assert.equal(h.scroller.scrollTop, 600);

  h.setMetrics({ scrollHeight: 1100 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 700);
});

test('ignores End inside editable inputs', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();
  h.wheelUpTo(300);

  let prevented = false;
  h.emitScroller('keydown', {
    key: 'End',
    defaultPrevented: false,
    target: { tagName: 'INPUT' },
    preventDefault: () => {
      prevented = true;
    },
  });
  assert.equal(prevented, false);
  assert.equal(h.cancelNavigationCalls, 0);
  assert.equal(h.scroller.scrollTop, 300);
});

test('does not count focus that does not scroll the list as input', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  h.focusScrollingTo(600);
  h.externalScrollTo(460);
  assert.equal(h.scroller.scrollTop, 600);
});

test('counts a pressed pointer as input until it is released', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  // Holding the scrollbar thumb before dragging it.
  h.emitScroller('pointerdown', { button: 0, pointerId: 1, target: h.scroller });
  h.advanceTime(420);
  h.externalScrollTo(515);
  h.setMetrics({ scrollHeight: 1200 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 515);
});

test('stops counting a pointer as input once it is released', () => {
  const releases: Array<[string, Record<string, unknown>]> = [
    ['pointerup', {}],
    ['pointercancel', {}],
    // A release that went unreported shows in the next move.
    ['pointermove', { buttons: 0 }],
  ];
  for (const [type, event] of releases) {
    const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
    h.flushFrames();

    h.emitScroller('pointerdown', { button: 0, pointerId: 1, target: h.scroller });
    h.emitWindow(type, event);
    h.advanceTime(300);
    h.externalScrollTo(460);
    assert.equal(h.scroller.scrollTop, 600, type);
  }
});

test('detaches when a click on the scrollbar track scrolls after the release', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  h.emitScroller('pointerdown', { button: 0, pointerId: 1, target: h.scroller });
  h.emitWindow('pointerup');
  h.externalScrollTo(460);
  assert.equal(h.scroller.scrollTop, 460);
});

test('keeps following when the browser moves the list up right after a click on its content', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  h.emitScroller('pointerdown', { button: 0, pointerId: 1, target: h.listEl });
  h.emitWindow('pointerup');
  h.externalScrollTo(598);
  assert.equal(h.scroller.scrollTop, 600);
});

test('detaches when selecting text past the top edge scrolls the list', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  h.emitScroller('pointerdown', { button: 0, pointerId: 1, target: h.listEl });
  h.externalScrollTo(460);
  assert.equal(h.scroller.scrollTop, 460);
});

test('detaches and resumes on touch scrolling', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  // Finger moves down: the list scrolls up.
  h.emitScroller('touchstart', { touches: [{ clientY: 100 }] });
  h.emitScroller('touchmove', { touches: [{ clientY: 200 }] });
  h.externalScrollTo(500);
  h.setMetrics({ scrollHeight: 1100 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 500);

  // Finger moves up back to the bottom.
  h.emitScroller('touchstart', { touches: [{ clientY: 300 }] });
  h.emitScroller('touchmove', { touches: [{ clientY: 100 }] });
  h.externalScrollTo(700);
  h.setMetrics({ scrollHeight: 1300 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 900);
});

test('detaches and resumes on scrollbar drags, which have no wheel or touch input', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  h.emitScroller('pointerdown', { button: 0, pointerId: 1, target: h.scroller });
  h.externalScrollTo(350);
  h.setMetrics({ scrollHeight: 1250 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 350);

  h.emitScroller('pointerdown', { button: 0, pointerId: 2, target: h.scroller });
  h.externalScrollTo(850);
  h.setMetrics({ scrollHeight: 1400 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 1000);
});

test('ignores scrolling by a jump to a message and offers the bottom after it', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  h.controller.setNavigating(true);
  h.externalScrollTo(200);
  h.setMetrics({ scrollHeight: 1200 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 200);

  h.advanceTime(3000);
  assert.deepEqual(h.buttonStates, []);
  assert.equal(h.cancelNavigationCalls, 0);

  h.controller.setNavigating(false);
  h.flushFrames();
  h.advanceTime(2000);
  assert.deepEqual(h.buttonStates, [true]);
});

test('a jump stops the row motion without waiting for the next frame', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();
  assert.equal(h.rowMotionSyncs.at(-1), true);

  h.controller.setNavigating(true);
  assert.equal(h.rowMotionSyncs.at(-1), false);
});

test('follows again after a jump that ends at the bottom', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  h.controller.setNavigating(true);
  h.controller.setNavigating(false);
  h.flushFrames();
  h.setMetrics({ scrollHeight: 1100 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 700);
});

test('scroll input during a jump to a message ends the jump', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();

  h.controller.setNavigating(true);
  h.externalScrollTo(300);
  h.wheelUpTo(250);
  assert.equal(h.cancelNavigationCalls, 1);
  h.advanceTime(2000);
  assert.deepEqual(h.buttonStates, [true]);

  // A downward wheel at the bottom during a jump resumes following
  const g = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  g.flushFrames();
  g.controller.setNavigating(true);
  g.emitScroller('wheel', { deltaX: 0, deltaY: 100, ctrlKey: false });
  assert.equal(g.cancelNavigationCalls, 1);
  g.setMetrics({ scrollHeight: 1100 });
  g.triggerResize();
  assert.equal(g.scroller.scrollTop, 700);
});

test('dispose cleans up all resources', () => {
  const h = createHarness({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 });
  h.flushFrames();
  h.wheelUpTo(300);
  h.advanceTime(2000);
  assert.deepEqual(h.buttonStates, [true]);

  h.controller.dispose();
  assert.equal(h.observerDisconnected, true);
  assert.equal(h.activeListenerCount, 0);
  assert.equal(h.activeTimerCount, 0);
  assert.equal(h.activeFrameCount, 0);
  assert.deepEqual(h.buttonStates, [true, false]);
});

// The own draft sits at 850..950 with another preview below it, so the list ends at 1000.
const draftHarness = () => {
  const h = createHarness({
    scrollHeight: 1000,
    clientHeight: 400,
    scrollTop: 600,
    draft: { top: 850, height: 100 },
  });
  h.flushFrames();
  return h;
};

test('keeps a partially visible draft fully visible when it grows', () => {
  const h = draftHarness();
  h.wheelUpTo(520); // draft at 330..430 in a 400px viewport
  h.resizeDraft(160);
  assert.equal(h.draftOverflow, 0);
});

test('aligns the end of a draft taller than the viewport', () => {
  const h = draftHarness();
  h.wheelUpTo(520);
  h.resizeDraft(600);
  assert.equal(h.draftOverflow, 0);
});

test('lets the reader scroll a draft out of view and leaves it there on resize', () => {
  const h = draftHarness();
  h.wheelUpTo(300); // draft at 550..650, out of view
  h.resizeDraft(160);
  assert.equal(h.scroller.scrollTop, 300);
  h.setMetrics({ clientHeight: 320 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 300);
});

test('keeps a visible draft fully visible when the viewport shrinks', () => {
  const h = draftHarness();
  h.wheelUpTo(520);
  h.setMetrics({ clientHeight: 320 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 630);
});

test('leaves a partially visible draft alone when the compose editor is not focused', () => {
  const h = draftHarness();
  h.composeFocused = false;
  h.wheelUpTo(520);
  h.resizeDraft(160);
  assert.equal(h.scroller.scrollTop, 520);
  h.setMetrics({ clientHeight: 320 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 520);
});

test('does not pull back a draft that was scrolled out of view before the viewport shrinks', () => {
  const h = draftHarness();
  h.wheelUpTo(520);
  h.wheelUpTo(300);
  h.setMetrics({ clientHeight: 320 });
  h.triggerResize();
  assert.equal(h.scroller.scrollTop, 300);
});

test('brings back a partially visible draft that shrinks past the top edge', () => {
  const h = createHarness({
    scrollHeight: 2000,
    clientHeight: 400,
    scrollTop: 1600,
    draft: { top: 500, height: 300 },
  });
  h.flushFrames();
  h.wheelUpTo(700); // draft at -200..100, cut by the top edge
  h.resizeDraft(150); // now at -200..-50, above the viewport
  assert.equal(h.scroller.scrollTop, 500);
});

test('aligns the end of a draft still taller than the viewport after it shrinks past the top edge', () => {
  const h = createHarness({
    scrollHeight: 2000,
    clientHeight: 400,
    scrollTop: 1600,
    draft: { top: 500, height: 800 },
  });
  h.flushFrames();
  h.wheelUpTo(1200); // draft at -700..100, cut by the top edge
  h.resizeDraft(600); // now at -700..-100, above the viewport
  assert.equal(h.draftOverflow, 0);
});
