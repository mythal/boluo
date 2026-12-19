import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import type { GridKind } from '../geometry';
import { layoutFor } from './layout';
import {
  LASER_FADE_MS,
  LASER_HOLD_MS,
  LASER_PING_MS,
  LaserTracker,
  MAX_LASER_POINTS,
  MAX_LASER_STATE_BYTES,
  MAX_STROKES_PER_SENDER,
  MIN_LASER_STEP,
  type LaserStroke,
  appendLaserPoint,
  decodeLaser,
  encodeLaser,
  laserShapeDistance,
  laserShapeLabel,
  laserTailAlpha,
  simplifyLaserPoints,
} from './laser';
import { laserCoverage, snapLaserAnchor } from './laserCoverage';

describe('laser sampling and simplification', () => {
  test('appendLaserPoint filters close points and enforces max point count', () => {
    let points = appendLaserPoint([], { x: 1, y: 1 });
    points = appendLaserPoint(points, { x: 1 + MIN_LASER_STEP * 0.5, y: 1 });
    assert.equal(points.length, 1);

    points = appendLaserPoint(points, { x: 1 + MIN_LASER_STEP * 1.1, y: 1 });
    assert.equal(points.length, 2);

    for (let i = 0; i < MAX_LASER_POINTS + 20; i++) {
      points = appendLaserPoint(points, { x: i + 5, y: i + 5 });
    }
    assert.equal(points.length, MAX_LASER_POINTS);
  });

  test('simplifyLaserPoints collapses collinear points while keeping corners', () => {
    const straight = Array.from({ length: 50 }, (_, i) => ({ x: i * 0.2, y: 1 }));
    assert.deepEqual(simplifyLaserPoints(straight, 0.05), [straight[0], straight.at(-1)]);

    const corner = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 3 },
      { x: 4, y: 6 },
    ];
    assert.deepEqual(simplifyLaserPoints(corner, 0.05), [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 6 },
    ]);
  });
});

describe('laser codec', () => {
  test('round-trips a fractional cone angle', () => {
    const stroke: LaserStroke = {
      id: 9,
      mode: 'cone',
      angle: 53.13,
      points: [
        { x: 1, y: 2 },
        { x: 5, y: 2 },
      ],
      done: true,
    };
    const state = encodeLaser(stroke);
    assert.deepEqual(state, {
      id: 9,
      mode: 'cone',
      pt: [100, 200, 400, 0],
      done: true,
      angle: 53.13,
    });
    assert.deepEqual(decodeLaser(state), stroke);
  });

  test('round-trips ruler, cone, and circle gestures with two endpoints', () => {
    for (const mode of ['ruler', 'cone', 'circle'] as const) {
      const stroke: LaserStroke = {
        id: 1,
        mode,
        points: [
          { x: 1.25, y: 4 },
          { x: 3.5, y: 8 },
        ],
        done: false,
      };
      const state = { id: 1, pt: [125, 400, 225, 400], mode };
      assert.deepEqual(encodeLaser(stroke), state);
      assert.deepEqual(decodeLaser(state), stroke);
    }
  });

  test('round-trips quantized delta-encoded strokes', () => {
    const encoded = encodeLaser({
      id: 7,
      points: [
        { x: 1.234, y: 5.678 },
        { x: 2.5, y: 4.1 },
        { x: 2.75, y: 4.35 },
      ],
      done: true,
    });
    assert.deepEqual(encoded, { id: 7, pt: [123, 568, 127, -158, 25, 25], done: true });
    assert.deepEqual(decodeLaser(encoded), {
      id: 7,
      points: [
        { x: 1.23, y: 5.68 },
        { x: 2.5, y: 4.1 },
        { x: 2.75, y: 4.35 },
      ],
      done: true,
    });
  });

  test('omits done when false and keeps payload under MAX_LASER_STATE_BYTES', () => {
    const points = Array.from({ length: MAX_LASER_POINTS + 20 }, (_, i) => ({
      x: i * 123.45,
      y: -i * 98.76,
    }));
    const encoded = encodeLaser({ id: 99, points, done: false });
    assert.equal('done' in encoded, false);
    assert.ok(JSON.stringify(encoded).length <= MAX_LASER_STATE_BYTES);
    const decoded = decodeLaser(encoded);
    assert.ok(decoded != null);
    assert.equal(decoded.done, false);
    assert.ok(decoded.points.length >= 1);
  });

  test('rejects malformed payloads', () => {
    for (const invalid of [
      null,
      [],
      {},
      { id: -1, pt: [0, 0] },
      { id: 1.5, pt: [0, 0] },
      { id: 1, pt: [] },
      { id: 1, pt: [10] },
      { id: 1, pt: [10, 20, 30] },
      { id: 1, pt: [10, '20'] },
      { id: 1, pt: [10, 20], done: 1 },
      { id: 1, pt: [10, 20], mode: 'circle' },
      { id: 1, pt: [10, 20, 30, 40, 50, 60], mode: 'cone' },
      { id: 1, pt: [10, 20, 30, 40], mode: 'unknown' },
      { id: 1, pt: [10, 20, 30, 40], mode: 'circle', angle: 60 },
      { id: 1, pt: [10, 20, 30, 40], mode: 'cone', angle: 181 },
      { id: 1, pt: [10, 20, 30, 40], mode: 'cone', angle: Infinity },
      { id: 1, pt: [2_000_000, 0] },
      { id: 1, pt: Array.from({ length: (MAX_LASER_POINTS + 1) * 2 }, () => 1) },
    ]) {
      assert.equal(decodeLaser(invalid), null);
    }
  });
});

