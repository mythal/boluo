/*
 * Slides the rows of the chat list from where they were painted to where a layout change put them.
 *
 * Only looks at the outcome of a layout, not at what caused it. Transforms do not take part in
 * layout, so measuring and scrolling see the final positions while rows are still sliding.
 */

import { measureAvailableViewHeight } from '../../hooks/useUpdateViewHeight';

const DURATION_MS = 120;
const EASING = 'cubic-bezier(0.2, 0, 0, 1)';
const MIN_DISTANCE = 1;

/** What the reader still sees of the previous layout, in pixels. All zero when settled. */
export interface RowLag {
  /** Distance from the final position. */
  offset: number;
  /** Hidden part at the bottom of a row that grew, which would cover the row below. */
  hiddenBottom: number;
}

export interface RowLayout<Key> {
  key: Key;
  top: number;
  height: number;
  isOwnPreview: boolean;
}

export interface PaintedRow<Key> extends RowLayout<Key> {
  lag: RowLag;
}

export interface PlannedRow<Key> extends PaintedRow<Key> {
  /** Empty space below the row until it and the following row arrive. */
  gap: number;
  /** Part at the top that the row above still covers. */
  covered: number;
  /** `covered` at the end of the slide. Negative if the row above ends higher than the top. */
  finallyCovered: number;
  /** Painted over the sliding rows around it. */
  onTop: boolean;
}

export interface View {
  height: number;
  /** The message box, or another neighbor of the list, changed its size. */
  isResized: boolean;
}

export const SETTLED: RowLag = { offset: 0, hiddenBottom: 0 };

export const remainingLag = (lag: RowLag, progress: number): RowLag => ({
  offset: lag.offset * (1 - progress),
  hiddenBottom: lag.hiddenBottom * (1 - progress),
});

/** Positions of the longest increasing subsequence, skipping `undefined`. */
const longestIncreasing = (values: ReadonlyArray<number | undefined>): Set<number> => {
  const lengths: number[] = [];
  const parents: number[] = [];
  let best = -1;
  values.forEach((value, i) => {
    lengths[i] = 0;
    parents[i] = -1;
    if (value === undefined) return;
    lengths[i] = 1;
    for (let j = 0; j < i; j++) {
      const candidate = values[j];
      if (candidate !== undefined && candidate < value && lengths[j]! >= lengths[i]) {
        lengths[i] = lengths[j]! + 1;
        parents[i] = j;
      }
    }
    if (best === -1 || lengths[i] > lengths[best]!) best = i;
  });
  const kept = new Set<number>();
  for (let i = best; i !== -1; i = parents[i]!) kept.add(i);
  return kept;
};

/**
 * The previous index each row continues, always increasing. `undefined` for a new row, and for one
 * moved past others, which would otherwise travel across them.
 */
export const matchRows = <Key>(
  previous: readonly Key[],
  current: readonly Key[],
): Array<number | undefined> => {
  const indexByKey = new Map(previous.map((key, index) => [key, index]));
  const known = current.map((key) => indexByKey.get(key));
  const isOrdered = known
    .filter((index) => index !== undefined)
    .every((index, i, indexes) => i === 0 || index > indexes[i - 1]!);
  const kept = isOrdered ? null : longestIncreasing(known);
  const present = new Set(current);
  let last = -1;
  return known.map((index, i) => {
    if (index !== undefined) {
      if (kept && !kept.has(i)) return undefined;
      last = index;
      return index;
    }
    // A row that took the place of a removed one continues it, e.g. a message its preview.
    const successor = last + 1;
    if (last === -1 || successor >= previous.length || present.has(previous[successor]!)) {
      return undefined;
    }
    last = successor;
    return successor;
  });
};

const bottomOf = ({ top, height }: RowLayout<unknown>) => top + height;

const atLeastMin = (distance: number) => (distance < MIN_DISTANCE ? 0 : distance);

