import { createStore } from 'jotai';
import assert from 'node:assert/strict';
import test, { beforeEach, mock } from 'node:test';
import { AWARENESS_REFRESH_MS } from '../awareness/publisher';
import { receiveAwarenessAtom } from '../awareness/store';
import { type ChannelPingState, DEFAULT_PING_EMOJI, parseChannelPingState } from './codec';
import {
  CHANNEL_PING_COOLDOWN_MS,
  CHANNEL_PING_KEY,
  CHANNEL_PING_STRONG_MS,
  CHANNEL_PING_TOTAL_MS,
} from './constants';
import {
  channelPingInputsAtomFamily,
  channelPingTransportAtom,
  dismissChannelMessagePingsAtom,
  dismissChannelPingAtom,
  mastersFirst,
  projectChannelPings,
  selectMessagePing,
  toggleChannelPingAtom,
} from './store';

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
});

const targetA = {
  messageId: 'msg-a',
  pos: 10,
  inGame: true,
  archived: false,
} as const;

const targetB = {
  messageId: 'msg-b',
  pos: 20,
  inGame: false,
  archived: false,
} as const;

const stateA = (
  id: number,
  emoji: ChannelPingState['emoji'] = DEFAULT_PING_EMOJI,
): ChannelPingState => ({
  id,
  ...targetA,
  emoji,
});

const stateB = (
  id: number,
  emoji: ChannelPingState['emoji'] = DEFAULT_PING_EMOJI,
): ChannelPingState => ({
  id,
  ...targetB,
  emoji,
});

const remoteUpdate = (
  connectionId: string,
  sender: string,
  channelId: string,
  state: ChannelPingState | null,
) =>
  ({
    type: 'AWARENESS',
    sender,
    connectionId,
    target: channelId,
    key: CHANNEL_PING_KEY,
    state,
  }) as const;

const readChannelPings = (
  store: ReturnType<typeof createStore>,
  channelId: string,
  selfUserId: string | null,
) => projectChannelPings(store.get(channelPingInputsAtomFamily(channelId)), selfUserId, Date.now());

const readMessagePing = (
  store: ReturnType<typeof createStore>,
  channelId: string,
  messageId: string,
  selfUserId: string | null,
) => selectMessagePing(readChannelPings(store, channelId, selfUserId), messageId);

test('parseChannelPingState validates required fields, normalizes emoji, and rejects malformed payloads', () => {
  assert.deepEqual(
    parseChannelPingState({
      id: 1,
      messageId: 'm1',
      pos: 42.5,
      inGame: true,
      archived: false,
    }),
    { id: 1, messageId: 'm1', pos: 42.5, inGame: true, archived: false, emoji: DEFAULT_PING_EMOJI },
  );
  assert.deepEqual(
    parseChannelPingState({
      id: 2,
      messageId: 'm1',
      pos: 1,
      inGame: false,
      archived: false,
      emoji: '🎲',
      senderName: '  Elara  ',
      senderColor: '#2563eb',
      senderColorSeed: 'char-1',
    }),
    {
      id: 2,
      messageId: 'm1',
      pos: 1,
      inGame: false,
      archived: false,
      emoji: '🎲',
      senderName: 'Elara',
      senderColor: '#2563eb',
      senderColorSeed: 'char-1',
    },
  );
  // Unknown future emoji falls back gracefully to default.
  assert.equal(
    parseChannelPingState({
      id: 3,
      messageId: 'm1',
      pos: 1,
      inGame: false,
      archived: false,
      emoji: '🚀',
    })?.emoji,
    DEFAULT_PING_EMOJI,
  );
  assert.equal(parseChannelPingState(null), null);
  assert.equal(
    parseChannelPingState({ id: 0, messageId: 'm1', pos: 1, inGame: true, archived: false }),
    null,
  );
  assert.equal(
    parseChannelPingState({ id: 1, messageId: '', pos: 1, inGame: true, archived: false }),
    null,
  );
  assert.equal(
    parseChannelPingState({ id: 1, messageId: 'm1', pos: '1', inGame: true, archived: false }),
    null,
  );
  assert.equal(
    parseChannelPingState({
      id: 1,
      messageId: 'm1',
      pos: 1,
      inGame: true,
      archived: false,
      emoji: 123,
    }),
    null,
  );
  assert.equal(
    parseChannelPingState({
      id: 1,
      messageId: 'm1',
      pos: 1,
      inGame: true,
      archived: false,
      senderName: 42,
    }),
    null,
  );
});

