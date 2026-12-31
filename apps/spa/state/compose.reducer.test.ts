import assert from 'node:assert/strict';
import test from 'node:test';
import { parseModifiers } from '@boluo/interpreter';
import type { ComposeAction, ComposeActionUnion } from './compose.actions';
import {
  canUndoExpansion,
  checkCompose,
  composeReducer,
  hasRestorableDraftBackup,
  makeInitialComposeState,
} from './compose.reducer';

test('selects and clears a character portrait', () => {
  const selection = { characterId: 'character-a', portraitId: 'portrait-a' };
  const selected = composeReducer(makeInitialComposeState(), {
    type: 'selectCharacterPortrait',
    payload: selection,
  });
  assert.deepEqual(selected.selectedCharacterPortrait, selection);

  const cleared = composeReducer(selected, {
    type: 'selectCharacterPortrait',
    payload: null,
  });
  assert.equal(cleared.selectedCharacterPortrait, null);
});

test('keeps a referenced character after sending when it is not the default', () => {
  const state = { ...makeInitialComposeState(), source: '.as @alice; hello' };
  const sent = composeReducer(state, {
    type: 'sent',
    payload: { collapseCharacterReference: false },
  });

  assert.equal(sent.source, '.as @alice; ');
});

test('omits a referenced character after sending when it is the default', () => {
  const state = { ...makeInitialComposeState(), source: '.as @alice; hello' };
  const sent = composeReducer(state, {
    type: 'sent',
    payload: { collapseCharacterReference: true },
  });

  assert.equal(sent.source, '.in ');
});

test('omits an explicit default-character target after sending', () => {
  const state = { ...makeInitialComposeState(), source: '.as @; hello' };
  const sent = composeReducer(state, { type: 'sent', payload: {} });

  assert.equal(sent.source, '.in ');
});

test('a semicolon in the next message does not turn its start into a temporary name', () => {
  const state = { ...makeInitialComposeState(), source: '.as @; hello' };
  const sent = composeReducer(state, { type: 'sent', payload: {} });

  const next = parseModifiers(`${sent.source}wait; what`);
  assert.equal(next.asTarget, null);
  assert.equal(next.rest, 'wait; what');
});

test('restores a failed edit without changing its message id or media', () => {
  const media = new File(['image'], 'image.png', { type: 'image/png' });
  const failedEdit = {
    ...makeInitialComposeState(),
    previewId: 'message-id',
    source: 'edited text',
    media,
    composingAt: 123,
    edit: { time: '2026-08-27T00:00:00.000Z', p: 3, q: 1 },
  };

  const restored = composeReducer(makeInitialComposeState(), {
    type: 'restoreFailedEdit',
    payload: failedEdit,
  });

  assert.equal(restored.previewId, 'message-id');
  assert.equal(restored.source, 'edited text');
  assert.equal(restored.media, media);
  assert.deepEqual(restored.edit, failedEdit.edit);
  assert.equal(restored.composingAt, null);
});

test('keeps the original message attribution while applying speaker overrides', () => {
  const originalMessageAttribution = {
    characterId: null,
    portraitId: null,
    name: 'Original Name',
    color: 'preset:orange',
    inGame: true,
  };
  const state = {
    ...makeInitialComposeState(),
    source: 'hello',
    edit: { time: '2026-08-27T00:00:00.000Z', p: 3, q: 1 },
    originalMessageAttribution,
  };
  assert.equal(checkCompose('', false)(state), null);

  const renamed = composeReducer(state, {
    type: 'setAsTargetText',
    payload: { text: '@character-b', setInGame: true },
  });
  assert.equal(renamed.originalMessageAttribution, originalMessageAttribution);
  assert.equal(renamed.source, '.as @character-b; hello');

  const outOfGame = composeReducer(state, {
    type: 'setInGame',
    payload: { inGame: false },
  });
  assert.equal(outOfGame.originalMessageAttribution, originalMessageAttribution);
  assert.equal(outOfGame.source, '.out hello');

  const restoredInGame = composeReducer(outOfGame, {
    type: 'setInGame',
    payload: { inGame: true },
  });
  assert.equal(restoredInGame.originalMessageAttribution, originalMessageAttribution);
  assert.equal(restoredInGame.source, '.in hello');

  const originalOutOfGame = {
    ...state,
    source: '.in hello',
    originalMessageAttribution: {
      ...originalMessageAttribution,
      name: 'Player',
      inGame: false,
    },
  };
  assert.deepEqual(checkCompose('', false)(originalOutOfGame), { type: 'NO_NAME' });
});

