import assert from 'node:assert/strict';
import test from 'node:test';
import type { MessageItem, PreviewItem } from '../../state/channel.types';
import {
  chatItemIndent,
  classifyDragCommit,
  computeDraggedIndent,
  computeRulerPointerX,
  neighborIndentForGuides,
  MAX_MESSAGE_INDENT,
  parseCssLengthPx,
  POINTER_REORDER_DEADZONE_STEPS,
  resolveDragIndent,
  stepKeyboardIndentX,
} from './messageIndent';

const msg = (indent?: number): MessageItem =>
  ({ type: 'MESSAGE', id: 'm', pos: 1, indent }) as MessageItem;

const editPreview = (indent?: number): PreviewItem =>
  ({
    type: 'PREVIEW',
    id: 'p',
    pos: 1,
    edit: { time: '2027-01-01T00:00:00Z', p: 1, q: 1 },
    original: msg(indent),
  }) as PreviewItem;

const draftPreview = (indent?: number): PreviewItem =>
  ({ type: 'PREVIEW', id: 'd', pos: 2, indent }) as PreviewItem;

test('chatItemIndent reads message indent, edit preview original indent, and draft preview indent', () => {
  assert.equal(chatItemIndent(null), null);
  assert.equal(chatItemIndent(msg()), 0);
  assert.equal(chatItemIndent(msg(3)), 3);
  assert.equal(chatItemIndent(editPreview(2)), 2);
  assert.equal(chatItemIndent(draftPreview()), 0);
  assert.equal(chatItemIndent(draftPreview(2)), 2);
});

test('neighborIndentForGuides suppresses updates for unindented rows and preserves null vs 0', () => {
  assert.equal(neighborIndentForGuides(msg(2), 0), null);
  assert.equal(neighborIndentForGuides(null, 2), null);
  assert.equal(neighborIndentForGuides(msg(0), 2), 0);
  assert.equal(neighborIndentForGuides(msg(4), 2), 2);
  assert.equal(neighborIndentForGuides(editPreview(1), 2), 1);
});

test('computeDraggedIndent requires a full step before changing level and clamps to 0..4', () => {
  assert.equal(computeDraggedIndent(1, 0, 24), 1);
  assert.equal(computeDraggedIndent(1, 23, 24), 1);
  assert.equal(computeDraggedIndent(1, -23, 24), 1);
  assert.equal(computeDraggedIndent(1, 24, 24), 2);
  assert.equal(computeDraggedIndent(1, -24, 24), 0);
  assert.equal(computeDraggedIndent(1, 200, 24), MAX_MESSAGE_INDENT);
  assert.equal(computeDraggedIndent(1, -200, 24), 0);
});

test('classifyDragCommit separates no-op, indent-only, move-only, and move+indent', () => {
  assert.deepEqual(
    classifyDragCommit({ sourceIndex: 0, targetIndex: 0, baseIndent: 1, targetIndent: 1 }),
    { type: 'NONE' },
  );
  assert.deepEqual(
    classifyDragCommit({ sourceIndex: 0, targetIndex: 0, baseIndent: 1, targetIndent: 2 }),
    { type: 'INDENT_ONLY', indent: 2 },
  );
  assert.deepEqual(
    classifyDragCommit({ sourceIndex: 0, targetIndex: 2, baseIndent: 1, targetIndent: 1 }),
    { type: 'MOVE' },
  );
  assert.deepEqual(
    classifyDragCommit({ sourceIndex: 0, targetIndex: 2, baseIndent: 1, targetIndent: 3 }),
    { type: 'MOVE', indent: 3 },
  );
});

test('keyboard steps past either end are ignored, so reversing responds immediately', () => {
  const initialX = 100;
  const stepPx = 24;
  const baseIndent = 1;
  const press = (currentX: number, direction: 1 | -1, times = 1): number => {
    let x = currentX;
    for (let i = 0; i < times; i++) {
      x = stepKeyboardIndentX({ initialX, currentX: x, baseIndent, direction, stepPx });
    }
    return x;
  };
  const indentAt = (x: number) => computeDraggedIndent(baseIndent, x - initialX, stepPx);

  const rightEnd = press(initialX, 1, MAX_MESSAGE_INDENT + 2);
  assert.equal(indentAt(rightEnd), MAX_MESSAGE_INDENT);
  assert.equal(indentAt(press(rightEnd, -1)), MAX_MESSAGE_INDENT - 1);

  const leftEnd = press(rightEnd, -1, MAX_MESSAGE_INDENT + 2);
  assert.equal(indentAt(leftEnd), 0);
  assert.equal(indentAt(press(leftEnd, 1)), 1);
});

test('every keyboard step changes the indent at a fractional position', () => {
  const initialX = 10 / 0.67;
  const x = stepKeyboardIndentX({ initialX, currentX: initialX, baseIndent: 0, direction: 1 });
  assert.ok(x - initialX < 24);
  assert.equal(computeDraggedIndent(0, x - initialX), 1);
});

test('parseCssLengthPx parses rem and px values from CSS variables', () => {
  assert.equal(parseCssLengthPx('1.5rem', 16), 24);
  assert.equal(parseCssLengthPx(' 1.5rem ', 20), 30);
  assert.equal(parseCssLengthPx('24px', 16), 24);
  assert.equal(parseCssLengthPx('', 16), null);
  assert.equal(parseCssLengthPx('0rem', 16), null);
  assert.equal(parseCssLengthPx('2em', 16), null);
});

const STEP_PX = 24;
const DEADZONE_PX = POINTER_REORDER_DEADZONE_STEPS * STEP_PX;
const draggedIndent = (deltaX: number) =>
  computeDraggedIndent(1, deltaX, STEP_PX, POINTER_REORDER_DEADZONE_STEPS);
const rulerPointerX = (deltaX: number) =>
  computeRulerPointerX(1, deltaX, STEP_PX, POINTER_REORDER_DEADZONE_STEPS);

test('a pointer reorder changes indent at the deadzone and then once per step', () => {
  assert.equal(draggedIndent(0), 1);
  assert.equal(draggedIndent(DEADZONE_PX - 1), 1);
  assert.equal(draggedIndent(-(DEADZONE_PX - 1)), 1);
  assert.equal(draggedIndent(DEADZONE_PX), 2);
  assert.equal(draggedIndent(-DEADZONE_PX), 0);
  assert.equal(draggedIndent(DEADZONE_PX + STEP_PX - 1), 2);
  assert.equal(draggedIndent(DEADZONE_PX + STEP_PX), 3);
});

test('the ruler pointer reaches the next tick exactly when the indent changes', () => {
  assert.equal(rulerPointerX(DEADZONE_PX), 2 * STEP_PX);
  assert.equal(rulerPointerX(-DEADZONE_PX), 0);
  assert.ok(rulerPointerX(DEADZONE_PX - 1) < 2 * STEP_PX);
});

test('the deadzone applies only to reordering with a pointer', () => {
  const indentAfterOneStep = (positionChanged: boolean, isKeyboardDrag: boolean) =>
    resolveDragIndent({
      baseIndent: 1,
      deltaX: STEP_PX,
      stepPx: STEP_PX,
      positionChanged,
      isKeyboardDrag,
    }).indent;
  assert.equal(indentAfterOneStep(true, false), 1);
  assert.equal(indentAfterOneStep(true, true), 2);
  assert.equal(indentAfterOneStep(false, false), 2);
});