/** Returns `null` when nothing moved since the previous layout. */
export const planMotion = <Key>(
  previous: ReadonlyArray<PaintedRow<Key>>,
  current: ReadonlyArray<RowLayout<Key>>,
  view: View,
): Array<PlannedRow<Key>> | null => {
  const matches = matchRows(
    previous.map((row) => row.key),
    current.map((row) => row.key),
  );
  let changed = false;
  let isAfterKnownRow = false;
  // The own preview keeps up with the message box, which does not slide. Sliding it would first move
  // the text below an edited line the wrong way.
  const isTypedInto = current.map((row, i) => {
    const match = matches[i];
    const before = match === undefined ? undefined : previous[match];
    if (!before?.isOwnPreview || !row.isOwnPreview) return false;
    return view.isResized || Math.abs(before.height - row.height) >= MIN_DISTANCE;
  });
  const lags = current.map((row, i): RowLag => {
    const match = matches[i];
    const before = match === undefined ? undefined : previous[match];
    if (!before) {
      // Rows above the known ones come from the virtual list extending its range.
      if (isAfterKnownRow) changed = true;
      return SETTLED;
    }
    isAfterKnownRow = true;
    changed ||=
      before.key !== row.key ||
      Math.abs(before.top - row.top) >= MIN_DISTANCE ||
      Math.abs(before.height - row.height) >= MIN_DISTANCE;
    if (isTypedInto[i]) return SETTLED;
    const offset = before.lag.offset + before.top - row.top;
    const isOutOfView = row.top + row.height + Math.max(0, offset) <= 0;
    if (isOutOfView || Math.abs(offset) > view.height) return SETTLED;
    // Below the last row the list clips by itself.
    const isLast = i === current.length - 1;
    const hiddenBottom = isLast ? 0 : before.lag.hiddenBottom + row.height - before.height;
    return { offset, hiddenBottom: Math.max(0, hiddenBottom) };
  });
  if (!changed) return null;
  let lowestAbove = { paintedBottom: -Infinity, finalBottom: -Infinity };
  return current.map((row, i) => {
    const lag = lags[i]!;
    const overlap = lowestAbove.paintedBottom - (row.top + Math.max(0, lag.offset));
    const covered = isTypedInto[i] ? 0 : atLeastMin(overlap);
    const finallyCovered = covered > 0 ? lowestAbove.finalBottom - row.top : 0;
    const finalBottom = bottomOf(row);
    const paintedBottom = finalBottom + lag.offset - lag.hiddenBottom;
    if (paintedBottom > lowestAbove.paintedBottom) lowestAbove = { paintedBottom, finalBottom };
    const belowOffset = lags[i + 1]?.offset ?? 0;
    return {
      ...row,
      lag,
      gap: atLeastMin(belowOffset - lag.offset),
      covered,
      finallyCovered,
      onTop: isTypedInto[i]!,
    };
  });
};

export const lowestRowPastListEnd = <Row extends PaintedRow<unknown>>(
  rows: readonly Row[],
): Row | undefined => {
  const last = rows.at(-1);
  if (!last) return undefined;
  const paintedBottom = (row: Row) => bottomOf(row) + row.lag.offset;
  const lowest = rows.reduce((a, b) => (paintedBottom(b) > paintedBottom(a) ? b : a));
  return paintedBottom(lowest) - bottomOf(last) >= MIN_DISTANCE ? lowest : undefined;
};

const isStill = ({ lag, gap, covered, onTop }: PlannedRow<unknown>): boolean =>
  !onTop &&
  Math.abs(lag.offset) < MIN_DISTANCE &&
  lag.hiddenBottom < MIN_DISTANCE &&
  gap === 0 &&
  covered === 0;

/**
 * Offsets of the shadows that fill a gap. A shadow is a moved copy of the row, so a gap taller than
 * the row takes several.
 */
export const shadowOffsets = (gap: number, height: number): number[] => {
  const count = height > 0 ? Math.ceil(gap / height) : 0;
  return Array.from({ length: count }, (_, index) => Math.min(gap, (index + 1) * height));
};

interface TrackedRow extends PaintedRow<HTMLElement> {
  animation: Animation | undefined;
}

export interface ChatRowMotion {
  /** Call after each layout change. Positions are forgotten while disabled. */
  sync: (enabled: boolean) => void;
  dispose: () => void;
}

const currentLag = ({ lag, animation }: TrackedRow): RowLag => {
  if (!animation || animation.playState === 'finished') return SETTLED;
  return remainingLag(lag, animation.effect?.getComputedTiming().progress ?? 0);
};

const rowBackground = (row: HTMLElement): string => {
  const box = row.querySelector('[data-message-id], [data-id]');
  return box ? getComputedStyle(box).backgroundColor : 'transparent';
};