test('toggling ping cancels on same active message, switches emoji, throttles rapid sends, refreshes, and auto-expires', () => {
  const store = createStore();
  const sent: Array<{ channelId: string; state: ChannelPingState | null }> = [];
  store.set(channelPingTransportAtom, {
    send: (channelId, state) => sent.push({ channelId, state }),
  });

  store.set(toggleChannelPingAtom, { channelId: 'ch-1', target: targetA });
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0], {
    channelId: 'ch-1',
    state: stateA(1),
  });
  assert.equal(
    readMessagePing(store, 'ch-1', targetA.messageId, 'me')?.senders.some((s) => s.isSelf),
    true,
  );

  // Switching to a different emoji on the same message replaces the ping after cooldown.
  mock.timers.tick(CHANNEL_PING_COOLDOWN_MS);
  store.set(toggleChannelPingAtom, {
    channelId: 'ch-1',
    target: {
      ...targetA,
      emoji: '🎲',
      senderName: 'Elara',
      senderColor: '#2563eb',
      senderColorSeed: 'char-1',
    },
  });
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[1], {
    channelId: 'ch-1',
    state: {
      ...stateA(2, '🎲'),
      senderName: 'Elara',
      senderColor: '#2563eb',
      senderColorSeed: 'char-1',
    },
  });
  const selfSender = readMessagePing(store, 'ch-1', targetA.messageId, 'me')?.senders[0];
  assert.equal(selfSender?.emoji, '🎲');
  assert.equal(selfSender?.senderName, 'Elara');
  assert.equal(selfSender?.senderColor, '#2563eb');
  assert.equal(selfSender?.senderColorSeed, 'char-1');

  // Clicking the default toolbar button (no explicit emoji) cancels the active ping regardless of emoji.
  store.set(toggleChannelPingAtom, { channelId: 'ch-1', target: targetA });
  assert.equal(sent.length, 3);
  assert.deepEqual(sent[2], { channelId: 'ch-1', state: null });
  assert.equal(readMessagePing(store, 'ch-1', targetA.messageId, 'me'), undefined);

  // Cooldown throttles sending a new ping immediately after a previous send.
  store.set(toggleChannelPingAtom, { channelId: 'ch-1', target: targetB });
  assert.equal(sent.length, 3);

  mock.timers.tick(CHANNEL_PING_COOLDOWN_MS);
  store.set(toggleChannelPingAtom, { channelId: 'ch-1', target: { ...targetB, emoji: '👀' } });
  assert.equal(sent.length, 4);
  assert.equal(sent[3]?.state?.id, 3);
  assert.equal(sent[3]?.state?.emoji, '👀');
  assert.equal(readMessagePing(store, 'ch-1', targetB.messageId, 'me')?.phase, 'strong');

  // Transitions self ping into linger phase at 3s.
  mock.timers.tick(CHANNEL_PING_STRONG_MS);
  assert.equal(readMessagePing(store, 'ch-1', targetB.messageId, 'me')?.phase, 'linger');

  // Refreshes at 10s while still within total lifetime.
  mock.timers.tick(AWARENESS_REFRESH_MS - CHANNEL_PING_STRONG_MS);
  assert.equal(sent.length, 5);
  assert.deepEqual(sent[4], {
    channelId: 'ch-1',
    state: stateB(3, '👀'),
  });

  // Auto-clears at CHANNEL_PING_TOTAL_MS (with intermediate 10s heartbeats along the way).
  mock.timers.tick(CHANNEL_PING_TOTAL_MS - AWARENESS_REFRESH_MS);
  assert.deepEqual(sent.at(-1), { channelId: 'ch-1', state: null });
  assert.equal(readMessagePing(store, 'ch-1', targetB.messageId, 'me'), undefined);
});

test('remote pings transition strong -> linger -> expired and ignore 10s heartbeat refreshes for the same id', () => {
  const store = createStore();
  const startedAt = Date.now();

  store.set(receiveAwarenessAtom, remoteUpdate('conn-alice', 'alice', 'ch-1', stateA(1)));
  let proj = readChannelPings(store, 'ch-1', 'bob');
  assert.equal(proj.entries.length, 1);
  assert.equal(proj.entries[0]?.phase, 'strong');
  assert.equal(proj.nextTransitionAt, startedAt + CHANNEL_PING_STRONG_MS);

  // Advance into linger phase.
  mock.timers.tick(CHANNEL_PING_STRONG_MS);
  proj = readChannelPings(store, 'ch-1', 'bob');
  assert.equal(proj.entries.length, 1);
  assert.equal(proj.entries[0]?.phase, 'linger');
  assert.equal(proj.nextTransitionAt, startedAt + CHANNEL_PING_TOTAL_MS);

  // Periodic 10s heartbeats with the SAME id=1 keep awareness alive but must NOT reset phase or expiry.
  let elapsed = CHANNEL_PING_STRONG_MS;
  for (
    let nextBeat = AWARENESS_REFRESH_MS;
    nextBeat < CHANNEL_PING_TOTAL_MS;
    nextBeat += AWARENESS_REFRESH_MS
  ) {
    mock.timers.tick(nextBeat - elapsed);
    elapsed = nextBeat;
    store.set(receiveAwarenessAtom, remoteUpdate('conn-alice', 'alice', 'ch-1', stateA(1)));
    proj = readChannelPings(store, 'ch-1', 'bob');
    assert.equal(proj.entries.length, 1);
    assert.equal(proj.entries[0]?.phase, 'linger');
    assert.equal(proj.nextTransitionAt, startedAt + CHANNEL_PING_TOTAL_MS);
  }

  // Expires locally at CHANNEL_PING_TOTAL_MS even if remote never sends null.
  mock.timers.tick(CHANNEL_PING_TOTAL_MS - elapsed);
  proj = readChannelPings(store, 'ch-1', 'bob');
  assert.equal(proj.entries.length, 0);
  assert.equal(proj.nextTransitionAt, null);

  // A late heartbeat with the already-expired id=1 must not resurrect it.
  mock.timers.tick(5_000);
  store.set(receiveAwarenessAtom, remoteUpdate('conn-alice', 'alice', 'ch-1', stateA(1)));
  assert.equal(readChannelPings(store, 'ch-1', 'bob').entries.length, 0);

  // A new ping id=2 starts fresh in 'strong' phase.
  store.set(receiveAwarenessAtom, remoteUpdate('conn-alice', 'alice', 'ch-1', stateB(2, '✨')));
  proj = readChannelPings(store, 'ch-1', 'bob');
  assert.equal(proj.entries.length, 1);
  assert.equal(proj.entries[0]?.phase, 'strong');
  assert.equal(proj.entries[0]?.state.messageId, 'msg-b');
  assert.equal(proj.entries[0]?.state.emoji, '✨');
});