test('rulers snap to grid cell centers and distance survives wire quantization', () => {
  const view = { x: 0, y: 0, cellSize: 1 };
  const cases = [
    { grid: 'square', end: { x: 3, y: 2 } },
    { grid: 'hex', end: { x: 2, y: 2 } },
    { grid: 'flat-hex', end: { x: 2, y: 2 } },
  ] satisfies { grid: GridKind; end: { x: number; y: number } }[];
  for (const { grid, end } of cases) {
    const layout = layoutFor({ grid });
    const map = { grid, width: 4, height: 4 };
    const from = snapLaserAnchor(layout, map, { x: -20, y: -20 }, 'center').point;
    assert.deepEqual(from, layout.center(view, { x: 0, y: 0 }));
    const center = layout.center(view, end);
    const to = snapLaserAnchor(
      layout,
      map,
      { x: center.x + 0.25, y: center.y - 0.1 },
      'center',
    ).point;
    assert.deepEqual(to, center);
    const decoded = decodeLaser(
      encodeLaser({ id: 0, points: [from, to], mode: 'ruler', done: true }),
    );
    assert.equal(decoded?.mode, 'ruler');
    assert.equal(laserCoverage(map, { mode: 'ruler' }, decoded.points).cells.length - 1, 3);
  }
});

test('rulers highlight the same shortest path in both directions', () => {
  const map = { grid: 'square', width: 4, height: 4 } as const;
  const start = { x: 0.5, y: 0.5 };
  const end = { x: 2.5, y: 1.5 };
  const expected = [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
    { x: 2, y: 1 },
  ];
  assert.deepEqual(laserCoverage(map, { mode: 'ruler' }, [start, end]).cells, expected);
  assert.deepEqual(laserCoverage(map, { mode: 'ruler' }, [end, start]).cells, expected);
});

test('ruler highlights stay on the map along staggered hex edges', () => {
  const view = { x: 0, y: 0, cellSize: 1 };
  for (const grid of ['hex', 'flat-hex'] as const) {
    const cell = (i: number) => (grid === 'hex' ? { x: 0, y: i } : { x: i, y: 0 });
    const map = { grid, width: grid === 'hex' ? 1 : 5, height: grid === 'hex' ? 5 : 1 };
    const layout = layoutFor(map);
    const points = [layout.center(view, cell(1)), layout.center(view, cell(3))] as const;
    assert.deepEqual(laserCoverage(map, { mode: 'ruler' }, points).cells, [
      cell(1),
      cell(2),
      cell(3),
    ]);
  }
});

test('circle coverage includes whole cells whose centers are within or on the radius', () => {
  const map = { grid: 'square', width: 5, height: 5 } as const;
  const area = laserCoverage(map, { mode: 'circle' }, [
    { x: 2.5, y: 2.5 },
    { x: 4.5, y: 2.5 },
  ]);
  assert.deepEqual(
    area.cells.map(({ x, y }) => `${x},${y}`),
    ['2,0', '1,1', '2,1', '3,1', '0,2', '1,2', '2,2', '3,2', '4,2', '1,3', '2,3', '3,3', '2,4'],
  );
  const boundary = new Set(area.boundaryCells.map(({ x, y }) => `${x},${y}`));
  assert.ok(boundary.has('4,2'), 'a partial cell with its center on the arc');
  assert.ok(boundary.has('4,3'), 'a partial cell with its center outside the arc');
  assert.ok(!boundary.has('2,2'), 'a fully covered cell');
  assert.ok(!boundary.has('4,4'), 'a disjoint cell');
});

