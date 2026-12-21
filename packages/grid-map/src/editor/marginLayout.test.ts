import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { createGridMap } from '../model';
import {
  type CellLeaderTarget,
  type MarginRailsLayoutInput,
  NOTE_SLOT_GAP,
  NOTE_SLOT_HEIGHT,
  NOTE_SWATCH_VISIBLE_WIDTH,
  NOTE_VISIBLE_HEIGHT,
  PILL_SLOT_GAP,
  PILL_SLOT_HEIGHT,
  PILL_WIDTH,
  RAIL_WIDTH,
  compareMarginRailEntries,
  computeBottomNoteLeader,
  computeMarginLeader,
  computeMarginRails,
  fitAreaForMarginNotes,
  locateAreaForMarginMode,
  marginRailMode,
  resolveMarginCardRect,
  resolveOverflowPillRect,
} from './marginLayout';

const target = (x: number, y: number): CellLeaderTarget => ({
  cellRect: { x, y, width: 32, height: 32 },
  corners: [
    { x, y },
    { x: x + 32, y },
    { x: x + 32, y: y + 32 },
    { x, y: y + 32 },
  ],
});

const railsFor = (
  input: Omit<MarginRailsLayoutInput, 'hudBounds' | 'isInView'> & Partial<MarginRailsLayoutInput>,
) =>
  computeMarginRails({
    hudBounds: input.canvasBounds,
    isInView: () => true,
    ...input,
    entries: [...input.entries].sort(compareMarginRailEntries),
  });

describe('computeBottomNoteLeader', () => {
  test('connects target cells to the top edge of the bottom card and skips overlapping cells', () => {
    const cardRect = { x: 8, y: 540, width: 359, height: 80 };
    const clear = computeBottomNoteLeader(cardRect, [target(160, 240)]);
    assert.ok(clear != null);
    assert.equal(clear.starts.length, 1);
    assert.equal(clear.end.y, cardRect.y);

    const overlapping = computeBottomNoteLeader(cardRect, [target(160, 550)]);
    assert.equal(overlapping, null);
  });
});

