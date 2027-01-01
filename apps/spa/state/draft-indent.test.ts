import assert from 'node:assert/strict';
import test from 'node:test';
import { type Message } from '@boluo/api';
import { type MessageItem } from './channel.types';
import { MessageStore } from './message-store';
import type { ComposeActionUnion } from './compose.actions';
import {
  composeReducer,
  type ComposeReducerContext,
  makeInitialComposeState,
  resolveComposeIndent,
} from './compose.reducer';
import {
  computeInheritedDraftIndent,
  DRAFT_INDENT_INHERIT_WINDOW_MS,
  findLastVisibleMessage,
  type HeldDraftIndent,
  type InheritedDraftIndentInput,
  MANUAL_INDENT_LOCK_TIMEOUT_MS,
  type ManualDraftIndent,
  resolveDraftIndent,
} from './draft-indent';

const BASE_TIME = Date.parse('2027-01-02T00:00:00.000Z');

const makeMsg = (overrides: Partial<Message> = {}): MessageItem => ({
  type: 'MESSAGE',
  key: overrides.id ?? 'm-1',
  id: overrides.id ?? 'm-1',
  senderId: overrides.senderId ?? 'u-other',
  channelId: 'ch-1',
  name: 'Alice',
  seed: [],
  text: 'hello',
  entities: [{ type: 'Text', start: 0, len: 5 }],
  created: new Date(BASE_TIME - 60_000).toISOString(),
  modified: new Date(BASE_TIME - 60_000).toISOString(),
  pos: 10,
  posP: 10,
  posQ: 1,
  color: '#123456',
  inGame: true,
  indent: 2,
  ...overrides,
});

const inheritedIndent = (
  message: Partial<Message>,
  draft: Partial<InheritedDraftIndentInput> = {},
): number =>
  computeInheritedDraftIndent({
    lastVisibleMessage: makeMsg({ indent: 2, ...message }),
    draftInGame: true,
    draftIsWhisper: false,
    myUserId: 'u-self',
    now: BASE_TIME,
    ...draft,
  });

test('a draft inherits only from a message of the same in-game mode', () => {
  assert.equal(inheritedIndent({ inGame: true }, { draftInGame: true }), 2);
  assert.equal(inheritedIndent({ inGame: true }, { draftInGame: false }), 0);
});

test('a draft does not inherit from a message older than the window', () => {
  const sentAgo = (ms: number) => ({ created: new Date(BASE_TIME - ms).toISOString() });
  assert.equal(inheritedIndent(sentAgo(DRAFT_INDENT_INHERIT_WINDOW_MS)), 2);
  assert.equal(inheritedIndent(sentAgo(DRAFT_INDENT_INHERIT_WINDOW_MS + 1)), 0);
});

test('a public draft never inherits from a whisper', () => {
  const toMe = { whisperToUsers: ['u-self'] };
  assert.equal(inheritedIndent(toMe, { draftIsWhisper: false }), 0);
});

test('a whisper draft inherits only from a whisper its author sent or can read', () => {
  const draft = { draftIsWhisper: true, iAmMaster: true };
  assert.equal(inheritedIndent({ whisperToUsers: ['u-self'] }, draft), 2);
  const withoutMaster = { whisperToUsers: ['u-other-2'], whisperExcludesMaster: true };
  assert.equal(inheritedIndent(withoutMaster, draft), 0);
  assert.equal(inheritedIndent({ ...withoutMaster, senderId: 'u-self' }, draft), 2);
});

const lockedInGame = (indent: number): ManualDraftIndent => ({
  indent,
  inGame: true,
  updatedAt: BASE_TIME,
});

test('a manual lock overrides the inherited indent, including with level 0', () => {
  for (const indent of [0, 1]) {
    const resolved = resolveDraftIndent({
      manual: lockedInGame(indent),
      inheritedIndent: 2,
      mode: { inGame: true, isWhisper: false },
      now: BASE_TIME,
    });
    assert.deepEqual(resolved, { indent, isManuallyLocked: true, inGame: true });
  }
});