test('a cone marks cells cut between their corners and skips point-only contact', () => {
  const map = { grid: 'square', width: 4, height: 3 } as const;
  const area = laserCoverage(map, { mode: 'cone' }, [
    { x: 1.5, y: 1.5 },
    { x: 2.5, y: 1.5 },
  ]);
  const expected = [
    { x: 1, y: 1 },
    { x: 2, y: 1 },
  ];
  assert.deepEqual(area.cells, expected);
  assert.deepEqual(area.boundaryCells, expected);
});

test('cone coverage includes the origin and excludes cells behind it, beside it and past its tip', () => {
  const map = { grid: 'square', width: 7, height: 5 } as const;
  const area = laserCoverage(map, { mode: 'cone' }, [
    { x: 1.5, y: 2.5 },
    { x: 5.5, y: 2.5 },
  ]);
  assert.deepEqual(
    area.cells.map(({ x, y }) => `${x},${y}`),
    ['3,1', '4,1', '1,2', '2,2', '3,2', '4,2', '5,2', '3,3', '4,3'],
  );
  const boundary = new Set(area.boundaryCells.map(({ x, y }) => `${x},${y}`));
  assert.ok(boundary.has('1,2'), 'the apex cuts the origin cell');
  assert.ok(boundary.has('2,1'), 'a side crosses the cell despite its center being outside');
  assert.ok(!boundary.has('4,2'), 'an interior cell');
  assert.ok(!boundary.has('0,2'), 'a cell behind the apex');
});

test('both hex layouts include centers on the cone edge after laser synchronization', () => {
  const view = { x: 0, y: 0, cellSize: 1 };
  for (const grid of ['hex', 'flat-hex'] as const) {
    const map = { grid, width: 6, height: 6 };
    const layout = layoutFor(map);
    const cell = (x: number, y: number) => (grid === 'hex' ? { x, y } : { x: y, y: x });
    const points = [layout.center(view, cell(2, 2)), layout.center(view, cell(4, 2))] as const;
    const expected = [cell(2, 2), cell(3, 1), cell(3, 2), cell(3, 3), cell(4, 2)];
    const stroke = decodeLaser(encodeLaser({ id: 1, mode: 'cone', points, done: true }));
    assert.equal(stroke?.mode, 'cone');
    const sent = laserCoverage(map, { mode: 'cone' }, points);
    assert.deepEqual(laserCoverage(map, { mode: 'cone' }, stroke.points), sent);
    assert.deepEqual(new Set(sent.cells), new Set(expected));
  }
});

test('auto-snapping picks the nearest center or vertex and recovers corners after quantization', () => {
  const view = { x: 0, y: 0, cellSize: 1 };
  for (const grid of ['square', 'hex', 'flat-hex'] as const) {
    const map = { grid, width: 5, height: 5 };
    const layout = layoutFor(map);
    const center = layout.center(view, { x: 2, y: 2 });
    const snappedCenter = snapLaserAnchor(layout, map, {
      x: center.x + 0.05,
      y: center.y - 0.04,
    });
    assert.equal(snappedCenter.kind, 'center');
    assert.ok(
      Math.hypot(snappedCenter.point.x - center.x, snappedCenter.point.y - center.y) < 1e-9,
    );

    const corner = layout.corners(view, { x: 2, y: 2 })[0]!;
    const snappedCorner = snapLaserAnchor(layout, map, {
      x: corner.x + 0.04,
      y: corner.y - 0.07,
    });
    assert.equal(snappedCorner.kind, 'vertex');
    assert.ok(
      Math.hypot(snappedCorner.point.x - corner.x, snappedCorner.point.y - corner.y) < 1e-9,
    );

    // Constraining to the starting anchor kind keeps endpoints on the same anchor type.
    const constrainedCenter = snapLaserAnchor(layout, map, corner, 'center');
    assert.equal(constrainedCenter.kind, 'center');
    const constrainedVertex = snapLaserAnchor(layout, map, center, 'vertex');
    assert.equal(constrainedVertex.kind, 'vertex');
    assert.ok(
      Math.hypot(constrainedVertex.point.x - center.x, constrainedVertex.point.y - center.y) > 0.4,
    );

    const stroke = decodeLaser(
      encodeLaser({
        id: 1,
        mode: 'circle',
        points: [snappedCorner.point, { x: 4, y: 3 }],
        done: true,
      }),
    );
    assert.equal(stroke?.mode, 'circle');
    const {
      endpoints: [restored],
      cells,
      boundaryCells,
    } = laserCoverage(map, stroke, stroke.points);
    const local = laserCoverage(map, { mode: 'circle' }, [snappedCorner.point, { x: 4, y: 3 }]);
    assert.ok(Math.hypot(restored.x - corner.x, restored.y - corner.y) < 1e-9);
    assert.deepEqual(cells, local.cells);
    assert.deepEqual(boundaryCells, local.boundaryCells);
  }
});