describe('computeMarginRails', () => {
  const canvasBounds = { x: 0, y: 50, width: 1260, height: 700 };
  const mapRect = { x: 280, y: 120, width: 700, height: 460 };

  test('places fixed-width dual rails outside mapRect with active-layer entries sorted first', () => {
    const rails = railsFor({
      mapWidth: 24,
      mapRect,
      canvasBounds,
      entries: [
        { key: 'otherTop', mapX: 4, mapY: 1, onActiveLayer: false },
        { key: 'activeB', mapX: 4, mapY: 8, onActiveLayer: true },
        { key: 'activeA', mapX: 5, mapY: 4, onActiveLayer: true },
        { key: 'rightNote', mapX: 20, mapY: 6, onActiveLayer: true },
      ],
    });
    assert.equal(rails.length, 2);
    const left = rails.find((rail) => rail.side === 'left')!;
    const right = rails.find((rail) => rail.side === 'right')!;

    assert.deepEqual(
      left.items.map((item) => item.key),
      ['activeA', 'activeB', 'otherTop'],
    );
    assert.deepEqual(
      left.items.map((item) => item.top),
      [0, NOTE_SLOT_HEIGHT + NOTE_SLOT_GAP, (NOTE_SLOT_HEIGHT + NOTE_SLOT_GAP) * 2],
    );
    assert.deepEqual(
      right.items.map((item) => item.key),
      ['rightNote'],
    );
    assert.equal(left.width, RAIL_WIDTH);
    assert.equal(right.width, RAIL_WIDTH);
    assert.equal(left.kind, 'notes');
    assert.equal(right.kind, 'notes');
    assert.equal(left.x + left.width, mapRect.x - 20);
    assert.equal(right.x, mapRect.x + mapRect.width + 20);
    assert.equal(left.y, mapRect.y);
    assert.equal(right.y, mapRect.y);
  });

  test('keeps fixed 220px width while swatch is visible (>= 28px) and collapses below 28px', () => {
    const canvas = { x: 0, y: 100, width: 820, height: 700 };
    const atThreshold = railsFor({
      mapWidth: 24,
      mapRect: {
        x: 820 - 8 - 20 - NOTE_SWATCH_VISIBLE_WIDTH - 700,
        y: 160,
        width: 700,
        height: 400,
      },
      canvasBounds: canvas,
      entries: [{ key: 'r', mapX: 20, mapY: 8, onActiveLayer: true }],
    });
    assert.equal(atThreshold[0]!.kind, 'notes');
    assert.equal(atThreshold[0]!.width, RAIL_WIDTH);

    const pastThreshold = railsFor({
      mapWidth: 24,
      mapRect: {
        x: 820 - 8 - 20 - (NOTE_SWATCH_VISIBLE_WIDTH - 1) - 700,
        y: 160,
        width: 700,
        height: 400,
      },
      canvasBounds: canvas,
      entries: [{ key: 'r', mapX: 20, mapY: 8, onActiveLayer: true }],
    });
    assert.equal(pastThreshold[0]!.kind, 'pills');
    const pillRight = pastThreshold[0]!.x + pastThreshold[0]!.width;
    assert.equal(pillRight, canvas.width + 4);
  });

  test('collapses the entire rail uniformly when horizontally occluded (even items below mapBottom)', () => {
    const canvas = { x: 0, y: 50, width: 820, height: 800 };
    const rails = railsFor({
      mapWidth: 24,
      mapRect: { x: -40, y: 80, width: 900, height: 140 },
      canvasBounds: canvas,
      entries: [
        { key: 'a', mapX: 4, mapY: 2, onActiveLayer: true },
        { key: 'b', mapX: 4, mapY: 8, onActiveLayer: true },
        { key: 'c', mapX: 4, mapY: 12, onActiveLayer: false },
        { key: 'd', mapX: 4, mapY: 14, onActiveLayer: false },
      ],
    });
    const left = rails[0]!;
    assert.equal(left.kind, 'pills');
    assert.equal(left.items.length, 4);
  });

  test('places HUD pills inside hudBounds with compact stride while collapse stays driven by canvasBounds', () => {
    const canvas = { x: 0, y: 0, width: 1000, height: 700 };
    const hudBounds = { x: 276, y: 56, width: 724, height: 590 };
    const notesRail = railsFor({
      mapWidth: 24,
      mapRect: { x: 300, y: 120, width: 700, height: 460 },
      canvasBounds: canvas,
      hudBounds,
      entries: [{ key: 'l', mapX: 4, mapY: 4, onActiveLayer: true }],
    });
    assert.equal(notesRail[0]!.kind, 'notes');
    assert.equal(notesRail[0]!.x, 300 - 20 - RAIL_WIDTH);

    const pillsRails = railsFor({
      mapWidth: 24,
      mapRect: { x: -200, y: -600, width: 1600, height: 1200 },
      canvasBounds: canvas,
      hudBounds,
      entries: [
        { key: 'l1', mapX: 4, mapY: 4, onActiveLayer: true },
        { key: 'l2', mapX: 4, mapY: 13, onActiveLayer: true },
        { key: 'r1', mapX: 20, mapY: 13, onActiveLayer: true },
      ],
    });
    const left = pillsRails.find((r) => r.side === 'left')!;
    const right = pillsRails.find((r) => r.side === 'right')!;
    assert.equal(left.kind, 'pills');
    assert.equal(left.x, hudBounds.x - 4);
    assert.equal(left.y, hudBounds.y + 8);
    assert.deepEqual(
      left.items.map((i) => i.top),
      [0, PILL_SLOT_HEIGHT + PILL_SLOT_GAP],
    );
    assert.equal(right.kind, 'pills');
    assert.equal(right.y, hudBounds.y + 8);
  });

  test('merges off-viewport pills into overflow only when collapsed to pills', () => {
    const canvas = { x: 0, y: 0, width: 1000, height: 700 };
    const entries = [
      { key: 'in1', mapX: 4, mapY: 4, onActiveLayer: true },
      { key: 'out1', mapX: 4, mapY: 8, onActiveLayer: true },
      { key: 'out2', mapX: 4, mapY: 12, onActiveLayer: false },
    ];

    const notesRail = railsFor({
      mapWidth: 24,
      mapRect: { x: 260, y: 120, width: 480, height: 400 },
      canvasBounds: canvas,
      entries,
    });
    assert.equal(notesRail[0]!.kind, 'notes');
    assert.equal(notesRail[0]!.items.length, 3);

    const pillsRail = railsFor({
      mapWidth: 24,
      mapRect: { x: -100, y: 120, width: 1200, height: 400 },
      canvasBounds: canvas,
      entries,
      isInView: (key) => key === 'in1',
    });
    assert.equal(pillsRail[0]!.kind, 'pills');
    assert.deepEqual(
      pillsRail[0]!.items.map((i) => i.key),
      ['in1'],
    );
    assert.deepEqual(pillsRail[0]!.overflow, {
      keys: ['out1', 'out2'],
      top: PILL_SLOT_HEIGHT + PILL_SLOT_GAP,
    });
  });

  test('leaves notes that run past the viewport in place while their cells are out of view', () => {
    const entries = Array.from({ length: 15 }, (_, i) => ({
      key: `n${i}`,
      mapX: 4,
      mapY: i % 16,
      onActiveLayer: i < 5,
    }));
    const rails = railsFor({
      mapWidth: 24,
      mapRect,
      canvasBounds: { x: 0, y: 50, width: 1260, height: 320 },
      entries,
      isInView: () => false,
    });
    assert.equal(rails.length, 1);
    assert.equal(rails[0]!.kind, 'notes');
    assert.equal(rails[0]!.items.length, 15);
  });

  describe('notes pushed out of the viewport vertically', () => {
    const stride = NOTE_SLOT_HEIGHT + NOTE_SLOT_GAP;
    const pillStride = PILL_SLOT_HEIGHT + PILL_SLOT_GAP;
    // The canvas spans y 50..750 and the HUD y 58..742.
    const wideCanvas = { x: 0, y: 50, width: 1400, height: 700 };
    const entries = Array.from({ length: 4 }, (_, i) => ({
      key: `n${i}`,
      mapX: 4,
      mapY: i,
      onActiveLayer: true,
    }));
    const leftRails = (mapY: number, isInView: (key: string) => boolean = () => true) =>
      railsFor({
        mapWidth: 24,
        mapRect: { x: 340, y: mapY, width: 700, height: 460 },
        canvasBounds: wideCanvas,
        entries,
        isInView,
      });
    const keys = (rail: { readonly items: readonly { readonly key: string }[] } | undefined) =>
      rail?.items.map((item) => item.key);

    test('keeps a note while a strip of it still shows', () => {
      const rails = leftRails(50 + NOTE_VISIBLE_HEIGHT - NOTE_SLOT_HEIGHT);
      assert.equal(rails.length, 1);
      assert.deepEqual(keys(rails[0]), ['n0', 'n1', 'n2', 'n3']);
    });

    test('turns only the notes that left through the top into pills held at the top', () => {
      const [notes, pills] = leftRails(50 + NOTE_VISIBLE_HEIGHT - NOTE_SLOT_HEIGHT - 1 - stride);
      assert.equal(notes!.kind, 'notes');
      // The notes themselves all stay where they are.
      assert.deepEqual(keys(notes), ['n0', 'n1', 'n2', 'n3']);
      assert.deepEqual(
        notes!.items.map((item) => item.top),
        [0, stride, stride * 2, stride * 3],
      );
      assert.equal(pills!.kind, 'pills');
      assert.equal(pills!.side, 'left');
      assert.equal(pills!.y, 58);
      assert.equal(pills!.x, notes!.x);
      assert.deepEqual(keys(pills), ['n0', 'n1']);
      assert.deepEqual(
        pills!.items.map((item) => item.top),
        [0, pillStride],
      );
    });

    test('holds the notes that left through the bottom at the bottom, in order', () => {
      const [notes, pills] = leftRails(750 - NOTE_VISIBLE_HEIGHT + 1 - stride * 2);
      assert.equal(notes!.items.length, 4);
      assert.deepEqual(keys(pills), ['n2', 'n3']);
      const bottoms = pills!.items.map((item) => pills!.y + item.top + PILL_SLOT_HEIGHT);
      assert.deepEqual(bottoms, [742 - pillStride, 742]);
    });

    test('keeps the pills inside the viewport when the notes run out of it', () => {
      const rails = railsFor({
        mapWidth: 24,
        mapRect: { x: 100, y: 50 - stride, width: 700, height: 460 },
        canvasBounds: wideCanvas,
        entries,
      });
      const pills = rails.find((rail) => rail.kind === 'pills')!;
      assert.equal(pills.x, -4);
    });

    test('leaves a note alone when none of its cells are in view', () => {
      const [notes, pills] = leftRails(50 - stride * 2, (key) => key !== 'n0');
      assert.equal(notes!.items.length, 4);
      assert.deepEqual(keys(pills), ['n1']);
    });

    test('collapses the whole rail when the pills do not fit', () => {
      const rails = railsFor({
        mapWidth: 24,
        mapRect: { x: 340, y: -2000, width: 700, height: 460 },
        canvasBounds: { x: 0, y: 50, width: 1400, height: 100 },
        entries,
      });
      assert.equal(rails.length, 1);
      assert.equal(rails[0]!.kind, 'pills');
      assert.ok(rails[0]!.kind === 'pills' && rails[0]!.overflow != null);
    });
  });

  test('builds a forked angled leader for multi-cell margin notes', () => {
    const leader = computeMarginLeader({ x: 1000, y: 240, width: 220, height: 52 }, 'right', [
      target(760, 180),
      target(800, 310),
    ]);
    assert.ok(leader != null);
    assert.equal(leader.starts.length, 2);
    assert.ok(leader.elbow != null);
    assert.equal(leader.end.x, 1000);
    assert.equal(leader.elbow.x, 988);
    assert.equal(leader.elbow.y, leader.end.y);

    const verticalLeader = computeMarginLeader({ x: 920, y: 240, width: 66, height: 28 }, 'right', [
      target(930, 120),
    ]);
    assert.ok(verticalLeader != null);
    assert.equal(verticalLeader.starts.length, 1);

    const overlapping = computeMarginLeader({ x: 920, y: 240, width: 66, height: 28 }, 'right', [
      target(930, 240),
    ]);
    assert.equal(overlapping, null);
  });
});

