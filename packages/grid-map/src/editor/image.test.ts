import assert from 'node:assert/strict';
import test from 'node:test';
import { ChangeSet, applyCommand } from '../command';
import { createGridMap } from '../model';
import { renderGridMapImage } from './image';

const createStubCanvas = () => {
  const noop = () => {};
  const ctx = new Proxy<Record<string, unknown>>(
    {
      measureText: (text: string) => ({ width: text.length * 8 }),
    },
    {
      get(target, prop) {
        if (typeof prop === 'string' && prop in target) return target[prop];
        return noop;
      },
      set(target, prop, value) {
        if (typeof prop === 'string') target[prop] = value;
        return true;
      },
    },
  );
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ctx,
    toBlob: (cb: (blob: Blob | null) => void) => {
      cb(new Blob(['png'], { type: 'image/png' }));
    },
  };
  return canvas;
};

test('renderGridMapImage with includeNotes: false omits notes footer and does not widen small maps', async () => {
  const originalDocument = globalThis.document;
  const created: ReturnType<typeof createStubCanvas>[] = [];
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: () => {
        const canvas = createStubCanvas();
        created.push(canvas);
        return canvas;
      },
    },
  });

  try {
    const base = createGridMap(3, 3);
    const cs = new ChangeSet(base);
    cs.set('object', 1, 1, {
      text: '🚪 Oak Door\nLocked DC 15 with iron hinges and a faint green glow.',
      badge: 'A',
      fg: null,
      bg: '#78350f',
    });
    const mapWithNote = applyCommand(base, cs.toCommand('paint')!);

    await renderGridMapImage(mapWithNote, { includeNotes: true });
    await renderGridMapImage(mapWithNote, { includeNotes: false });

    const withNotes = created[0]!;
    const withoutNotes = created[1]!;

    assert.ok(withNotes.width >= 420, `expected notes to widen canvas, got ${withNotes.width}`);
    assert.ok(
      withoutNotes.width < 420,
      `expected includeNotes: false not to widen small map, got ${withoutNotes.width}`,
    );
    assert.ok(
      withoutNotes.height < withNotes.height,
      `expected includeNotes: false to omit notes footer height (${withoutNotes.height} vs ${withNotes.height})`,
    );
  } finally {
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: originalDocument,
    });
  }
});
