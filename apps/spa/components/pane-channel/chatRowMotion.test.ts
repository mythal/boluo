import assert from 'node:assert/strict';
import test from 'node:test';
import {
  lowestRowPastListEnd,
  matchRows,
  type PaintedRow,
  type PlannedRow,
  planMotion,
  remainingLag,
  type RowLag,
  SETTLED,
  shadowOffsets,
} from './chatRowMotion';

const VIEW_HEIGHT = 300;
const VIEW = { height: VIEW_HEIGHT, isResized: false };

/** Rows stacked so that the last one ends at the bottom of the view, as when following. */
const stack = (rows: Array<[key: string, height: number, lag?: RowLag]>): PaintedRow<string>[] => {
  let top = VIEW_HEIGHT - rows.reduce((sum, [, height]) => sum + height, 0);
  return rows.map(([key, height, lag = SETTLED]) => {
    const row = { key, top, height, lag, isOwnPreview: key === 'self' };
    top += height;
    return row;
  });
};

const plan = (before: PaintedRow<string>[], after: PaintedRow<string>[]) => {
  const rows = planMotion(before, after, VIEW);
  assert.ok(rows);
  return Object.fromEntries(
    rows.map(({ key, lag, gap, covered, onTop }) => [key, { ...lag, gap, covered, onTop }]),
  );
};

const STILL = { offset: 0, hiddenBottom: 0, gap: 0, covered: 0, onTop: false };

test('nothing is planned for an unchanged layout', () => {
  const rows = stack([['a', 40], ['b', 40]]); // prettier-ignore
  assert.equal(planMotion(rows, rows, VIEW), null);
});

test('a new row is in place, uncovered by the rows above sliding off it', () => {
  const rows = plan(
    stack([['a', 40], ['self', 74]]), // prettier-ignore
    stack([['a', 40], ['new', 40], ['self', 74]]), // prettier-ignore
  );
  assert.deepEqual(rows, {
    a: { ...STILL, offset: 40 },
    new: { ...STILL, covered: 40 },
    self: STILL,
  });
});

test('a grown row hides its end instead of covering the row below', () => {
  const rows = plan(
    stack([['a', 40], ['b', 40], ['self', 74]]), // prettier-ignore
    stack([['a', 40], ['b', 64], ['self', 74]]), // prettier-ignore
  );
  assert.deepEqual(rows, {
    a: { ...STILL, offset: 24 },
    b: { ...STILL, offset: 24, hiddenBottom: 24 },
    self: STILL,
  });
});

test('a shrunk row fills the gap below it', () => {
  const rows = plan(
    stack([['a', 40], ['b', 64], ['self', 74]]), // prettier-ignore
    stack([['a', 40], ['b', 40], ['self', 74]]), // prettier-ignore
  );
  assert.deepEqual(rows.b, { ...STILL, offset: -24, gap: 24 });
  assert.deepEqual(rows.self, STILL);
});

test('the last row fills the gap to the edge of the list', () => {
  const rows = plan(stack([['b', 138]]), stack([['b', 74]]));
  assert.deepEqual(rows.b, { ...STILL, offset: -64, gap: 64 });
});

test('the own preview does not slide while it is typed into', () => {
  const rows = plan(
    stack([['a', 40], ['self', 74]]), // prettier-ignore
    stack([['a', 40], ['self', 98]]), // prettier-ignore
  );
  assert.deepEqual(rows, {
    a: { ...STILL, offset: 24 },
    self: { ...STILL, onTop: true },
  });
});

test('the own preview slides when only the rows below it change', () => {
  const rows = plan(
    stack([['self', 74], ['b', 40]]), // prettier-ignore
    stack([['self', 74], ['b', 64]]), // prettier-ignore
  );
  assert.equal(rows.self?.offset, 24);
});

test('a change during a slide continues from the painted position', () => {
  const halfway = remainingLag({ offset: 40, hiddenBottom: 0 }, 0.5);
  const rows = plan(
    stack([['a', 40, halfway], ['b', 40]]), // prettier-ignore
    stack([['a', 40], ['b', 64]]), // prettier-ignore
  );
  assert.equal(rows.a?.offset, 44);
});

test('a message continues the preview it replaces', () => {
  const rows = plan(
    stack([['a', 40], ['preview', 64], ['self', 74]]), // prettier-ignore
    stack([['a', 40], ['message', 40], ['self', 74]]), // prettier-ignore
  );
  assert.deepEqual(rows.message, { ...STILL, offset: -24, gap: 24 });
});

test('a row moved past others is in place while the others slide', () => {
  const rows = plan(
    stack([['a', 40], ['b', 40], ['c', 40], ['moved', 60], ['self', 74]]), // prettier-ignore
    stack([['a', 40], ['moved', 60], ['b', 40], ['c', 40], ['self', 74]]), // prettier-ignore
  );
  assert.deepEqual(rows, {
    a: STILL,
    moved: STILL,
    b: { ...STILL, offset: -60 },
    c: { ...STILL, offset: -60, gap: 60 },
    self: STILL,
  });
});