describe('marginRailMode, fitAreaForMarginNotes, and locateAreaForMarginMode', () => {
  const map = createGridMap(24, 16);

  test('leaves area untouched when map has no notes', () => {
    const area = { x: 200, y: 50, width: 1280, height: 760 };
    assert.deepEqual(fitAreaForMarginNotes(area, map, undefined, false), area);
  });

  test('uses dual mode on desktop/tablet (>= 420px) and none on phones (< 420px)', () => {
    assert.equal(marginRailMode(1280), 'dual');
    assert.equal(marginRailMode(420), 'dual');
    assert.equal(marginRailMode(419), 'none');
    assert.equal(marginRailMode(375), 'none');

    const wide = fitAreaForMarginNotes(
      { x: 200, y: 50, width: 1280, height: 760 },
      map,
      undefined,
      true,
    );
    assert.ok(wide.x > 200);
    assert.ok(wide.width < 1280);

    const tighterDesktop = { x: 280, y: 50, width: 540, height: 800 };
    assert.deepEqual(fitAreaForMarginNotes(tighterDesktop, map, undefined, true), tighterDesktop);

    const phoneArea = { x: 0, y: 50, width: 375, height: 660 };
    assert.deepEqual(fitAreaForMarginNotes(phoneArea, map, undefined, true), phoneArea);
  });

  test('insets locate corridor symmetrically in dual mode and reserves bottom callout space in none mode', () => {
    const area = { x: 100, y: 50, width: 800, height: 600 };
    const dualCorridor = locateAreaForMarginMode(area, 'dual');
    assert.ok(dualCorridor.x > area.x);
    assert.ok(dualCorridor.width < area.width);
    assert.equal(dualCorridor.height, area.height);

    const phoneArea = { x: 0, y: 50, width: 375, height: 600 };
    const phoneCorridor = locateAreaForMarginMode(phoneArea, 'none');
    assert.equal(phoneCorridor.x, phoneArea.x);
    assert.equal(phoneCorridor.width, phoneArea.width);
    assert.equal(phoneCorridor.height, 480);
  });
});