test('setAsTargetText with @ preserves semicolons and newlines as body and selects DefaultCharacter', () => {
  const state = {
    ...makeInitialComposeState(),
    source: 'Wait; what?\nSecond line',
  };
  const updated = composeReducer(state, {
    type: 'setAsTargetText',
    payload: { text: '@', setInGame: true },
  });
  assert.equal(updated.source, '.as @; Wait; what?\nSecond line');
  const parsed = parseModifiers(updated.source);
  assert.deepEqual(parsed.asTarget, { type: 'DefaultCharacter' });
  assert.equal(parsed.rest, 'Wait; what?\nSecond line');
});

test('stageStateCommand nests backups so rewritten drafts and cross-character .st edits are never lost', () => {
  // 1. Draft 'hello' -> stage .st hp-2 -> user rewrites to 'new paragraph' -> stage .st hp-1
  const hello = {
    ...makeInitialComposeState(),
    source: 'hello',
    range: [5, 5] as [number, number],
  };
  const stagedFirst = composeReducer(hello, {
    type: 'stageStateCommand',
    payload: {
      source: '.st hp-2',
      stashDraft: true,
      ensureEmptyRestore: false,
    },
  });
  const rewritten = composeReducer(stagedFirst, {
    type: 'setSource',
    payload: { channelId: 'ch-1', source: 'new paragraph' },
  });
  const stagedSecond = composeReducer(rewritten, {
    type: 'stageStateCommand',
    payload: {
      source: '.st hp-1',
      stashDraft: true,
      ensureEmptyRestore: false,
    },
  });
  assert.equal(stagedSecond.source, '.st hp-1');
  assert.equal(hasRestorableDraftBackup(stagedSecond), true);

  const restoredNew = composeReducer(stagedSecond, { type: 'reset', payload: { restore: true } });
  assert.equal(restoredNew.source, 'new paragraph');
  assert.equal(hasRestorableDraftBackup(restoredNew), true);

  const restoredHello = composeReducer(restoredNew, { type: 'sent', payload: {} });
  assert.equal(restoredHello.source, 'hello');
  assert.equal(restoredHello.backup, undefined);

  // 2. Empty -> own character .st hp-1 -> Orc .as @orc; .st hp-2
  const ownSt = composeReducer(makeInitialComposeState(), {
    type: 'stageStateCommand',
    payload: { source: '.st hp-1', stashDraft: false, ensureEmptyRestore: false },
  });
  const orcAfterOwn = composeReducer(ownSt, {
    type: 'stageStateCommand',
    payload: { source: '.as @orc; .st hp-2', stashDraft: true, ensureEmptyRestore: false },
  });
  const afterSendOrc1 = composeReducer(orcAfterOwn, { type: 'sent', payload: {} });
  assert.equal(afterSendOrc1.source, '.st hp-1');
  const afterSendOwn = composeReducer(afterSendOrc1, { type: 'sent', payload: {} });
  assert.equal(afterSendOwn.source, '');
  assert.equal(afterSendOwn.backup, undefined);

  // 3. Empty -> Goblin (ensureEmptyRestore) -> Orc
  const goblin = composeReducer(makeInitialComposeState(), {
    type: 'stageStateCommand',
    payload: { source: '.as @goblin; .st hp-1', stashDraft: false, ensureEmptyRestore: true },
  });
  const orcAfterGoblin = composeReducer(goblin, {
    type: 'stageStateCommand',
    payload: { source: '.as @orc; .st hp-2', stashDraft: true, ensureEmptyRestore: false },
  });
  const backToGoblin = composeReducer(orcAfterGoblin, { type: 'sent', payload: {} });
  assert.equal(backToGoblin.source, '.as @goblin; .st hp-1');
  const backToEmpty = composeReducer(backToGoblin, { type: 'sent', payload: {} });
  assert.equal(backToEmpty.source, '');
  assert.equal(backToEmpty.backup, undefined);

  // 4. Draft 'hello' -> Goblin -> Orc
  const goblinOverHello = composeReducer(hello, {
    type: 'stageStateCommand',
    payload: { source: '.as @goblin; .st hp-1', stashDraft: true, ensureEmptyRestore: false },
  });
  const orcOverGoblin = composeReducer(goblinOverHello, {
    type: 'stageStateCommand',
    payload: { source: '.as @orc; .st hp-2', stashDraft: true, ensureEmptyRestore: false },
  });
  const restoredGoblin = composeReducer(orcOverGoblin, { type: 'sent', payload: {} });
  assert.equal(restoredGoblin.source, '.as @goblin; .st hp-1');
  const restoredHelloFromStack = composeReducer(restoredGoblin, { type: 'sent', payload: {} });
  assert.equal(restoredHelloFromStack.source, 'hello');
  assert.equal(restoredHelloFromStack.backup, undefined);
});

