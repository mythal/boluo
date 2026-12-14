import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { type Rect, boxGlyph, boxShapes } from './boxDrawing';
import { SYMBOL_GROUPS } from './presets';

describe('box drawing', () => {
  test('parses the supported characters', () => {
    assert.deepEqual(boxGlyph('┌'), { kind: 'arms', weight: 'light', arms: ['right', 'down'] });
    assert.deepEqual(boxGlyph('╋'), {
      kind: 'arms',
      weight: 'heavy',
      arms: ['up', 'left', 'right', 'down'],
    });
    assert.deepEqual(boxGlyph('╩'), {
      kind: 'arms',
      weight: 'double',
      arms: ['up', 'left', 'right'],
    });
    assert.deepEqual(boxGlyph('╶'), { kind: 'arms', weight: 'light', arms: ['right'] });
    assert.deepEqual(boxGlyph('╭'), { kind: 'arc', arms: ['right', 'down'] });
    assert.deepEqual(boxGlyph('╳'), { kind: 'diagonal', lines: 'both' });
    assert.equal(boxGlyph('A'), null);
    assert.equal(boxGlyph('┌┐'), null);
    assert.equal(boxGlyph('╞'), null);
  });

  test('every line in the picker can be drawn', () => {
    const lines = SYMBOL_GROUPS.find(({ id }) => id === 'line')!;
    for (const symbol of lines.symbols) {
      assert.notEqual(boxGlyph(symbol), null, symbol);
    }
  });

  test('arms reach the middle of the cell edges, so neighbors join', () => {
    const { fill, cut } = boxShapes(boxGlyph('─')!, 100);
    assert.equal(cut.length, 0);
    const left = Math.min(...fill.map((rect) => rect.x));
    const right = Math.max(...fill.map((rect) => rect.x + rect.width));
    assert.equal(left, 0);
    assert.equal(right, 100);
    for (const rect of fill) assert.equal(rect.y + rect.height / 2, 50);
  });

  test('double lines are two rails with a gap down the middle that turn the corner', () => {
    const shapes = boxShapes(boxGlyph('╔')!, 100);
    const within = (rect: Rect, x: number, y: number) =>
      x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
    const inked = (x: number, y: number) =>
      shapes.fill.some((rect) => within(rect, x, y)) &&
      !shapes.cut.some((rect) => within(rect, x, y));
    assert.deepEqual(
      [40, 50, 60].map((y) => inked(90, y)),
      [true, false, true],
    );
    assert.deepEqual(
      [40, 50, 60].map((x) => inked(x, 90)),
      [true, false, true],
    );
    assert.equal(inked(40, 40), true);
    assert.equal(inked(50, 50), false);
    assert.equal(inked(50, 10), false);
    assert.equal(inked(10, 50), false);
  });

  test('a double arm closes its gap at a single-line join only', () => {
    const glyph = boxGlyph('║')!;
    const { fill, cut } = boxShapes(glyph, 40, ['up']);
    const centerInk = (y: number) => {
      const contains = (rect: Rect) =>
        rect.x <= 20 && 20 < rect.x + rect.width && rect.y <= y && y < rect.y + rect.height;
      return fill.some(contains) && !cut.some(contains);
    };
    assert.equal(centerInk(1), true);
    assert.equal(centerInk(10), false);
    assert.equal(centerInk(39), false);
  });

  test('diagonals run corner to corner, past the cell so that they end flush with its edges', () => {
    const { segments } = boxShapes(boxGlyph('╱')!, 40);
    assert.equal(segments.length, 1);
    const { x1, y1, x2, y2 } = segments[0]!;
    assert.ok(x1 < 0 && y1 > 40 && x2 > 40 && y2 < 0);
    assert.equal((x1 + x2) / 2, 20);
    assert.equal((y1 + y2) / 2, 20);
    assert.equal(boxShapes(boxGlyph('╳')!, 40).segments.length, 2);
  });

  test('a rounded corner is a circle around the corner it bends towards', () => {
    assert.deepEqual(boxShapes(boxGlyph('╭')!, 40).arc, { cx: 40, cy: 40, r: 20 });
    assert.deepEqual(boxShapes(boxGlyph('╯')!, 40).arc, { cx: 0, cy: 0, r: 20 });
  });
});
