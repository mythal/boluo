import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  LASER_FADE_MS,
  LASER_HOLD_MS,
  LASER_PING_MS,
  LaserTracker,
  MAX_LASER_POINTS,
  MAX_LASER_STATE_BYTES,
  MAX_STROKES_PER_SENDER,
  MIN_LASER_STEP,
  appendLaserPoint,
  decodeLaser,
  encodeLaser,
  laserTailAlpha,
  simplifyLaserPoints,
} from './laser';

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
      { id: 1, pt: [2_000_000, 0] },
      { id: 1, pt: Array.from({ length: (MAX_LASER_POINTS + 1) * 2 }, () => 1) },
    ]) {
      assert.equal(decodeLaser(invalid), null);
    }
  });
});

describe('LaserTracker lifecycle', () => {
  const line = [
    { x: 1, y: 1 },
    { x: 3, y: 2 },
  ];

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
});