test('stageStateCommand preserves nested backup when stashing an editMessage session', () => {
  const preEditDraft = { ...makeInitialComposeState(), source: 'draft before edit' };
  const editSession = {
    ...makeInitialComposeState(),
    previewId: 'msg-1',
    source: 'editing msg 1',
    edit: { time: '2026-08-27T00:00:00.000Z', p: 1, q: 1 },
    backup: preEditDraft,
  };

  const staged = composeReducer(editSession, {
    type: 'stageStateCommand',
    payload: { source: '.st hp-1', stashDraft: true, ensureEmptyRestore: false },
  });
  assert.equal(staged.edit, null);
  assert.equal(hasRestorableDraftBackup(staged), true);
  assert.equal(staged.backup?.previewId, 'msg-1');
  assert.equal(staged.backup?.backup?.source, 'draft before edit');

  const restoredEdit = composeReducer(staged, { type: 'sent', payload: {} });
  assert.equal(restoredEdit.previewId, 'msg-1');
  assert.equal(restoredEdit.edit?.time, '2026-08-27T00:00:00.000Z');
  assert.equal(restoredEdit.backup?.source, 'draft before edit');
});

test('stageStateCommand ensureEmptyRestore clears non-default prefix after send but drops placeholder on normal text', () => {
  const empty = makeInitialComposeState();
  const staged = composeReducer(empty, {
    type: 'stageStateCommand',
    payload: {
      source: '.as @goblin; .st hp-1',
      stashDraft: false,
      ensureEmptyRestore: true,
    },
  });
  assert.equal(hasRestorableDraftBackup(staged), false);
  const afterSend = composeReducer(staged, { type: 'sent', payload: {} });
  assert.equal(afterSend.source, '');
  assert.equal(afterSend.backup, undefined);

  const editedToSt = composeReducer(staged, {
    type: 'setSource',
    payload: { channelId: 'ch-1', source: '.as @goblin; .st hp-4' },
  });
  assert.notEqual(editedToSt.backup, undefined);

  const editedToChat = composeReducer(staged, {
    type: 'setSource',
    payload: { channelId: 'ch-1', source: '.as @goblin; Growl!' },
  });
  assert.equal(editedToChat.backup, undefined);
  const sentChat = composeReducer(editedToChat, { type: 'sent', payload: {} });
  assert.equal(sentChat.source, '.as @goblin; ');
});