test('a manual lock does not apply to the other in-game mode', () => {
  const resolved = resolveDraftIndent({
    manual: lockedInGame(1),
    inheritedIndent: 2,
    mode: { inGame: false, isWhisper: false },
    now: BASE_TIME,
  });
  assert.deepEqual(resolved, { indent: 2, isManuallyLocked: false, inGame: false });
});

test('a manual lock expires', () => {
  const resolvedAfter = (ms: number) =>
    resolveDraftIndent({
      manual: lockedInGame(1),
      inheritedIndent: 2,
      mode: { inGame: true, isWhisper: false },
      now: BASE_TIME + ms,
    });
  assert.equal(resolvedAfter(MANUAL_INDENT_LOCK_TIMEOUT_MS).isManuallyLocked, true);
  assert.deepEqual(resolvedAfter(MANUAL_INDENT_LOCK_TIMEOUT_MS + 1), {
    indent: 2,
    isManuallyLocked: false,
    inGame: true,
  });
});

const after = (
  overrides: Partial<Message>,
  context: Partial<ComposeReducerContext> = {},
): ComposeReducerContext => ({
  lastVisibleMessage: makeMsg(overrides),
  defaultInGame: true,
  myUserId: 'u-self',
  iAmMaster: false,
  now: BASE_TIME,
  ...context,
});
const inherit = (indent: number): ComposeReducerContext => after({ indent });

const inherited = (indent: number): HeldDraftIndent => ({
  kind: 'INHERITED',
  indent,
  inGame: true,
  isWhisper: false,
});

const typed = (source: string): ComposeActionUnion => ({
  type: 'setSource',
  payload: { channelId: 'ch-1', source },
});

test('composeReducer holds the indent while a draft has content', () => {
  let state = composeReducer(makeInitialComposeState(), typed('Hi'), inherit(2));
  assert.deepEqual(state.heldIndent, inherited(2));

  const afterNewMessage = inherit(4);
  state = composeReducer(state, typed('Hi there'), afterNewMessage);
  assert.deepEqual(state.heldIndent, inherited(2));

  state = composeReducer(state, typed(''), inherit(4));
  assert.equal(state.heldIndent, undefined);

  state = composeReducer(state, typed('Reply'), inherit(1));
  state = composeReducer(state, { type: 'sent', payload: {} }, inherit(1));
  assert.equal(state.heldIndent, undefined);
});

test('composeReducer holds the indent of every kind of new draft', () => {
  const starts: Record<string, ComposeActionUnion> = {
    media: { type: 'media', payload: { media: new File([], 'map.png') } },
    dice: { type: 'addDice', payload: { command: 'd20', commandAtStart: '.r d20' } },
    completion: {
      type: 'completeText',
      payload: { source: '.in Hello', caret: 9, written: '.in H' },
    },
  };
  for (const [name, action] of Object.entries(starts)) {
    const state = composeReducer(makeInitialComposeState(), action, inherit(2));
    assert.deepEqual(state.heldIndent, inherited(2), name);
  }
});

test('commands kept after sending do not count as a draft', () => {
  let state = composeReducer(makeInitialComposeState(), typed('.in First'), inherit(1));
  state = composeReducer(state, { type: 'sent', payload: {} }, inherit(1));
  assert.equal(state.source, '.in ');
  assert.equal(state.heldIndent, undefined);

  state = composeReducer(state, { type: 'toggleAction', payload: {} }, inherit(2));
  assert.equal(state.heldIndent, undefined);

  state = composeReducer(state, typed(`${state.source}waves`), inherit(3));
  assert.deepEqual(state.heldIndent, inherited(3));
});