const rowKeyframes = (row: PlannedRow<HTMLElement>): Keyframe[] => {
  const { gap, covered, finallyCovered, height } = row;
  const { offset, hiddenBottom } = row.lag;
  // Even without a distance, a transform paints the row over the ones before it.
  const from: Keyframe = { transform: `translateY(${offset}px)` };
  const to: Keyframe = { transform: 'translateY(0)' };
  if (gap > 0) {
    // Extends the row over the gap, where the background of the list would flash.
    const background = rowBackground(row.key);
    const offsets = shadowOffsets(gap, height);
    from.boxShadow = offsets.map((y) => `0 ${y}px 0 0 ${background}`).join(', ');
    to.boxShadow = offsets.map(() => `0 0 0 0 ${background}`).join(', ');
  }
  if (covered > 0 || hiddenBottom > 0) {
    // A negative inset leaves room for the shadow.
    from.clipPath = `inset(${covered}px 0 ${hiddenBottom - gap}px 0)`;
    to.clipPath = `inset(${finallyCovered}px 0 0 0)`;
  }
  return [from, to];
};

export const createChatRowMotion = (scroller: HTMLElement): ChatRowMotion => {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const list = scroller.querySelector<HTMLElement>('[data-testid="virtuoso-item-list"]');
  let rows: TrackedRow[] = [];
  let paneWidth = scroller.clientWidth;
  let viewHeight = measureAvailableViewHeight();
  let listViewHeight = scroller.clientHeight;
  let lastEnabled = false;

  // Rows past the end of the list would extend the scroll range, which bottom following reads.
  // Clipping at other times would cut off the ping badge, which sticks out of its row.
  const setClipped = (clipped: boolean) => {
    if (list) list.style.overflowY = clipped ? 'clip' : '';
  };

  const forget = () => {
    for (const { animation } of rows) animation?.cancel();
    rows = [];
    setClipped(false);
  };

  /** Continuous resizing, also by a phone keyboard, would keep the rows lagging behind. */
  const checkResized = (): boolean => {
    const resized =
      scroller.clientWidth !== paneWidth || measureAvailableViewHeight() !== viewHeight;
    paneWidth = scroller.clientWidth;
    viewHeight = measureAvailableViewHeight();
    return resized;
  };

  const sync = (enabled: boolean) => {
    lastEnabled = enabled;
    const resized = checkResized();
    const view: View = {
      height: scroller.clientHeight,
      isResized: scroller.clientHeight !== listViewHeight,
    };
    listViewHeight = view.height;
    if (!enabled || resized || reducedMotion.matches) forget();
    if (!enabled || !list || reducedMotion.matches) return;

    const viewTop = scroller.getBoundingClientRect().top;
    const painted = rows.map((row) => ({ ...row, lag: currentLag(row) }));
    const paintedByElement = new Map(painted.map((row) => [row.key, row]));
    const layouts = Array.from(list.children as HTMLCollectionOf<HTMLElement>, (element) => {
      const rect = element.getBoundingClientRect();
      const slidBy = paintedByElement.get(element)?.lag.offset ?? 0;
      return {
        key: element,
        top: rect.top - viewTop - slidBy,
        height: rect.height,
        isOwnPreview: element.querySelector('[data-self]') !== null,
      };
    });
    const plan = planMotion(painted, layouts, view);
    if (!plan) {
      // Running animations go on from the lag they started with.
      const tracked = new Map(rows.map((row) => [row.key, row]));
      rows = layouts.map((layout) => {
        const row = tracked.get(layout.key);
        return { ...layout, lag: row?.lag ?? SETTLED, animation: row?.animation };
      });
      return;
    }
    // Styles are read for all rows before any animation changes them.
    const keyframes = plan.map((row) => (isStill(row) ? null : rowKeyframes(row)));
    // Unfinished rows restart as well, so that neighbors share one timing and stay together.
    for (const { animation } of rows) animation?.cancel();
    rows = plan.map((row, i) => {
      const frames = keyframes[i];
      const animation = frames
        ? row.key.animate(frames, { duration: DURATION_MS, easing: EASING })
        : undefined;
      return { ...row, animation };
    });
    const slideFromPastEnd = lowestRowPastListEnd(rows)?.animation;
    setClipped(slideFromPastEnd !== undefined);
    if (slideFromPastEnd) slideFromPastEnd.onfinish = () => setClipped(false);
  };

  // Replacing or reordering rows may leave the size of the list, and so its observers, unchanged.
  const observer = new MutationObserver(() => {
    // Off the bottom, a resize that pins the list is about to follow and sync.
    const distance = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
    if (distance <= 1) sync(lastEnabled);
  });
  if (list) observer.observe(list, { childList: true });

  return {
    sync,
    dispose: () => {
      observer.disconnect();
      forget();
    },
  };
};