test('deduplicates self echo, aggregates multi-sender pings, and tracks dismissal per token or message', () => {
  const store = createStore();
  store.set(channelPingTransportAtom, { send: () => {} });

  store.set(toggleChannelPingAtom, { channelId: 'ch-1', target: targetA });
  // Simulate the server echoing our own broadcast into awareness.
  store.set(receiveAwarenessAtom, remoteUpdate('conn-self', 'me', 'ch-1', stateA(1)));

  let entries = readChannelPings(store, 'ch-1', 'me').entries;
  assert.equal(entries.length, 1);
  assert.equal(entries[0]?.isSelf, true);
  assert.equal(entries[0]?.phase, 'strong');

  // Cancelling clears immediately even before the server processes and echoes `state: null`.
  store.set(toggleChannelPingAtom, { channelId: 'ch-1', target: targetA });
  assert.equal(readChannelPings(store, 'ch-1', 'me').entries.length, 0);

  // Multiple senders on one message aggregate (strong wins over linger; duplicate user connections dedupe).
  store.set(receiveAwarenessAtom, remoteUpdate('conn-alice-1', 'alice', 'ch-1', stateA(1, '⏳')));
  mock.timers.tick(CHANNEL_PING_STRONG_MS);
  store.set(receiveAwarenessAtom, remoteUpdate('conn-alice-2', 'alice', 'ch-1', stateA(2, '👍')));
  store.set(receiveAwarenessAtom, remoteUpdate('conn-bob', 'bob', 'ch-1', stateA(1, '🎲')));
  store.set(receiveAwarenessAtom, remoteUpdate('conn-carol', 'carol', 'ch-1', stateB(1)));

  const aggregatedA = readMessagePing(store, 'ch-1', targetA.messageId, 'me');
  assert.equal(aggregatedA?.phase, 'strong');
  assert.deepEqual(aggregatedA?.senders.map((s) => s.senderId).sort(), ['alice', 'bob']);

  // Dismissing a single token marks only that entry dismissed without removing it.
  const carolEntry = readChannelPings(store, 'ch-1', 'me').entries.find(
    (entry) => entry.senderId === 'carol',
  );
  assert.ok(carolEntry != null);
  assert.equal(carolEntry.dismissed, false);
  store.set(dismissChannelPingAtom, { channelId: 'ch-1', token: carolEntry.token });
  assert.equal(
    readChannelPings(store, 'ch-1', 'me').entries.find((entry) => entry.token === carolEntry.token)
      ?.dismissed,
    true,
  );

  // Dismissing by messageId marks every remote ping on that message while leaving other messages intact.
  store.set(receiveAwarenessAtom, remoteUpdate('conn-dave', 'dave', 'ch-1', stateB(1)));
  store.set(dismissChannelMessagePingsAtom, { channelId: 'ch-1', messageId: targetA.messageId });
  entries = readChannelPings(store, 'ch-1', 'me').entries;
  assert.equal(
    entries
      .filter((entry) => entry.state.messageId === targetA.messageId)
      .every((e) => e.dismissed),
    true,
  );
  assert.equal(entries.find((entry) => entry.senderId === 'dave')?.dismissed, false);
});

test('pings of Game Masters come first, and the others keep their order', () => {
  const pings = ['alice', 'gm', 'bob', 'co-gm'].map((senderId) => ({ senderId }));
  assert.deepEqual(mastersFirst(pings, new Set(['co-gm', 'gm'])), [
    { senderId: 'gm', isMaster: true },
    { senderId: 'co-gm', isMaster: true },
    { senderId: 'alice', isMaster: false },
    { senderId: 'bob', isMaster: false },
  ]);
});