test('editMessage preserves nested backup stack from staged state commands and across consecutive edits', () => {
  const makeMessage = (id: string, text: string) =>
    ({
      id,
      modified: '2026-08-27T00:00:00.000Z',
      text,
      mediaId: null,
      posP: 1,
      posQ: 1,
      characterId: null,
      portraitId: null,
      name: 'Lin',
      color: '',
      inGame: true,
    }) as ComposeAction<'editMessage'>['payload']['message'];

  const hello = {
    ...makeInitialComposeState(),
    source: 'hello',
    range: [5, 5] as [number, number],
  };
  const staged = composeReducer(hello, {
    type: 'stageStateCommand',
    payload: { source: '.as @goblin; .st hp-2', stashDraft: true, ensureEmptyRestore: false },
  });

  const editing1 = composeReducer(staged, {
    type: 'editMessage',
    payload: { message: makeMessage('msg-1', 'old message 1') },
  });
  const editing2 = composeReducer(editing1, {
    type: 'editMessage',
    payload: { message: makeMessage('msg-2', 'old message 2') },
  });

  // Finishing edit returns to staged .st with nested 'hello' intact.
  const afterEditSent = composeReducer(editing2, { type: 'sent', payload: { edit: true } });
  assert.equal(afterEditSent.source, '.as @goblin; .st hp-2');
  assert.equal(hasRestorableDraftBackup(afterEditSent), true);
  assert.equal(afterEditSent.backup?.source, 'hello');

  // Cancelling edit also returns to staged .st with nested 'hello' intact.
  const afterEditCancel = composeReducer(editing2, { type: 'reset', payload: {} });
  assert.equal(afterEditCancel.source, '.as @goblin; .st hp-2');
  assert.equal(afterEditCancel.backup?.source, 'hello');

  // Sending staged .st then restores 'hello'.
  const restoredHello = composeReducer(afterEditSent, { type: 'sent', payload: {} });
  assert.equal(restoredHello.source, 'hello');
  assert.equal(restoredHello.backup, undefined);
});

test('cancelling a staged state command keeps the modifiers the user typed', () => {
  const staged = composeReducer(
    { ...makeInitialComposeState(), source: '.as @goblin; ' },
    {
      type: 'stageStateCommand',
      payload: { source: '.as @goblin; .st hp-1', stashDraft: false, ensureEmptyRestore: false },
    },
  );
  const cancelled = composeReducer(staged, {
    type: 'stageStateCommand',
    payload: { source: '', stashDraft: false, ensureEmptyRestore: false },
  });
  assert.equal(cancelled.source, '.as @goblin; ');
});

test('cancelling a staged state command drops the speaker prefix it added itself', () => {
  const staged = composeReducer(makeInitialComposeState(), {
    type: 'stageStateCommand',
    payload: { source: '.as @goblin; .st hp-1', stashDraft: false, ensureEmptyRestore: true },
  });
  const cancelled = composeReducer(staged, {
    type: 'stageStateCommand',
    payload: { source: '', stashDraft: false, ensureEmptyRestore: false },
  });
  assert.equal(cancelled.source, '');
});

test('adding dice leaves the cursor before the closing brace', () => {
  const addDice = (marked: string, commandAtStart?: string, alwaysInBraces?: boolean) => {
    const [start, end = start] = [marked.indexOf('|'), marked.lastIndexOf('|')];
    const source = marked.replaceAll('|', '');
    const range: [number, number] = [start, end === start ? end : end - 1];
    const next = composeReducer(
      { ...makeInitialComposeState(), source, range },
      { type: 'addDice', payload: { command: 'd', commandAtStart, alwaysInBraces } },
    );
    assert.equal(next.focused, true);
    assert.equal(next.range[0], next.range[1]);
    return `${next.source.slice(0, next.range[0])}|${next.source.slice(next.range[0])}`;
  };
  for (const [before, after] of [
    ['|', '{d|} '],
    ['攻击|', '攻击 {d|} '],
    ['攻击 |', '攻击 {d|} '],
    ['攻击|很准', '攻击 {d|} 很准'],
    ['|攻击|很准', '攻击 {d|} 很准'],
    // Again, without typing in between.
    ['{d|} ', '{d} {d|} '],
    ['{1d|6} 和', '{1d6} {d|} 和'],
    ['{d| 没写完', '{d {d|} 没写完'],
    // A roll command needs no braces for its own roll.
    ['.r|', '.r d|'],
    ['.r |', '.r d|'],
    ['.rh |', '.rh d|'],
    ['.in .r | 攻击', '.in .r d| 攻击'],
    ['.r |攻击', '.r d| 攻击'],
    ['.r d20 |', '.r d20 {d|} '],
    ['.ra |', '.ra {d|} '],
    ['.me |', '.me {d|} '],
  ] as const) {
    assert.equal(addDice(before), after, before);
  }
  assert.equal(addDice('|', '.sc '), '.sc |');
  assert.equal(addDice('   |', '.sc '), '.sc |');
  assert.equal(addDice('.in |', '.侦查'), '.in .侦查|');
  assert.equal(addDice('.in|', '.侦查'), '.in .侦查|');
  assert.equal(addDice('.me |', '.侦查'), '.me .侦查|');
  assert.equal(addDice('.h @alice; |', '.侦查'), '.h @alice; .侦查|');
  assert.equal(addDice('.as Bob; |', '.共鸣判定 '), '.as Bob; .共鸣判定 |');
  assert.equal(addDice('.as Bob;|', '.共鸣判定 '), '.as Bob; .共鸣判定 |');
  assert.equal(addDice('.as |', '.侦查'), '.as {d|} ');
  assert.equal(addDice('.as Bob|', '.侦查'), '.as Bob {d|} ');
  assert.equal(addDice('.in |hello', '.共鸣判定 '), '.in {d|} hello');
  assert.equal(addDice('攻击|', '.sc '), '攻击 {d|} ');
  assert.equal(addDice('.r |', '.sc ', true), '.r {d|} ');
});

