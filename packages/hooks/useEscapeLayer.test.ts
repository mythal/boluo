import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createEscapeLayerRegistry,
  ESCAPE_LAYER_PRIORITY,
  type EscapeKeyEventLike,
} from './useEscapeLayer';

const makeEvent = (
  overrides: Partial<EscapeKeyEventLike> = {},
): EscapeKeyEventLike & {
  prevented: boolean;
} => {
  const event = {
    key: 'Escape',
    defaultPrevented: false,
    isComposing: false,
    keyCode: 27,
    prevented: false,
    preventDefault() {
      this.prevented = true;
      this.defaultPrevented = true;
    },
    ...overrides,
  };
  return event;
};

test('Escape layer registry dispatches only to highest-priority layer and breaks ties by LIFO order', () => {
  const listeners: Array<EventListenerOrEventListenerObject> = [];
  const fakeWindow = {
    addEventListener: (_type: string, cb: EventListenerOrEventListenerObject) => {
      listeners.push(cb);
    },
    removeEventListener: (_type: string, cb: EventListenerOrEventListenerObject) => {
      const idx = listeners.indexOf(cb);
      if (idx !== -1) listeners.splice(idx, 1);
    },
  };

  const registry = createEscapeLayerRegistry(fakeWindow);
  const log: string[] = [];

  assert.equal(listeners.length, 0);
  const unsubSheet = registry.register('sheet', ESCAPE_LAYER_PRIORITY.SUB_SHEET, () =>
    log.push('sheet'),
  );
  assert.equal(listeners.length, 1);
  assert.equal(registry.getTopId(), 'sheet');

  const unsubModalA = registry.register('modal-a', ESCAPE_LAYER_PRIORITY.MODAL, () =>
    log.push('modal-a'),
  );
  const unsubModalB = registry.register('modal-b', ESCAPE_LAYER_PRIORITY.MODAL, () =>
    log.push('modal-b'),
  );
  const unsubLightbox = registry.register('lightbox', ESCAPE_LAYER_PRIORITY.LIGHTBOX, () =>
    log.push('lightbox'),
  );
  assert.equal(listeners.length, 1);
  assert.equal(registry.getTopId(), 'lightbox');
  assert.equal(registry.hasHigherPriority(ESCAPE_LAYER_PRIORITY.MODAL), true);
  assert.equal(registry.hasHigherPriority(ESCAPE_LAYER_PRIORITY.LIGHTBOX), false);

  const e1 = makeEvent();
  assert.equal(registry.handleKeyDown(e1), true);
  assert.equal(e1.prevented, true);
  assert.deepEqual(log, ['lightbox']);

  unsubLightbox();
  assert.equal(registry.getTopId(), 'modal-b');
  assert.equal(registry.hasHigherPriority(ESCAPE_LAYER_PRIORITY.MODAL), false);
  assert.equal(registry.hasHigherPriority(ESCAPE_LAYER_PRIORITY.SUB_SHEET), true);
  assert.equal(registry.handleKeyDown(makeEvent()), true);
  assert.deepEqual(log, ['lightbox', 'modal-b']);

  unsubModalB();
  assert.equal(registry.getTopId(), 'modal-a');
  assert.equal(registry.handleKeyDown(makeEvent()), true);
  assert.deepEqual(log, ['lightbox', 'modal-b', 'modal-a']);

  unsubModalA();
  assert.equal(registry.getTopId(), 'sheet');
  unsubSheet();
  assert.equal(registry.getTopId(), null);
  assert.equal(listeners.length, 0);
});

test('Escape layer registry ignores IME composition, non-Escape keys, and defaultPrevented events', () => {
  const registry = createEscapeLayerRegistry(null);
  let called = 0;
  registry.register('modal', ESCAPE_LAYER_PRIORITY.MODAL, () => {
    called += 1;
  });

  assert.equal(registry.handleKeyDown(makeEvent({ key: 'Enter' })), false);
  assert.equal(registry.handleKeyDown(makeEvent({ defaultPrevented: true })), false);
  assert.equal(registry.handleKeyDown(makeEvent({ isComposing: true })), false);
  assert.equal(registry.handleKeyDown(makeEvent({ keyCode: 229 })), false);
  assert.equal(called, 0);

  assert.equal(registry.handleKeyDown(makeEvent()), true);
  assert.equal(called, 1);
});

test('an open image crop shields the sheet beneath it and yields to a modal', () => {
  const registry = createEscapeLayerRegistry();
  const log: string[] = [];
  registry.register('crop', ESCAPE_LAYER_PRIORITY.IMAGE_CROP, () => log.push('crop'));
  registry.register('sheet', ESCAPE_LAYER_PRIORITY.SUB_SHEET, () => log.push('sheet'));
  registry.handleKeyDown(makeEvent());
  registry.register('modal', ESCAPE_LAYER_PRIORITY.MODAL, () => log.push('modal'));
  registry.handleKeyDown(makeEvent());
  assert.deepEqual(log, ['crop', 'modal']);
});

test('the focused image crop takes Escape over one opened later', () => {
  const registry = createEscapeLayerRegistry();
  const log: string[] = [];
  registry.register('focused', ESCAPE_LAYER_PRIORITY.FOCUSED_IMAGE_CROP, () => log.push('focused'));
  registry.register('later', ESCAPE_LAYER_PRIORITY.IMAGE_CROP, () => log.push('later'));
  registry.handleKeyDown(makeEvent());
  assert.deepEqual(log, ['focused']);
});