describe('resolveMarginCardRect and resolveOverflowPillRect', () => {
  test('computes uncollapsed note, right-aligned pill, clamped expanded/editing card, and overflow pill rects', () => {
    const canvas = { x: 0, y: 0, width: 1000, height: 700 };
    const hudBounds = { x: 260, y: 50, width: 740, height: 600 };

    const notesRails = railsFor({
      mapWidth: 24,
      mapRect: { x: 280, y: 120, width: 440, height: 400 },
      canvasBounds: canvas,
      hudBounds,
      entries: [{ key: 'n1', mapX: 20, mapY: 4, onActiveLayer: true }],
    });
    const noteRail = notesRails[0]!;
    const noteRect = resolveMarginCardRect(noteRail, noteRail.items[0]!);
    assert.deepEqual(noteRect, {
      x: noteRail.x,
      y: noteRail.y,
      width: RAIL_WIDTH,
      height: NOTE_SLOT_HEIGHT,
    });

    const pillRails = railsFor({
      mapWidth: 24,
      mapRect: { x: -100, y: 120, width: 1200, height: 400 },
      canvasBounds: canvas,
      hudBounds,
      entries: [
        { key: 'in1', mapX: 20, mapY: 4, onActiveLayer: true },
        { key: 'out1', mapX: 20, mapY: 8, onActiveLayer: true },
      ],
      isInView: (key) => key === 'in1',
    });
    const pillRail = pillRails[0]!;
    assert.equal(pillRail.kind, 'pills');

    const pillRect = resolveMarginCardRect(pillRail, pillRail.items[0]!);
    assert.deepEqual(pillRect, {
      x: pillRail.x + pillRail.width - PILL_WIDTH,
      y: pillRail.y,
      width: PILL_WIDTH,
      height: PILL_SLOT_HEIGHT,
    });

    const expandedRect = resolveMarginCardRect(pillRail, pillRail.items[0]!, {
      expanded: true,
    });
    assert.equal(expandedRect.width, RAIL_WIDTH);
    assert.ok(
      expandedRect.x + expandedRect.width <= pillRail.hudBounds.x + pillRail.hudBounds.width,
    );

    const overflowRect = resolveOverflowPillRect(pillRail);
    assert.deepEqual(overflowRect, {
      x: pillRail.x + pillRail.width - PILL_WIDTH,
      y: pillRail.y + PILL_SLOT_HEIGHT + PILL_SLOT_GAP,
      width: PILL_WIDTH,
      height: PILL_SLOT_HEIGHT,
    });

    const bottomNoteRails = railsFor({
      mapWidth: 24,
      mapRect: { x: 280, y: 580, width: 440, height: 100 },
      canvasBounds: canvas,
      hudBounds,
      entries: [{ key: 'bottom', mapX: 20, mapY: 14, onActiveLayer: true }],
    });
    const tallEdit = resolveMarginCardRect(bottomNoteRails[0]!, bottomNoteRails[0]!.items[0]!, {
      editing: true,
      editingHeight: 280,
    });
    assert.equal(tallEdit.height, 280);
    assert.equal(
      tallEdit.y + tallEdit.height,
      bottomNoteRails[0]!.hudBounds.y + bottomNoteRails[0]!.hudBounds.height,
    );
  });

  test('clamps expanded and editing card width to narrow HUD bounds', () => {
    const canvas = { x: 0, y: 0, width: 450, height: 600 };
    const narrowHud = { x: 260, y: 50, width: 190, height: 500 };
    const pillRails = railsFor({
      mapWidth: 24,
      mapRect: { x: -100, y: 120, width: 700, height: 400 },
      canvasBounds: canvas,
      hudBounds: narrowHud,
      entries: [{ key: 'n1', mapX: 20, mapY: 4, onActiveLayer: true }],
      isInView: () => true,
    });
    const rail = pillRails[0]!;
    const expanded = resolveMarginCardRect(rail, rail.items[0]!, { expanded: true });
    const editing = resolveMarginCardRect(rail, rail.items[0]!, { editing: true });

    assert.equal(expanded.width, rail.hudBounds.width);
    assert.ok(expanded.width < RAIL_WIDTH);
    assert.ok(expanded.x + expanded.width <= rail.hudBounds.x + rail.hudBounds.width);
    assert.equal(editing.width, rail.hudBounds.width);
    assert.ok(editing.x + editing.width <= rail.hudBounds.x + rail.hudBounds.width);
  });
});