test('changing the whisper recipients keeps the whisper and its roll', () => {
  const change = (
    source: string,
    ...changes: Array<{ add?: string; remove?: string; excludesMaster?: boolean }>
  ) =>
    changes.reduce(
      (state, payload) => composeReducer(state, { type: 'changeWhisperRecipients', payload }),
      { ...makeInitialComposeState(), source },
    ).source;

  assert.equal(change('.h hello', { add: 'alice' }), '.h @alice; hello');
  assert.equal(change('.rh! @alice; d', { add: 'bob' }), '.rh! @bob; @alice; d');
  assert.equal(change('.h @alice; hello', { remove: 'alice' }), '.h hello');
  assert.equal(change('.rh! @alice; @bob; d', { remove: 'bob' }), '.rh! @alice; d');
  assert.equal(change('.rh! @alice; d', { excludesMaster: false }), '.rh @alice; d');
  assert.equal(change('.h hi', { excludesMaster: true, add: 'alice' }), '.h! @alice; hi');
  assert.equal(
    change('.h @alice; @bob; hi', { excludesMaster: true }, { remove: 'bob' }),
    '.h! @alice; hi',
  );
  assert.equal(change('hello', { add: 'alice' }), 'hello');
});

test('changing commands keeps the message and the other recipients', () => {
  const read = (source: string) => {
    const { rest, whisper } = parseModifiers(source);
    return {
      message: rest.trimStart(),
      recipients: new Set(whisper ? whisper.usernames : []),
      excludesMaster: whisper && whisper.excludesMaster,
    };
  };
  const whispers = [
    '',
    '.h ',
    '.h @alice; ',
    '.h @alice; @carol;\n',
    '.h(@alice) ',
    '.rh\n',
    '.h! @alice; ',
    '.h!\n',
  ];
  const others = ['', '.me ', '.mute ', '.in ', '.out ', '.as ', '.as\n', '.as @x; ', '.as Bob; '];
  const messages = [
    '',
    'hi',
    '@bob; hi',
    '@bob;',
    'one; two',
    'one\ntwo; three',
    '; hi',
    '(@bob) hi',
    '! hi',
  ];
  const actions: ComposeActionUnion[] = [
    { type: 'toggleAction', payload: {} },
    { type: 'toggleBroadcast', payload: {} },
    { type: 'toggleInGame', payload: { defaultInGame: true } },
    { type: 'setInGame', payload: { inGame: true } },
    { type: 'setInGame', payload: { inGame: false } },
    { type: 'setAsTargetText', payload: { text: '@dolu', setInGame: true } },
    { type: 'setAsTargetText', payload: { text: '' } },
    { type: 'toggleWhisper', payload: { usernames: ['dave'], excludesMaster: true } },
    { type: 'toggleWhisper', payload: { usernames: [], excludesMaster: false } },
    { type: 'changeWhisperRecipients', payload: { add: 'dave', excludesMaster: true } },
    { type: 'changeWhisperRecipients', payload: { remove: 'alice' } },
  ];

  for (const first of others)
    for (const whisper of whispers)
      for (const second of others)
        for (const message of messages)
          for (const action of actions) {
            const source = first + whisper + second + message;
            const before = read(source);
            const next = composeReducer({ ...makeInitialComposeState(), source }, action);
            const after = read(next.source);
            const label = JSON.stringify([source, action, next.source]);
            assert.equal(after.message, before.message, label);
            let { recipients, excludesMaster } = before;
            if (action.type === 'toggleWhisper') {
              recipients = new Set(whisper === '' ? action.payload.usernames : []);
              excludesMaster = whisper === '' && action.payload.excludesMaster;
            }
            if (action.type === 'changeWhisperRecipients' && whisper !== '') {
              const { add, remove } = action.payload;
              recipients = new Set([...recipients, ...(add == null ? [] : [add])]);
              if (remove != null) recipients.delete(remove);
              excludesMaster = action.payload.excludesMaster ?? excludesMaster;
            }
            assert.deepEqual(after.recipients, recipients, label);
            assert.equal(after.excludesMaster, excludesMaster, label);
            if (next.source !== source) assert.equal(next.range[1], next.source.length, label);
          }
});