test('rows added above the known ones are not a change', () => {
  const known = stack([['a', 40], ['b', 40]]); // prettier-ignore
  const extended = stack([['older', 40], ['a', 40], ['b', 40]]); // prettier-ignore
  assert.equal(planMotion(known, extended, VIEW), null);
});

test('matches stay in order', () => {
  assert.deepEqual(matchRows(['a', 'b', 'c'], ['b', 'c', 'a']), [1, 2, undefined]);
  assert.deepEqual(matchRows(['a', 'b', 'c'], ['a', 'x', 'c']), [0, 1, 2]);
  assert.deepEqual(matchRows(['a', 'b'], ['a', 'x', 'b']), [0, undefined, 1]);
});

test('shadows fill a gap taller than the row without a hole', () => {
  assert.deepEqual(shadowOffsets(30, 74), [30]);
  assert.deepEqual(shadowOffsets(102, 74), [74, 102]);
});

test('several new rows are uncovered together by the row above them', () => {
  const rows = plan(
    stack([['a', 40], ['self', 74]]), // prettier-ignore
    stack([['a', 40], ['b', 40], ['c', 30], ['d', 20], ['self', 74]]), // prettier-ignore
  );
  assert.equal(rows.a?.offset, 90);
  assert.deepEqual([rows.b, rows.c, rows.d].map((row) => row?.covered), [90, 50, 20]); // prettier-ignore
  assert.deepEqual(rows.self, STILL);
});

test('the row furthest past the end of the list may be above the last one', () => {
  const row = (key: string, top: number, height: number, offset: number) => ({
    ...{ key, top, height, isOwnPreview: false },
    lag: { offset, hiddenBottom: 0 },
  });
  const last = row('self', 200, 100, 0);
  assert.equal(lowestRowPastListEnd([row('a', 160, 40, 100), last]), undefined);
  assert.equal(lowestRowPastListEnd([row('a', 160, 40, 140), last])?.key, 'a');
  assert.equal(lowestRowPastListEnd([]), undefined);
});

/** Empty stretches between the rows as painted at a moment of the slide. */
const holesAt = (progress: number, rows: PlannedRow<string>[]): Array<[number, number]> => {
  const between = (from: number, to: number) => from + (to - from) * progress;
  const painted = rows
    .map(({ top, height, lag, gap, covered, finallyCovered }) => {
      const slidTop = top + between(lag.offset, 0);
      const start = slidTop + Math.max(0, between(covered, finallyCovered));
      return { start, end: slidTop + height + between(gap - lag.hiddenBottom, 0) };
    })
    .filter(({ start, end }) => end > start);
  let filledTo = painted[0]!.start;
  const holes: Array<[number, number]> = [];
  for (const { start, end } of painted) {
    if (start - filledTo > 0.001) holes.push([filledTo, start]);
    filledTo = Math.max(filledTo, end);
  }
  return holes;
};

const UNSETTLED: RowLag = { offset: 25, hiddenBottom: 0 };
const slides: Array<[change: string, before: PaintedRow<string>[], after: PaintedRow<string>[]]> = [
  [
    'several new rows',
    stack([['a', 40], ['self', 74]]), // prettier-ignore
    stack([['a', 40], ['b', 40], ['c', 30], ['d', 20], ['self', 74]]), // prettier-ignore
  ],
  [
    'new rows during a slide',
    stack([['a', 40, UNSETTLED], ['b', 40, UNSETTLED], ['self', 74]]), // prettier-ignore
    stack([['a', 40], ['b', 40], ['c', 40], ['d', 40], ['self', 74]]), // prettier-ignore
  ],
  [
    'new rows in two places',
    stack([['a', 40], ['b', 40], ['self', 74]]), // prettier-ignore
    stack([['a', 40], ['c', 40], ['d', 40], ['b', 40], ['e', 40], ['f', 40], ['self', 74]]), // prettier-ignore
  ],
  [
    'new rows after a grown one',
    stack([['a', 40], ['b', 40], ['self', 74]]), // prettier-ignore
    stack([['a', 40], ['b', 90], ['c', 40], ['d', 40], ['self', 74]]), // prettier-ignore
  ],
  [
    'new rows after a shrunk one',
    stack([['a', 40], ['b', 90], ['self', 74]]), // prettier-ignore
    stack([['a', 40], ['b', 40], ['c', 20], ['d', 20], ['self', 74]]), // prettier-ignore
  ],
];
for (const [change, before, after] of slides) {
  test(`rows leave no hole at any moment of the slide: ${change}`, () => {
    const rows = planMotion(before, after, VIEW);
    assert.ok(rows);
    for (const progress of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
      assert.deepEqual(holesAt(progress, rows), [], String(progress));
    }
  });
}