test('a vertex-anchored circle can be centered on four neighboring square cells', () => {
  const map = { grid: 'square', width: 5, height: 5 } as const;
  const area = laserCoverage(map, { mode: 'circle' }, [
    { x: 1.1, y: 1.1 },
    { x: 2.1, y: 1.1 },
  ]);
  assert.deepEqual(area.endpoints, [
    { x: 1, y: 1 },
    { x: 2, y: 1 },
  ]);
  assert.deepEqual(area.cells, [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
  ]);
});

test('the cone angle changes which cells are filled and marked at the boundary', () => {
  const map = { grid: 'square', width: 7, height: 6 } as const;
  const points = [
    { x: 1, y: 2 },
    { x: 5, y: 2 },
  ] as const;
  const target = { x: 2, y: 0 };
  const narrow = laserCoverage(map, { mode: 'cone', angle: 30 }, points);
  const wide = laserCoverage(map, { mode: 'cone', angle: 120 }, points);
  assert.ok(!narrow.cells.some(({ x, y }) => x === target.x && y === target.y));
  assert.ok(!narrow.boundaryCells.some(({ x, y }) => x === target.x && y === target.y));
  assert.ok(wide.cells.some(({ x, y }) => x === target.x && y === target.y));
  assert.ok(wide.boundaryCells.some(({ x, y }) => x === target.x && y === target.y));
});

test('laserShapeDistance measures ruler steps and rounded Euclidean radius/length for shapes', () => {
  assert.equal(
    laserShapeDistance(
      'ruler',
      [
        { x: 0.5, y: 0.5 },
        { x: 3.5, y: 0.5 },
      ],
      4,
    ),
    3,
  );
  assert.equal(
    laserShapeDistance(
      'circle',
      [
        { x: 1, y: 1 },
        { x: 1, y: 1 },
      ],
      0,
    ),
    null,
  );
  assert.equal(
    laserShapeDistance(
      'circle',
      [
        { x: 1, y: 1 },
        { x: 4, y: 5 },
      ],
      0,
    ),
    5,
  );
  assert.equal(
    laserShapeDistance(
      'cone',
      [
        { x: 0.5, y: 0.5 },
        { x: 1.5, y: 1.5 },
      ],
      0,
    ),
    1.4,
  );
});

test('laserShapeLabel appends the rounded cone angle for cones only', () => {
  const format = (count: number) => `${count} cells`;
  assert.equal(laserShapeLabel({ mode: 'ruler' }, 3, format), '3 cells');
  assert.equal(laserShapeLabel({ mode: 'circle' }, 2.5, format), '2.5 cells');
  assert.equal(laserShapeLabel({ mode: 'cone' }, 4, format), '4 cells · 60°');
  assert.equal(laserShapeLabel({ mode: 'cone', angle: 53.13 }, 4.5, format), '4.5 cells · 53.1°');
});