test('a newline separates the message only where a command would take it', () => {
  const toggle = (type: 'toggleAction' | 'toggleWhisper', source: string) =>
    composeReducer(
      { ...makeInitialComposeState(), source },
      type === 'toggleWhisper'
        ? { type, payload: { usernames: [], excludesMaster: false } }
        : { type, payload: {} },
    ).source;
  assert.equal(toggle('toggleWhisper', '@bob; hi'), '.h \n@bob; hi');
  assert.equal(toggle('toggleWhisper', '@bob hi'), '.h @bob hi');
  assert.equal(toggle('toggleAction', '.h .me @bob; hi'), '.h \n@bob; hi');
  assert.equal(toggle('toggleAction', '.as .me hello; x'), '.as \nhello; x');
});

test('a whisper can be turned on and off again with the same targets', () => {
  const toggle = (source: string) =>
    composeReducer(
      { ...makeInitialComposeState(), source },
      { type: 'toggleWhisper', payload: { usernames: ['alice', 'bob'], excludesMaster: false } },
    ).source;
  assert.equal(toggle('hello'), '.h @alice; @bob; hello');
  assert.equal(toggle('.h @alice; @bob; hello'), 'hello');
});

test('a quick switch can be undone until the draft changes', () => {
  const undo = { type: 'undoExpansion', payload: {} } as const;
  const switched = composeReducer(
    { ...makeInitialComposeState(), source: 'dl' },
    {
      type: 'quickSwitch',
      payload: { target: '@dolu', rest: '', written: 'dl;' },
    },
  );
  assert.equal(composeReducer(switched, undo).source, 'dl;');

  const written = composeReducer(switched, {
    type: 'setSource',
    payload: { channelId: 'channel', source: `${switched.source}hello` },
  });
  assert.equal(composeReducer(written, undo).source, written.source);

  const sent = composeReducer(switched, { type: 'sent', payload: {} });
  assert.equal(composeReducer(sent, undo).source, sent.source);
});

test('a chosen speaker belongs to the message being written', () => {
  const switched = composeReducer(
    { ...makeInitialComposeState(), source: 'dl' },
    {
      type: 'quickSwitch',
      payload: { target: '@dolu', rest: '', written: 'dl;' },
    },
  );
  assert.equal(switched.isSpeakerChosenForDraft, true);

  const collided = composeReducer(switched, {
    type: 'collided',
    payload: { previewId: switched.previewId, newPreviewId: 'new' },
  });
  assert.equal(collided.isSpeakerChosenForDraft, true);

  const undone = composeReducer(switched, { type: 'undoExpansion', payload: {} });
  assert.ok(!undone.isSpeakerChosenForDraft);
  const sent = composeReducer(switched, { type: 'sent', payload: {} });
  assert.ok(!sent.isSpeakerChosenForDraft);
});

