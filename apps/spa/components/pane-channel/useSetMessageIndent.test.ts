import assert from 'node:assert/strict';
import test from 'node:test';
import { type ChatActionUnion } from '../../state/chat.actions';
import { type MessageItem } from '../../state/channel.types';
import { createMessageIndentCoordinator } from './useSetMessageIndent';

const makeMessage = (indent = 0): MessageItem =>
  ({
    type: 'MESSAGE',
    id: 'msg-1',
    key: 'msg-1',
    channelId: 'ch-1',
    pos: 10,
    posP: 10,
    posQ: 1,
    indent,
  }) as MessageItem;

interface FakeClock {
  schedule: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  cancel: (timer: ReturnType<typeof setTimeout>) => void;
  runNext: () => void;
  pendingCount: () => number;
}

const makeFakeClock = (): FakeClock => {
  let nextId = 1;
  const timers = new Map<number, () => void>();
  return {
    schedule: (fn) => {
      const id = nextId++;
      timers.set(id, fn);
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    cancel: (timer) => {
      timers.delete(timer as unknown as number);
    },
    runNext: () => {
      const first = timers.entries().next().value;
      if (!first) return;
      const [id, fn] = first;
      timers.delete(id);
      fn();
    },
    pendingCount: () => timers.size,
  };
};

test('coalesces rapid debounced clicks into one request for the final indent', async () => {
  const clock = makeFakeClock();
  const sent: number[] = [];
  const dispatched: ChatActionUnion[] = [];
  const serverMessage = makeMessage(0);

  const coordinator = createMessageIndentCoordinator({
    sendIndent: ({ indent }) => {
      sent.push(indent);
      return Promise.resolve(true);
    },
    schedule: clock.schedule,
    cancel: clock.cancel,
  });

  const runtime = {
    dispatch: (action: ChatActionUnion) => dispatched.push(action),
    getServerMessage: () => serverMessage,
  };

  await coordinator(serverMessage, 1, runtime, { debounceMs: 250 });
  await coordinator({ ...serverMessage, indent: 1 }, 2, runtime, { debounceMs: 250 });
  await coordinator({ ...serverMessage, indent: 2 }, 3, runtime, { debounceMs: 250 });

  assert.deepEqual(sent, []);
  assert.equal(clock.pendingCount(), 1);
  assert.equal(dispatched.length, 3);
  const lastAction = dispatched[2]!;
  assert.equal(lastAction.type, 'setOptimisticMessage');
  assert.equal(lastAction.payload.item.kind, 'INDENT');
  assert.equal(lastAction.payload.item.targetIndent, 3);

  clock.runNext();
  await Promise.resolve();
  assert.deepEqual(sent, [3]);
});

test('cancels pending debounce without sending when returning to the server indent', async () => {
  const clock = makeFakeClock();
  const sent: number[] = [];
  const dispatched: ChatActionUnion[] = [];
  const serverMessage = makeMessage(1);

  const coordinator = createMessageIndentCoordinator({
    sendIndent: ({ indent }) => {
      sent.push(indent);
      return Promise.resolve(true);
    },
    schedule: clock.schedule,
    cancel: clock.cancel,
  });

  const runtime = {
    dispatch: (action: ChatActionUnion) => dispatched.push(action),
    getServerMessage: () => serverMessage,
  };

  await coordinator(serverMessage, 2, runtime, { debounceMs: 250 });
  await coordinator({ ...serverMessage, indent: 2 }, 3, runtime, { debounceMs: 250 });
  await coordinator({ ...serverMessage, indent: 3 }, 1, runtime, { debounceMs: 250 });

  assert.equal(clock.pendingCount(), 0);
  assert.deepEqual(sent, []);
  assert.equal(dispatched[dispatched.length - 1]?.type, 'removeOptimisticMessage');
});

test('a click during a request is sent afterwards, even if that request fails', async () => {
  const clock = makeFakeClock();
  const sent: number[] = [];
  const resolvers: Array<(ok: boolean) => void> = [];
  const dispatched: ChatActionUnion[] = [];
  const serverMessage = makeMessage(0);
  let errorCount = 0;

  const coordinator = createMessageIndentCoordinator({
    sendIndent: ({ indent }) => {
      sent.push(indent);
      return new Promise<boolean>((resolve) => {
        resolvers.push(resolve);
      });
    },
    schedule: clock.schedule,
    cancel: clock.cancel,
  });

  const runtime = {
    dispatch: (action: ChatActionUnion) => dispatched.push(action),
    getServerMessage: () => serverMessage,
  };

  const first = coordinator(serverMessage, 2, runtime, {
    debounceMs: 0,
    onError: () => {
      errorCount++;
    },
  });
  assert.deepEqual(sent, [2]);

  await coordinator({ ...serverMessage, indent: 2 }, 3, runtime, {
    debounceMs: 250,
    onError: () => {
      errorCount++;
    },
  });
  assert.deepEqual(sent, [2]);

  const finishRequest = (ok: boolean) => resolvers.shift()!(ok);
  finishRequest(false);
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(sent, [2, 3]);
  assert.equal(errorCount, 0);

  finishRequest(true);
  await first;
  assert.equal(errorCount, 0);
});

test('clears optimistic indent and calls onError when final request fails', async () => {
  const clock = makeFakeClock();
  const dispatched: ChatActionUnion[] = [];
  const serverMessage = makeMessage(0);
  let errorCount = 0;

  const coordinator = createMessageIndentCoordinator({
    sendIndent: () => Promise.resolve(false),
    schedule: clock.schedule,
    cancel: clock.cancel,
  });

  const runtime = {
    dispatch: (action: ChatActionUnion) => dispatched.push(action),
    getServerMessage: () => serverMessage,
  };

  const ok = await coordinator(serverMessage, 2, runtime, {
    debounceMs: 0,
    onError: () => {
      errorCount++;
    },
  });
  assert.equal(ok, false);
  assert.equal(errorCount, 1);
  assert.equal(dispatched[dispatched.length - 1]?.type, 'removeOptimisticMessage');
});

const setupWithStore = () => {
  const clock = makeFakeClock();
  const sent: number[] = [];
  const resolvers: Array<(ok: boolean) => void> = [];
  const store = { message: makeMessage(0), optimisticToken: null as number | null };
  const coordinator = createMessageIndentCoordinator({
    sendIndent: ({ indent }) => {
      sent.push(indent);
      return new Promise<boolean>((resolve) => resolvers.push(resolve));
    },
    schedule: clock.schedule,
    cancel: clock.cancel,
  });
  const runtime = {
    dispatch: (action: ChatActionUnion) => {
      if (action.type === 'setOptimisticMessage') {
        store.optimisticToken = action.payload.item.timestamp;
      } else if (
        action.type === 'removeOptimisticMessage' &&
        action.payload.timestamp === store.optimisticToken
      ) {
        store.optimisticToken = null;
      }
    },
    getServerMessage: () => store.message,
  };
  const click = (from: number, to: number, debounceMs = 250) =>
    coordinator({ ...store.message, indent: from }, to, runtime, { debounceMs });
  const finishRequest = (ok: boolean) => resolvers.shift()!(ok);
  return { clock, sent, store, click, finishRequest };
};

test('a failed request clears the optimistic indent of a click back to the server indent', async () => {
  const { store, click, finishRequest } = setupWithStore();
  const first = click(0, 1, 0);
  await click(1, 0);
  assert.notEqual(store.optimisticToken, null);
  finishRequest(false);
  await first;
  assert.equal(store.optimisticToken, null);
});

test('a finished request clears the optimistic indent of a click back to the sent indent', async () => {
  const { clock, store, click, finishRequest } = setupWithStore();
  const first = click(0, 1, 0);
  await click(1, 2);
  store.message = { ...makeMessage(1), rev: 1 };
  await click(2, 1);
  finishRequest(true);
  await first;
  clock.runNext();
  assert.equal(store.optimisticToken, null);
});

test('returning to an outdated stored indent is still sent', async () => {
  const { clock, sent, click, finishRequest } = setupWithStore();
  const first = click(0, 1, 0);
  finishRequest(true);
  await first;
  clock.runNext();

  await click(1, 2);
  await click(2, 1);
  await click(1, 0);
  clock.runNext();
  assert.deepEqual(sent, [1, 0]);
});

test('a newer stored indent replaces the one the pending change started from', async () => {
  const { clock, sent, store, click } = setupWithStore();
  await click(0, 1);
  store.message = { ...makeMessage(3), rev: 1 };
  await click(1, 3);
  assert.equal(clock.pendingCount(), 0);
  assert.deepEqual(sent, []);
});