describe('LaserTracker lifecycle', () => {
  test('subscribers hear about own and peer strokes until they unsubscribe', () => {
    const tracker = new LaserTracker();
    const stroke = { id: 1, points: [{ x: 1, y: 1 }], done: false };
    let seen = 0;
    const unsubscribe = tracker.subscribe(() => {
      seen = tracker.snapshot(0).lines.length;
    });
    tracker.upsert('self', stroke, '#1d4ed8', 0);
    assert.equal(seen, 1);
    tracker.reconcilePeers([{ id: 'conn-1', color: '#1d4ed8', label: 'Alice', stroke }], 0);
    assert.equal(seen, 2);
    unsubscribe();
    tracker.upsert('self', { ...stroke, id: 2 }, '#1d4ed8', 0);
    assert.equal(seen, 2);
  });

  const line = [
    { x: 1, y: 1 },
    { x: 3, y: 2 },
  ];

  test('a peer shape fades as one mark and stays independent of a following freehand stroke', () => {
    const tracker = new LaserTracker();
    const peer = { id: 'conn-1', color: '#1d4ed8', label: 'Alice' };
    const points = [
      { x: 1, y: 1 },
      { x: 3, y: 2 },
    ] as const;
    tracker.reconcilePeers(
      [{ ...peer, stroke: { id: 1, mode: 'circle', points, done: false } }],
      0,
    );
    assert.deepEqual(tracker.snapshot(0).shapes, [
      { mark: { id: 1, mode: 'circle', points, done: false }, color: peer.color, alpha: 1 },
    ]);
    assert.equal(tracker.snapshot(0).lines.length, 0);

    tracker.reconcilePeers(
      [{ ...peer, stroke: { id: 2, points: [points[1], { x: 5, y: 2 }], done: false } }],
      10,
    );
    const faded = tracker.snapshot(10 + LASER_HOLD_MS + LASER_FADE_MS / 2);
    assert.equal(faded.shapes[0]?.alpha, 0.5);
    assert.equal(faded.lines[0]?.fade, 0);
    assert.equal(tracker.snapshot(10 + LASER_HOLD_MS + LASER_FADE_MS).shapes.length, 0);
  });

  test('holds then fades out a finished stroke from tail to head', () => {
    const tracker = new LaserTracker();
    tracker.upsert('self', { id: 1, points: line, done: false }, '#dc2626', 0);
    assert.equal(tracker.snapshot(5000).lines[0]?.fade, 0);

    tracker.upsert('self', { id: 1, points: line, done: true }, '#dc2626', 5000);
    assert.equal(tracker.snapshot(5000 + LASER_HOLD_MS).lines[0]?.fade, 0);
    const mid = tracker.snapshot(5000 + LASER_HOLD_MS + LASER_FADE_MS / 2).lines[0]!;
    assert.equal(mid.fade, 0.5);
    assert.equal(mid.startFrac, 0);
    assert.equal(mid.endFrac, 1);
    assert.equal(laserTailAlpha(0, mid.fade), 0);
    assert.ok(laserTailAlpha(0.5, mid.fade) > 0 && laserTailAlpha(0.5, mid.fade) < 1);
    assert.equal(laserTailAlpha(1, mid.fade), 1);
    assert.equal(tracker.snapshot(5000 + LASER_HOLD_MS + LASER_FADE_MS).lines.length, 0);
  });

  test('fades separate strokes independently without resurrecting faded ones', () => {
    const tracker = new LaserTracker();
    tracker.upsert('self', { id: 1, points: line, done: true }, '#dc2626', 0);

    const t2 = LASER_HOLD_MS + LASER_FADE_MS * 0.5;
    tracker.upsert(
      'self',
      {
        id: 2,
        points: [
          { x: 4, y: 4 },
          { x: 6, y: 5 },
        ],
        done: false,
      },
      '#dc2626',
      t2,
    );

    const frame = tracker.snapshot(t2);
    assert.equal(frame.lines.length, 2);
    assert.equal(frame.lines[0]?.fade, 0.5);
    assert.equal(frame.lines[1]?.fade, 0);

    const afterStroke1 = tracker.snapshot(LASER_HOLD_MS + LASER_FADE_MS);
    assert.equal(afterStroke1.lines.length, 1);
    assert.equal(afterStroke1.lines[0]?.fade, 0);
  });

  test('chains continuous auto-split segments into a single fading stroke', () => {
    const tracker = new LaserTracker();
    tracker.upsert('self', { id: 1, points: line, done: false }, '#dc2626', 0);
    tracker.upsert(
      'self',
      {
        id: 2,
        points: [
          { x: 3, y: 2 },
          { x: 5, y: 3 },
        ],
        done: false,
      },
      '#dc2626',
      1000,
    );
    const activeFrame = tracker.snapshot(5000);
    assert.equal(activeFrame.lines.length, 2);
    assert.equal(activeFrame.lines[0]?.fade, 0);
    assert.equal(activeFrame.lines[1]?.fade, 0);

    tracker.upsert(
      'self',
      {
        id: 2,
        points: [
          { x: 3, y: 2 },
          { x: 5, y: 3 },
        ],
        done: true,
      },
      '#dc2626',
      5000,
    );
    const earlyFade = tracker.snapshot(5000 + LASER_HOLD_MS + LASER_FADE_MS * 0.3);
    assert.equal(earlyFade.lines.length, 2);
    assert.equal(earlyFade.lines[0]?.startFrac, 0);
    assert.equal(earlyFade.lines[0]?.endFrac, 0.5);
    assert.equal(earlyFade.lines[1]?.startFrac, 0.5);
    assert.equal(earlyFade.lines[1]?.endFrac, 1);
    const lateFade = tracker.snapshot(5000 + LASER_HOLD_MS + LASER_FADE_MS * 0.7);
    assert.equal(lateFade.lines.length, 1);
    assert.equal(lateFade.lines[0]?.startFrac, 0.5);
  });

  test('promotes completed taps to pings and ignores repeated snapshots', () => {
    const tracker = new LaserTracker();
    const peer = {
      id: 'conn-1',
      color: '#1d4ed8',
      label: 'Alice',
      stroke: { id: 1, points: [{ x: 2, y: 3 }], done: true },
    };
    tracker.reconcilePeers([peer], 100);
    assert.equal(tracker.snapshot(100).pings.length, 1);
    assert.equal(tracker.snapshot(100).lines.length, 0);

    tracker.reconcilePeers([peer], 100 + LASER_PING_MS + 100);
    assert.equal(tracker.snapshot(100 + LASER_PING_MS + 100).pings.length, 0);
  });

  test('shows at most one label per peer on their latest visible mark and none for self', () => {
    const tracker = new LaserTracker();
    tracker.upsert('self', { id: 1, points: line, done: true }, '#dc2626', 0);
    assert.equal(tracker.snapshot(0).labels.length, 0);

    tracker.reconcilePeers(
      [
        {
          id: 'conn-1',
          color: '#1d4ed8',
          label: 'Alice',
          stroke: { id: 1, points: line, done: true },
        },
      ],
      100,
    );
    tracker.reconcilePeers(
      [
        {
          id: 'conn-1',
          color: '#1d4ed8',
          label: 'Alice',
          stroke: {
            id: 2,
            points: [
              { x: 4, y: 4 },
              { x: 7, y: 8 },
            ],
            done: true,
          },
        },
      ],
      300,
    );
    const frame = tracker.snapshot(300);
    assert.equal(frame.lines.length, 3);
    assert.deepEqual(frame.labels, [
      {
        id: 'conn-1',
        point: { x: 7, y: 8 },
        color: '#1d4ed8',
        label: 'Alice',
        alpha: 1,
        kind: 'line',
      },
    ]);

    tracker.reconcilePeers(
      [
        {
          id: 'conn-1',
          color: '#1d4ed8',
          label: 'Alice',
          stroke: { id: 3, points: [{ x: 9, y: 9 }], done: true },
        },
      ],
      500,
    );
    assert.deepEqual(tracker.snapshot(500).labels, [
      {
        id: 'conn-1',
        point: { x: 9, y: 9 },
        color: '#1d4ed8',
        label: 'Alice',
        alpha: 1,
        kind: 'ping',
      },
    ]);

    const afterPing = tracker.snapshot(500 + LASER_PING_MS + 10);
    assert.equal(afterPing.labels.length, 1);
    assert.equal(afterPing.labels[0]?.kind, 'line');
    assert.deepEqual(afterPing.labels[0]?.point, { x: 7, y: 8 });
  });

  test('gracefully fades active strokes when a peer disconnects', () => {
    const tracker = new LaserTracker();
    tracker.reconcilePeers(
      [
        {
          id: 'conn-1',
          color: '#1d4ed8',
          label: 'Alice',
          stroke: { id: 1, points: line, done: false },
        },
      ],
      1000,
    );
    tracker.reconcilePeers([], 2000);
    assert.equal(tracker.snapshot(2000 + LASER_HOLD_MS).lines[0]?.fade, 0);
    assert.equal(tracker.snapshot(2000 + LASER_HOLD_MS + LASER_FADE_MS).lines.length, 0);
  });

  test('caps strokes per sender', () => {
    const tracker = new LaserTracker();
    for (let i = 1; i <= MAX_STROKES_PER_SENDER + 3; i++) {
      tracker.upsert('self', { id: i, points: line, done: true }, '#dc2626', i * 100);
    }
    assert.equal(tracker.snapshot(1500).lines.length, MAX_STROKES_PER_SENDER);
  });

  test('applies geometry updates even when compaction keeps the same point count', () => {
    const tracker = new LaserTracker();
    tracker.upsert(
      'self',
      {
        id: 1,
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 2, y: 0 },
        ],
        done: false,
      },
      '#dc2626',
      0,
    );
    tracker.upsert(
      'self',
      {
        id: 1,
        points: [
          { x: 0, y: 0 },
          { x: 2, y: 0 },
          { x: 3, y: 0 },
        ],
        done: false,
      },
      '#dc2626',
      50,
    );
    assert.deepEqual(tracker.snapshot(50).lines[0]?.points.at(-1), { x: 3, y: 0 });
  });

  test('clears active state when a continuation arrives already marked done', () => {
    const tracker = new LaserTracker();
    tracker.reconcilePeers(
      [
        {
          id: 'conn-1',
          color: '#1d4ed8',
          label: 'Alice',
          stroke: { id: 1, points: line, done: false },
        },
      ],
      100,
    );
    tracker.reconcilePeers(
      [
        {
          id: 'conn-1',
          color: '#1d4ed8',
          label: 'Alice',
          stroke: {
            id: 2,
            points: [
              { x: 3, y: 2 },
              { x: 5, y: 3 },
            ],
            done: true,
          },
        },
      ],
      200,
    );
    assert.equal(tracker.snapshot(200 + LASER_HOLD_MS).lines[0]?.fade, 0);
    assert.ok(tracker.snapshot(200 + LASER_HOLD_MS + LASER_FADE_MS * 0.5).lines[0]!.fade > 0);
    assert.equal(tracker.snapshot(200 + LASER_HOLD_MS + LASER_FADE_MS).lines.length, 0);
  });

  test('refreshes peer color and label on existing marks without resetting fade or replaying expired pings', () => {
    const tracker = new LaserTracker();
    tracker.reconcilePeers(
      [{ id: 'conn-1', color: '#4b5563', label: '', stroke: { id: 1, points: line, done: true } }],
      100,
    );
    assert.equal(tracker.snapshot(100).labels.length, 0);

    const midTime = 100 + LASER_HOLD_MS + LASER_FADE_MS * 0.5;
    tracker.reconcilePeers(
      [
        {
          id: 'conn-1',
          color: '#1d4ed8',
          label: 'Alice',
          stroke: { id: 1, points: line, done: true },
        },
      ],
      midTime,
    );
    const mid = tracker.snapshot(midTime);
    assert.equal(mid.lines[0]?.color, '#1d4ed8');
    assert.equal(mid.lines[0]?.fade, 0.5);
    assert.equal(mid.labels[0]?.label, 'Alice');

    tracker.reconcilePeers(
      [
        {
          id: 'conn-2',
          color: '#4b5563',
          label: '',
          stroke: { id: 1, points: [{ x: 2, y: 2 }], done: true },
        },
      ],
      1000,
    );
    tracker.reconcilePeers(
      [
        {
          id: 'conn-2',
          color: '#047857',
          label: 'Bob',
          stroke: { id: 1, points: [{ x: 2, y: 2 }], done: true },
        },
      ],
      1000 + LASER_PING_MS + 100,
    );
    assert.equal(tracker.snapshot(1000 + LASER_PING_MS + 100).pings.length, 0);
  });

  test('the name on a shape stays on the surface the shape is drawn on', () => {
    const tracker = new LaserTracker();
    const points = [
      { x: 1, y: 1 },
      { x: 4, y: 1 },
    ] as const;
    const stroke: LaserStroke = { id: 1, mode: 'ruler', points, done: false };
    tracker.reconcilePeers([{ id: 'conn-1', color: '#b91c1c', label: 'Alice', stroke }], 0);
    const [label] = tracker.snapshot(10).labels;
    assert.deepEqual(label?.point, points[1]);
    assert.deepEqual(label?.surfaceAt, points[0]);
  });
});