test('a new draft inherits by its own commands', () => {
  const heldIndent = (source: string, context: ComposeReducerContext) =>
    composeReducer(makeInitialComposeState(), typed(source), context).heldIndent?.indent;

  const inGame = after({ indent: 2, inGame: true });
  assert.equal(heldIndent('Hi', inGame), 2);
  assert.equal(heldIndent('.out Hi', inGame), 0);

  const outOfGame = after({ indent: 2, inGame: false });
  assert.equal(heldIndent('Hi', outOfGame), 0);
  assert.equal(heldIndent('.out Hi', outOfGame), 2);
  assert.equal(heldIndent('Hi', { ...outOfGame, defaultInGame: false }), 2);

  const whisper = after({ indent: 2, whisperToUsers: ['u-self'] });
  assert.equal(heldIndent('Hi', whisper), 0);
  assert.equal(heldIndent('.h @alice; Hi', whisper), 2);

  const expired = after({ indent: 2 }, { now: BASE_TIME + DRAFT_INDENT_INHERIT_WINDOW_MS });
  assert.equal(heldIndent('Hi', expired), 0);
  assert.equal(heldIndent('Hi', after({}, { lastVisibleMessage: null })), 0);
});

test('unlocking in the middle of a draft follows the latest message', () => {
  let state = composeReducer(makeInitialComposeState(), typed('Hi'), inherit(2));
  state = composeReducer(state, { type: 'clearIndentLock', payload: {} }, inherit(3));
  state = composeReducer(state, typed('Hi there'), inherit(3));
  assert.equal(state.heldIndent, undefined);
});

test('editing a message leaves the indent held by the draft', () => {
  let state = composeReducer(makeInitialComposeState(), typed('Draft'), inherit(2));
  state = composeReducer(
    state,
    { type: 'editMessage', payload: { message: makeMsg() } },
    inherit(4),
  );
  state = composeReducer(state, typed('Edited'), inherit(4));
  assert.equal(state.heldIndent, undefined);
  state = composeReducer(state, { type: 'sent', payload: { edit: true } }, inherit(4));
  assert.equal(state.source, 'Draft');
  assert.deepEqual(state.heldIndent, inherited(2));
});

test('a manual lock survives clearing and sending until it is released', () => {
  let state = composeReducer(makeInitialComposeState(), {
    type: 'setIndent',
    payload: { indent: 3, inGame: true, now: BASE_TIME },
  });
  for (const action of [
    typed('First'),
    typed(''),
    typed('Second'),
    { type: 'sent', payload: {} } satisfies ComposeActionUnion,
  ]) {
    state = composeReducer(state, action, inherit(0));
    assert.equal(state.manualIndent?.indent, 3);
  }
  state = composeReducer(state, { type: 'clearIndentLock', payload: {} });
  assert.equal(state.manualIndent, undefined);
});

const setManually = (indent: number, now = BASE_TIME): ComposeActionUnion => ({
  type: 'setIndent',
  payload: { indent, inGame: true, now },
});
const sent: ComposeActionUnion = { type: 'sent', payload: {} };
const AFTER_EXPIRY = BASE_TIME + MANUAL_INDENT_LOCK_TIMEOUT_MS + 1;

test('sending does not revive an expired manual lock', () => {
  const late = after({ indent: 0 }, { now: AFTER_EXPIRY });
  let state = composeReducer(makeInitialComposeState(), setManually(2));
  for (const action of [typed('First'), sent, typed('Second')]) {
    state = composeReducer(state, action, late);
  }
  assert.deepEqual(state.heldIndent, inherited(0));
});

test('sending in the other in-game mode does not renew a manual lock', () => {
  let state = composeReducer(makeInitialComposeState(), setManually(2));
  const later = after({ indent: 0 }, { now: BASE_TIME + 1 });
  for (const action of [typed('.out Hi'), sent]) state = composeReducer(state, action, later);
  assert.equal(state.manualIndent?.updatedAt, BASE_TIME);
});

test('sending renews the manual lock used by the message', () => {
  let state = composeReducer(makeInitialComposeState(), setManually(2));
  state = composeReducer(state, typed('Hi'), inherit(0));
  state = composeReducer(state, sent, after({}, { now: AFTER_EXPIRY }));
  assert.deepEqual(state.manualIndent, { indent: 2, inGame: true, updatedAt: AFTER_EXPIRY });
});

