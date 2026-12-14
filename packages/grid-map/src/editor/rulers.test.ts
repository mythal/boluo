import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { createGridMap } from '../model';
import {
  computeHoverMarkers,
  computeRulerAnchor,
  computeRulerLayout,
  isInsideRulers,
  isMajorRulerTick,
  rulerHeaderSize,
  rulerMode,
  scaleMetrics,
  shouldShowScaleLabel,
} from './rulers';

describe('rulers', () => {
  test('uses single-row headers on square and 1-row hex maps, staggered headers on multi-row hex maps', () => {
    const square = createGridMap(10, 10, 'square');
    const hexSingle = createGridMap(10, 1, 'hex');
    const hexMulti = createGridMap(10, 10, 'hex');
    assert.deepEqual(rulerHeaderSize(square), { width: 30, height: 22 });
    assert.deepEqual(rulerHeaderSize(hexSingle), { width: 30, height: 22 });
    assert.deepEqual(rulerHeaderSize(hexMulti), { width: 30, height: 32 });
  });

  test('attaches flush to the map edges when inside the safe area', () => {
    const map = createGridMap(10, 8, 'square');
    const header = rulerHeaderSize(map);
    const rulers = computeRulerLayout(map, { cellSize: 32, x: 100, y: 80 }, 800, 600, {
      top: 40,
      left: 20,
    });
    assert.ok(rulers != null);
    assert.equal(rulers.colLayout, 'single');
    assert.equal(rulers.rowX, 100 - header.width);
    assert.equal(rulers.colY, 80 - header.height);
    assert.deepEqual(rulers.colStrip, {
      start: 100,
      end: 420,
      first: 0,
      last: 9,
      stuck: false,
    });
    assert.deepEqual(rulers.rowStrip, {
      start: 80,
      end: 336,
      first: 0,
      last: 7,
      stuck: false,
    });
  });

  test('computes staggered doubled-column layout and hit-testing for hex maps', () => {
    const map = createGridMap(6, 4, 'hex');
    const header = rulerHeaderSize(map);
    const cellSize = 32;
    const rulers = computeRulerLayout(map, { cellSize, x: 100, y: 80 }, 800, 600, {
      top: 20,
      left: 20,
    });
    assert.ok(rulers != null);
    assert.equal(rulers.grid, 'hex');
    assert.equal(rulers.colLayout, 'staggered');
    assert.equal(rulers.headerHeight, 32);
    assert.equal(rulers.rowX, 100 - header.width);
    assert.equal(rulers.colY, 80 - header.height);
    assert.deepEqual(rulers.colStrip, {
      start: 100,
      end: 100 + 6.5 * cellSize,
      first: 0,
      last: 11,
      stuck: false,
    });
    assert.equal(rulers.rowStrip?.first, 0);
    assert.equal(rulers.rowStrip?.last, 3);
    assert.equal(rulers.rowStrip?.stuck, false);
    assert.deepEqual(rulers.mode, { kind: 'cells', fontSize: 10 });

    assert.equal(isInsideRulers(rulers, 120, 52), true);
    assert.equal(isInsideRulers(rulers, 120, 74), true);
    assert.equal(isInsideRulers(rulers, 120, 82), false);
  });

  test('uses a single-row even-column strip on 1-row hex maps', () => {
    const singleRow = createGridMap(4, 1, 'hex');
    const singleRulers = computeRulerLayout(singleRow, { cellSize: 32, x: 100, y: 80 }, 800, 600);
    assert.ok(singleRulers != null);
    assert.equal(singleRulers.colLayout, 'single');
    assert.equal(singleRulers.headerHeight, 22);
    assert.equal(singleRulers.colStrip?.first, 0);
    assert.equal(singleRulers.colStrip?.last, 6);
  });

  test('sticks to safe insets when panned into the map interior', () => {
    const map = createGridMap(40, 30, 'square');
    const header = rulerHeaderSize(map);
    const rulers = computeRulerLayout(map, { cellSize: 32, x: -200, y: -150 }, 800, 600, {
      top: 56,
      left: 240,
    });
    assert.ok(rulers != null);
    assert.equal(rulers.rowX, 240);
    assert.equal(rulers.colY, 56);
    assert.deepEqual(rulers.mode, { kind: 'cells', fontSize: 11 });
    assert.ok(rulers.colStrip != null);
    assert.ok(rulers.rowStrip != null);
    assert.equal(rulers.colStrip.stuck, true);
    assert.equal(rulers.rowStrip.stuck, true);
    assert.equal(rulers.colStrip.start, 240 + header.width);
    assert.equal(rulers.colStrip.end, 800);
    assert.equal(rulers.rowStrip.start, 56 + header.height);
    assert.equal(rulers.rowStrip.end, 600);
    assert.equal(rulers.colStrip.first, Math.floor((240 + header.width - -200) / 32));
    assert.equal(rulers.rowStrip.first, Math.floor((56 + header.height - -150) / 32));
  });

  test('slides off cleanly and returns null once the map leaves the safe area', () => {
    const map = createGridMap(10, 10, 'square');
    assert.equal(
      computeRulerLayout(map, { cellSize: 32, x: 100, y: -400 }, 800, 600, { top: 56, left: 0 }),
      null,
    );
    const tiny = createGridMap(1, 1, 'square');
    const header = rulerHeaderSize(tiny);
    const tinyRulers = computeRulerLayout(tiny, { cellSize: 8, x: 100, y: 100 }, 800, 600, {
      top: 40,
      left: 0,
    });
    assert.ok(tinyRulers != null);
    assert.equal(tinyRulers.colY, 100 - header.height);
    assert.equal(tinyRulers.rowX, 100 - header.width);
  });

  test('hides both anchor and layout when only a corner-sized sliver remains in the safe area', () => {
    const map = createGridMap(10, 10, 'square');
    const sliverView = { cellSize: 32, x: -105, y: -260 };
    const safe = { top: 50, left: 200 };
    assert.equal(computeRulerLayout(map, sliverView, 800, 600, safe), null);
    assert.equal(computeRulerAnchor(map, sliverView, 800, 600, safe), null);
  });

  test('hit-tests corner, column strip, and row strip without catching map cells', () => {
    const map = createGridMap(20, 20, 'square');
    const rulers = computeRulerLayout(map, { cellSize: 32, x: -100, y: -100 }, 800, 600, {
      top: 50,
      left: 200,
    });
    assert.ok(rulers != null);
    assert.equal(isInsideRulers(rulers, 205, 55), true);
    assert.equal(isInsideRulers(rulers, 300, 55), true);
    assert.equal(isInsideRulers(rulers, 210, 120), true);
    assert.equal(isInsideRulers(rulers, 300, 120), false);
    assert.equal(isInsideRulers(rulers, 100, 55), false);
  });

  test('uses per-cell mode while grid lines are visible and scale ticks below 12px', () => {
    assert.deepEqual(rulerMode(24, 9, 'single'), { kind: 'cells', fontSize: 11 });
    assert.deepEqual(rulerMode(16, 9, 'single'), { kind: 'cells', fontSize: 10 });
    assert.deepEqual(rulerMode(12, 39, 'single'), { kind: 'cells', fontSize: 9 });
    assert.deepEqual(rulerMode(24, 19, 'staggered'), { kind: 'cells', fontSize: 10 });
    assert.deepEqual(rulerMode(14, 19, 'staggered'), { kind: 'cells', fontSize: 9 });

    const narrow = rulerMode(10, 25, 'single');
    const wide = rulerMode(10, 26, 'single');
    assert.equal(narrow.kind, 'scale');
    assert.equal(wide.kind, 'scale');
    assert.equal(wide.fontSize, 9);
    assert.ok(wide.colClearance > narrow.colClearance);
    assert.equal(isMajorRulerTick(0), true);
    assert.equal(isMajorRulerTick(1), false);
    assert.equal(isMajorRulerTick(4), true);
    assert.equal(isMajorRulerTick(9), true);
    assert.equal(isMajorRulerTick(9, 10), true);
    assert.equal(isMajorRulerTick(4, 10), false);

    assert.equal(shouldShowScaleLabel(5, 10, 5, wide.colClearance), true);
    assert.equal(shouldShowScaleLabel(4, 10, 5, wide.colClearance), false);
    assert.equal(shouldShowScaleLabel(0, 10, 5, wide.colClearance), true);
    assert.equal(shouldShowScaleLabel(9, 10, 5, wide.colClearance), true);
    assert.equal(shouldShowScaleLabel(6, 10, 5, wide.colClearance), false);
  });

  test('places 1-row hex scale ticks on every fifth even column', () => {
    const wide = rulerMode(10, 26, 'single');
    assert.equal(wide.kind, 'scale');

    const singleHexTicks = [0, 2, 4, 6, 8, 10, 18].filter((col) => {
      const scale = scaleMetrics('doubled', 'single', 10, col, null);
      return isMajorRulerTick(scale.index, scale.step);
    });
    assert.deepEqual(singleHexTicks, [0, 8, 18]);

    const hoveredScale = scaleMetrics('doubled', 'single', 10, 8, 10);
    assert.equal(
      shouldShowScaleLabel(
        hoveredScale.index,
        hoveredScale.spacing,
        hoveredScale.hoverIndex,
        wide.colClearance,
        hoveredScale.step,
      ),
      false,
    );
  });

  test('hover markers align flush with A1 when unscrolled', () => {
    const map = createGridMap(10, 10, 'square');
    const view = { cellSize: 32, x: 100, y: 80 };
    const header = rulerHeaderSize(map);
    const anchor = computeRulerAnchor(map, view, 800, 600)!;
    const markers = computeHoverMarkers(view, 800, 600, anchor, { x: 0, y: 0 }, 8);
    assert.deepEqual(markers.col, {
      x: 100,
      y: 80 - header.height,
      width: 32,
      height: header.height,
      text: 'A',
      overlapsCell: false,
    });
    assert.deepEqual(markers.row, {
      x: 100 - header.width,
      y: 80,
      width: header.width,
      height: 32,
      text: '1',
      overlapsCell: false,
    });
  });

  test('hover markers track doubled hex columns and keep corner height aligned with axes', () => {
    const map = createGridMap(10, 10, 'hex');
    const view = { cellSize: 32, x: 100, y: 80 };
    const anchor = computeRulerAnchor(map, view, 800, 600)!;
    const layout = computeRulerLayout(map, view, 800, 600)!;
    assert.equal(anchor.headerHeight, layout.headerHeight);
    assert.equal(anchor.colY, layout.colY);

    const a1 = computeHoverMarkers(view, 800, 600, anchor, { x: 0, y: 0 }, 8);
    assert.equal(a1.col?.text, 'A');
    assert.equal(a1.col?.x, 100);
    assert.equal(a1.col?.y, 80 - 22);
    assert.equal(a1.col?.height, 22);
    assert.equal(a1.row?.text, '1');

    const b2 = computeHoverMarkers(view, 800, 600, anchor, { x: 0, y: 1 }, 8);
    assert.equal(b2.col?.text, 'B');
    assert.equal(b2.col?.x, 116);
    assert.equal(b2.row?.text, '2');

    const c1 = computeHoverMarkers(view, 800, 600, anchor, { x: 1, y: 0 }, 8);
    assert.equal(c1.col?.text, 'C');
    assert.equal(c1.col?.x, 132);

    const d2 = computeHoverMarkers(view, 800, 600, anchor, { x: 1, y: 1 }, 8);
    assert.equal(d2.col?.text, 'D');
    assert.equal(d2.col?.x, 148);
  });

  test('sticks the compact hex hover column chip flush to safe.top when panned', () => {
    const map = createGridMap(10, 10, 'hex');
    const view = { cellSize: 32, x: -100, y: -100 };
    const anchor = computeRulerAnchor(map, view, 800, 600, { top: 50, left: 40 })!;
    const marker = computeHoverMarkers(view, 800, 600, anchor, { x: 6, y: 6 }, 8);
    assert.equal(marker.col?.y, 50);
    assert.equal(marker.col?.height, 22);
  });

  test('hover markers stay clear of the corner toggle when stuck', () => {
    const map = createGridMap(40, 30, 'square');
    const view = { cellSize: 32, x: 0, y: 0 };
    const safe = { top: 50, left: 240 };
    const header = rulerHeaderSize(map);
    const anchor = computeRulerAnchor(map, view, 800, 600, safe)!;

    const corner = computeHoverMarkers(view, 800, 600, anchor, { x: 7, y: 1 }, 8);
    assert.ok(corner.col != null && corner.row != null);
    assert.ok(corner.col.x >= corner.row.x + header.width);
    assert.ok(corner.row.y >= corner.col.y + header.height);

    const nearLeft = computeHoverMarkers(view, 800, 600, anchor, { x: 7, y: 10 }, 8);
    assert.ok(nearLeft.col != null && nearLeft.row != null);
    assert.ok(nearLeft.col.x >= anchor.rowX + header.width);
    assert.equal(nearLeft.row.overlapsCell, true);

    const nearTop = computeHoverMarkers(view, 800, 600, anchor, { x: 15, y: 1 }, 8);
    assert.ok(nearTop.col != null && nearTop.row != null);
    assert.ok(nearTop.row.y >= anchor.colY + header.height);
  });

  test('omits the hover column marker when the hovered cell lies left of the safe area', () => {
    const map = createGridMap(40, 30, 'square');
    const view = { cellSize: 32, x: 0, y: 0 };
    const anchor = computeRulerAnchor(map, view, 800, 600, { top: 50, left: 240 })!;

    const underPanel = computeHoverMarkers(view, 800, 600, anchor, { x: 2, y: 10 }, 8);
    assert.equal(underPanel.col, null);
    assert.ok(underPanel.row != null);
    assert.equal(underPanel.row.text, '11');
    assert.equal(underPanel.row.overlapsCell, false);
  });

  test('hover markers stay inside the viewport when cells sit near the right or bottom edge', () => {
    const map = createGridMap(10, 10, 'square');
    const rightView = { cellSize: 96, x: 775, y: 100 };
    const rightAnchor = computeRulerAnchor(map, rightView, 800, 600)!;
    const rightMarker = computeHoverMarkers(rightView, 800, 600, rightAnchor, { x: 0, y: 0 }, 8);
    assert.ok(rightMarker.col != null);
    assert.ok(rightMarker.col.x >= rightAnchor.rowX + 30);
    assert.ok(rightMarker.col.x + rightMarker.col.width <= 800);

    const tightRightView = { cellSize: 96, x: 792, y: 100 };
    const tightRightAnchor = computeRulerAnchor(map, tightRightView, 800, 600)!;
    const tightRight = computeHoverMarkers(
      tightRightView,
      800,
      600,
      tightRightAnchor,
      { x: 0, y: 0 },
      8,
    );
    assert.ok(tightRight.col != null);
    assert.ok(tightRight.col.x + tightRight.col.width <= 800);

    const bottomView = { cellSize: 96, x: 100, y: 575 };
    const bottomAnchor = computeRulerAnchor(map, bottomView, 800, 600)!;
    const bottomMarker = computeHoverMarkers(bottomView, 800, 600, bottomAnchor, { x: 0, y: 0 }, 8);
    assert.ok(bottomMarker.row != null);
    assert.ok(bottomMarker.row.y >= bottomAnchor.colY + bottomAnchor.headerHeight);
    assert.ok(bottomMarker.row.y + bottomMarker.row.height <= 600);
  });

  test('hex row ruler still includes first and last rows when only their tips are visible', () => {
    const map = createGridMap(6, 4, 'hex');
    const cellSize = 32;
    // Only the top 3px of row 0's hex tip (0.25 * radius ≈ 4.6px) enters the bottom of the viewport.
    const topTip = computeRulerLayout(map, { cellSize, x: 100, y: 597 }, 800, 600);
    assert.ok(topTip?.rowStrip != null);
    assert.equal(topTip.rowStrip.first, 0);
    assert.equal(topTip.rowStrip.last, 0);

    // Only the bottom 3px of the last row's tip stays below the stuck column header.
    const mapHeight = (cellSize / Math.sqrt(3)) * (2 + 1.5 * 3);
    const bottomTip = computeRulerLayout(map, { cellSize, x: 100, y: 85 - mapHeight }, 800, 600, {
      top: 50,
      left: 0,
    });
    assert.ok(bottomTip?.rowStrip != null);
    assert.equal(bottomTip.rowStrip.first, 3);
    assert.equal(bottomTip.rowStrip.last, 3);
  });

  test('staggers the row header on flat-hex maps', () => {
    const map = createGridMap(4, 6, 'flat-hex');
    const header = rulerHeaderSize(map);
    assert.deepEqual(header, { width: 44, height: 22 });
    assert.deepEqual(rulerHeaderSize(createGridMap(1, 6, 'flat-hex')), { width: 30, height: 22 });
    const cellSize = 32;
    const rulers = computeRulerLayout(map, { cellSize, x: 100, y: 80 }, 800, 600);
    assert.ok(rulers != null);
    assert.equal(rulers.colLayout, 'single');
    assert.equal(rulers.rowLayout, 'staggered');
    assert.equal(rulers.rowX, 100 - header.width);
    assert.deepEqual(rulers.rowStrip, {
      start: 80,
      end: 80 + 6.5 * cellSize,
      first: 0,
      last: 11,
      stuck: false,
    });
    assert.equal(rulers.colStrip?.first, 0);
    assert.equal(rulers.colStrip?.last, 3);
    assert.equal(isInsideRulers(rulers, 100 - header.width + 2, 120), true);
    assert.equal(isInsideRulers(rulers, 102, 120), false);
  });

  test('hover markers track doubled rows on flat-hex maps', () => {
    const map = createGridMap(10, 10, 'flat-hex');
    const view = { cellSize: 32, x: 100, y: 80 };
    const anchor = computeRulerAnchor(map, view, 800, 600)!;
    const a1 = computeHoverMarkers(view, 800, 600, anchor, { x: 0, y: 0 }, 8);
    assert.equal(a1.col?.text, 'A');
    assert.equal(a1.row?.text, '1');
    assert.equal(a1.row?.x, 100 - 30);
    assert.equal(a1.row?.y, 80);
    const b2 = computeHoverMarkers(view, 800, 600, anchor, { x: 1, y: 0 }, 8);
    assert.equal(b2.col?.text, 'B');
    assert.equal(b2.row?.text, '2');
    assert.equal(b2.row?.y, 96);
  });
});
