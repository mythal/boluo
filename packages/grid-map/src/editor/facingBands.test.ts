import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeFacingBands } from './facingBands';
import { layoutFor } from './layout';

describe('computeFacingBands', () => {
  it('places straight edge bands progressively inward and shorter from the matching square edge', () => {
    const layout = layoutFor({ grid: 'square' });
    const view = { x: 0, y: 0, cellSize: 50 };
    const center = layout.center(view, { x: 0, y: 0 });
    const corners = layout.corners(view, { x: 0, y: 0 });
    const result = computeFacingBands('square', 'N', corners, center, view.cellSize);
    assert.ok(result != null);
    assert.equal(result.edge.points.length, 2);
    assert.equal(result.edge.points[0]!.y, 0);
    assert.equal(result.edge.points[1]!.y, 0);
    assert.equal(result.bands.length, 3);
    const bandYs = result.bands.map((b) => b.points[0]!.y);
    const bandLengths = result.bands.map((b) => Math.abs(b.points[1]!.x - b.points[0]!.x));
    assert.ok(bandYs[0]! > 0 && bandYs[1]! > bandYs[0]! && bandYs[2]! > bandYs[1]!);
    assert.ok(bandYs[2]! < center.y);
    assert.ok(bandLengths[0]! > bandLengths[1]! && bandLengths[1]! > bandLengths[2]!);
  });

  it('builds nested inward L-corner strokes for square diagonals regardless of corner winding', () => {
    const layout = layoutFor({ grid: 'square' });
    const view = { x: 0, y: 0, cellSize: 50 };
    const center = layout.center(view, { x: 0, y: 0 });
    const cw = layout.corners(view, { x: 0, y: 0 });
    const ccw = [...cw].reverse();
    const clockwise = computeFacingBands('square', 'NE', cw, center, view.cellSize);
    const counterClockwise = computeFacingBands('square', 'NE', ccw, center, view.cellSize);
    assert.ok(clockwise != null && counterClockwise != null);
    assert.equal(clockwise.edge.points.length, 3);
    assert.deepEqual(clockwise.edge.points[1], { x: 50, y: 0 });
    assert.deepEqual(counterClockwise.edge.points[1], { x: 50, y: 0 });
    const firstVertex = clockwise.bands[0]!.points[1]!;
    const lastVertex = clockwise.bands[2]!.points[1]!;
    assert.ok(firstVertex.x < 50 && firstVertex.y > 0);
    assert.ok(lastVertex.x < firstVertex.x && lastVertex.y > firstVertex.y);
  });

  it('matches the right edge on both hex and flat-hex grids even with reversed winding', () => {
    for (const [grid, facing] of [
      ['hex', 'E'],
      ['flat-hex', 'N'],
    ] as const) {
      const layout = layoutFor({ grid });
      const view = { x: 0, y: 0, cellSize: 48 };
      const center = layout.center(view, { x: 1, y: 1 });
      const corners = layout.corners(view, { x: 1, y: 1 });
      const normal = computeFacingBands(grid, facing, corners, center, view.cellSize);
      const reversed = computeFacingBands(
        grid,
        facing,
        [...corners].reverse(),
        center,
        view.cellSize,
      );
      assert.ok(normal != null && reversed != null);
      const midNormal = {
        x: (normal.edge.points[0]!.x + normal.edge.points[1]!.x) / 2,
        y: (normal.edge.points[0]!.y + normal.edge.points[1]!.y) / 2,
      };
      const midReversed = {
        x: (reversed.edge.points[0]!.x + reversed.edge.points[1]!.x) / 2,
        y: (reversed.edge.points[0]!.y + reversed.edge.points[1]!.y) / 2,
      };
      assert.ok(Math.abs(midNormal.x - midReversed.x) < 1e-6);
      assert.ok(Math.abs(midNormal.y - midReversed.y) < 1e-6);
    }
  });

  it('returns null for facings that are invalid on hex grids', () => {
    const layout = layoutFor({ grid: 'hex' });
    const view = { x: 0, y: 0, cellSize: 48 };
    const center = layout.center(view, { x: 0, y: 0 });
    const corners = layout.corners(view, { x: 0, y: 0 });
    assert.equal(computeFacingBands('hex', 'N', corners, center, view.cellSize), null);
  });
});