test('undoing a quick switch keeps an earlier choice of the speaker', () => {
  const chosen = composeReducer(
    { ...makeInitialComposeState(), source: 'hi' },
    { type: 'setAsTargetText', payload: { text: '@alice' } },
  );
  const switched = composeReducer(chosen, {
    type: 'quickSwitch',
    payload: { target: '@dolu', rest: '.as @alice; ', written: '.as @alice; ; ' },
  });
  const undone = composeReducer(switched, { type: 'undoExpansion', payload: {} });
  assert.equal(undone.isSpeakerChosenForDraft, true);
});

test('what was decided for a draft is stashed and restored with it', () => {
  let state = composeReducer(
    { ...makeInitialComposeState(), source: 'da' },
    { type: 'setAsTargetText', payload: { text: '@dolu' } },
  );
  state = composeReducer(state, { type: 'dismissNamePrompt', payload: {} });
  const staged = composeReducer(state, {
    type: 'stageStateCommand',
    payload: { source: '.st hp-1', stashDraft: true, ensureEmptyRestore: true },
  });
  const restored = composeReducer(staged, { type: 'sent', payload: {} });
  assert.equal(restored.source, '.as @dolu; da');
  assert.equal(restored.isSpeakerChosenForDraft, true);
  assert.equal(restored.namePrompt, 'Dismissed');

  const cleared = composeReducer(restored, {
    type: 'setSource',
    payload: { channelId: 'channel', source: '' },
  });
  assert.ok(!cleared.isSpeakerChosenForDraft);
  assert.equal(cleared.namePrompt, undefined);
});

const write = (state: ReturnType<typeof makeInitialComposeState>, source: string) =>
  composeReducer(state, { type: 'setSource', payload: { channelId: 'channel', source } });

test('writing `.as` chooses the speaker, until it is removed or the message is sent', () => {
  let state = makeInitialComposeState();
  for (const char of '.as @dolu; da') state = write(state, state.source + char);
  assert.equal(state.isSpeakerChosenForDraft, true);
  assert.ok(!write(state, 'da').isSpeakerChosenForDraft);

  const sent = composeReducer(state, { type: 'sent', payload: {} });
  assert.equal(sent.source, '.as @dolu; ');
  assert.ok(!write(sent, `${sent.source}da`).isSpeakerChosenForDraft);
});

test('canceling a state command keeps the chosen speaker', () => {
  const written = write(makeInitialComposeState(), '.as @dolu; .st hp-1');
  const canceled = composeReducer(written, {
    type: 'stageStateCommand',
    payload: { source: '', stashDraft: false, ensureEmptyRestore: false },
  });
  assert.equal(canceled.source, '.as @dolu; ');
  assert.equal(canceled.isSpeakerChosenForDraft, true);
});

test('a completion can be undone if the caret is at the end', () => {
  const complete = (source: string, caret: number) =>
    composeReducer(makeInitialComposeState(), {
      type: 'completeText',
      payload: { source, caret, written: '.h al;' },
    });
  const undo = { type: 'undoExpansion', payload: {} } as const;
  assert.equal(composeReducer(complete('.h @alice; ', 11), undo).source, '.h al;');
  assert.equal(composeReducer(complete('.h @alice; hi', 11), undo).source, '.h @alice; hi');
});

test('a completion that changes nothing leaves nothing to undo', () => {
  const source = '.h @alice; ';
  const completed = composeReducer(makeInitialComposeState(), {
    type: 'completeText',
    payload: { source, caret: source.length, written: source },
  });
  assert.equal(canUndoExpansion(completed), false);
});

test('replacing `.as` by toggling the game lets another speaker be chosen', () => {
  const chosen = write(makeInitialComposeState(), '.as @dolu; ');
  assert.equal(chosen.isSpeakerChosenForDraft, true);
  const toggled = composeReducer(chosen, {
    type: 'toggleInGame',
    payload: { defaultInGame: true },
  });
  const set = composeReducer(chosen, { type: 'setInGame', payload: { inGame: false } });
  for (const state of [toggled, set]) {
    assert.equal(state.source, '.out ');
    assert.ok(!state.isSpeakerChosenForDraft);
  }
});