test('a draft is held even while a manual lock does not apply to it', () => {
  let state = composeReducer(makeInitialComposeState(), setManually(2));
  state = composeReducer(state, typed('.out Hi'), after({ inGame: false, indent: 1 }));
  state = composeReducer(state, typed('.out Hi all'), after({ inGame: false, indent: 3 }));
  assert.equal(state.heldIndent?.indent, 1);
  assert.equal(state.manualIndent?.indent, 2);
});

test('a manual indent lasts as long as the draft written with it', () => {
  const late = after({ indent: 0 }, { now: AFTER_EXPIRY });
  const resolveLate = (actions: ComposeActionUnion[]) => {
    let state = makeInitialComposeState();
    for (const action of actions) state = composeReducer(state, action, inherit(0));
    state = composeReducer(state, typed('A long scene'), late);
    return resolveComposeIndent(state, late);
  };
  const locked = { indent: 2, isManuallyLocked: true, inGame: true };
  assert.deepEqual(resolveLate([setManually(2), typed('A')]), locked);
  assert.deepEqual(resolveLate([typed('A'), setManually(2)]), locked);
});

test('a draft inherits again when its mode changes', () => {
  const start = composeReducer(makeInitialComposeState(), typed('Hi'), inherit(2));
  const outOfGame = composeReducer(
    start,
    { type: 'toggleInGame', payload: { defaultInGame: true } },
    inherit(2),
  );
  assert.equal(outOfGame.heldIndent?.indent, 0);

  const toMe = after({ indent: 2, whisperToUsers: ['u-self'] });
  const whisper = composeReducer(makeInitialComposeState(), typed('.h @alice; Hi'), toMe);
  assert.equal(whisper.heldIndent?.indent, 2);
  assert.equal(composeReducer(whisper, typed('Hi'), toMe).heldIndent?.indent, 0);
});

test('the indent of a draft is resolved by the commands in its current source', () => {
  const outOfGame = after({ indent: 2, inGame: false }, { defaultInGame: false });
  const resolved = (source: string) =>
    resolveComposeIndent({ ...makeInitialComposeState(), source }, outOfGame);
  assert.deepEqual(resolved('hello'), { indent: 2, isManuallyLocked: false, inGame: false });
  assert.deepEqual(resolved('.in hello'), { indent: 0, isManuallyLocked: false, inGame: true });
  assert.equal(resolved('.h hello').indent, 2);
});

test('findLastVisibleMessage looks past a last message being moved up', () => {
  const a = makeMsg({ id: 'a', pos: 2, indent: 0 });
  const b = makeMsg({ id: 'b', pos: 3, indent: 3 });
  const last = findLastVisibleMessage(
    MessageStore.fromSortedOrThrow([a, b]),
    { b: { ref: b, item: { kind: 'MOVE', optimisticPos: 1, timestamp: 1, item: b } } },
    'ALL',
    false,
  );
  assert.equal(last?.id, 'a');
});

test('findLastVisibleMessage respects filters and reflects optimistic indent updates', () => {
  const m1 = makeMsg({ id: 'm-1', pos: 1, inGame: true, indent: 1 });
  const m2 = makeMsg({ id: 'm-2', pos: 2, inGame: false, indent: 0 });
  const m3 = makeMsg({ id: 'm-3', pos: 3, inGame: true, folded: true, indent: 3 });
  const store = MessageStore.fromSortedOrThrow([m1, m2, m3]);

  assert.equal(findLastVisibleMessage(store, {}, 'IN_GAME', false)?.id, 'm-1');
  assert.equal(findLastVisibleMessage(store, {}, 'ALL', false)?.id, 'm-2');
  assert.equal(findLastVisibleMessage(store, {}, 'ALL', true)?.id, 'm-3');

  const withOptimisticIndent = findLastVisibleMessage(
    store,
    {
      'm-1': {
        ref: m1,
        item: {
          kind: 'INDENT',
          targetIndent: 3,
          optimisticPos: m1.pos,
          timestamp: 1,
          item: { ...m1, indent: 3, optimistic: true, optimisticKind: 'INDENT' },
        },
      },
    },
    'IN_GAME',
    false,
  );
  assert.equal(withOptimisticIndent?.indent, 3);
});
