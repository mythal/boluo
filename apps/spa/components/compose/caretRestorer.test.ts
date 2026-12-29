import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import type { ComposeState } from '../../state/compose.reducer';
import { createCaretRestorer } from './caretRestorer';

type Range = ComposeState['range'];

const createHarness = (t: TestContext) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const state = { range: [0, 0] as Range };
  const restored: Range[] = [];
  const restorer = createCaretRestorer(() => state.range);
  const textArea = {
    setSelectionRange: (start: number, end: number) => {
      // Moving the caret reports a selection change, which must not be taken for the user's.
      assert.equal(restorer.isPending(), true);
      restored.push([start, end]);
    },
  };
  return {
    state,
    restored,
    restorer,
    schedule: () => restorer.schedule(textArea),
    runTimers: () => t.mock.timers.runAll(),
  };
};

test('text typed before the caret is restored does not send it back', (t) => {
  const { state, restored, restorer, schedule, runTimers } = createHarness(t);
  schedule();
  state.range = [1, 1];
  runTimers();
  assert.deepEqual(restored, [[1, 1]]);
  assert.equal(restorer.isPending(), false);
});

test('the caret is restored once, however often it is scheduled', (t) => {
  const { restored, schedule, runTimers } = createHarness(t);
  schedule();
  schedule();
  runTimers();
  assert.equal(restored.length, 1);
});

test('a canceled restoration leaves the caret alone', (t) => {
  const { restored, restorer, schedule, runTimers } = createHarness(t);
  schedule();
  restorer.cancel();
  assert.equal(restorer.isPending(), false);
  runTimers();
  assert.deepEqual(restored, []);
});
