import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { MAX_UPDATE_BYTES } from '@boluo/document-sync';
import {
  below,
  elapse,
  FakeServer,
  ROUND_TRIP,
  startSession,
  installFakeClock,
  type SimulatedContent,
  simulate,
} from '@boluo/document-sync/testing';
import * as Y from 'yjs';
import { replaceText } from './replaceText';
import { NoteContent, readNoteText } from './noteContent';

const update = (seq: number, payload: Uint8Array) => ({
  seq,
  submissionId: String(seq),
  authorId: null,
  format: 1,
  payload,
});

const merge = (payloads: readonly Uint8Array[]): Uint8Array => {
  const doc = new Y.Doc();
  for (const payload of payloads) Y.applyUpdate(doc, payload);
  return Y.encodeStateAsUpdate(doc);
};

const textOf = (...payloads: readonly Uint8Array[]): string => readNoteText(merge(payloads));

const noEdits = () => assert.fail('this was no edit');

test('submits what was typed, however long it took', () => {
  let edits = 0;
  const content = new NoteContent(() => (edits += 1));
  const written = '写了很久。'.repeat(1000);
  for (const [index, character] of [...written].entries()) content.ytext.insert(index, character);
  assert.equal(edits, written.length);
  const submission = content.takeSubmission()!;
  assert.equal(textOf(submission.payload), written);
  assert.equal(content.takeSubmission(), null);
});

test('receives several updates as one change that is not an edit', () => {
  const author = new NoteContent(() => {});
  const payloads = ['一', '二', '三'].map((character, index) => {
    author.ytext.insert(index, character);
    return author.takeSubmission()!.payload;
  });
  const reader = new NoteContent(noEdits);
  let changes = 0;
  reader.ytext.observe(() => (changes += 1));
  reader.receive(
    payloads.map((payload, index) => update(index + 1, payload)),
    false,
  );
  assert.equal(reader.ytext.toJSON(), '一二三');
  assert.equal(changes, 1);
  assert.equal(reader.takeSubmission(), null);
});

test('a snapshot merges with what was typed before it came', () => {
  const author = new NoteContent(() => {});
  author.ytext.insert(0, '旧');
  const { payload } = author.takeSubmission()!;
  const content = new NoteContent(() => {});
  content.ytext.insert(0, '新');
  content.load({ seq: 1, format: 1, state: payload });
  content.load({ seq: 1, format: 1, state: payload });
  assert.equal([...content.ytext.toJSON()].sort().join(''), '新旧');
  assert.equal(textOf(payload, content.takeSubmission()!.payload), content.ytext.toJSON());
});

test('after a rejection, text that was deleted since is not sent again', () => {
  const content = new NoteContent(() => {});
  const manager = new Y.UndoManager(content.ytext);
  content.ytext.insert(0, '短');
  const first = content.takeSubmission()!.payload;
  content.receive([], true);
  content.ytext.insert(1, '长'.repeat(50_000));
  assert.ok(content.takeSubmission()!.payload.length > 100_000);
  content.ytext.insert(0, '头');
  content.withdrawSubmission();
  content.ytext.delete(2, 50_000);
  const { payload } = content.takeSubmission()!;
  assert.ok(payload.length < 200, String(payload.length));
  assert.equal(textOf(first, payload), '头短');
  manager.destroy();
});

test('a large restore sends insertions and deletions in one update', () => {
  const content = new NoteContent(() => {});
  content.ytext.insert(0, '旧'.repeat(160_000));
  const first = content.takeSubmission()!;
  content.receive([], true);
  const next = '新'.repeat(30_000);
  replaceText(content.ytext, next);
  const restore = content.takeSubmission()!;
  assert.ok(restore.payload.length > 64 * 1024);
  assert.equal(content.takeSubmission(), null);
  assert.equal(textOf(first.payload, restore.payload), next);
});

test('re-encodes oversized pending edits without deleted text before sending', () => {
  const content = new NoteContent(() => {});
  const undo = new Y.UndoManager(content.ytext);
  content.ytext.insert(0, '甲'.repeat(400_000));
  content.ytext.delete(1, 399_999);
  const payload = content.takeSubmission()!.payload;
  assert.ok(payload.length < 200);
  assert.equal(textOf(payload), '甲');
  undo.destroy();
});

const simulated: SimulatedContent<NoteContent> = {
  compact: (state, payloads) => merge(state === null ? payloads : [state, ...payloads]),
  create: (onEdit) => new NoteContent(onEdit),
  edit: ({ ytext }, token, random) => {
    const starts = [...ytext.toJSON().matchAll(/<|$/g)].map((match) => match.index);
    ytext.insert(starts[below(random, starts.length)]!, `<${token}>`);
  },
  read: ({ ytext }) => ytext.toJSON(),
  replay: (history) => textOf(...history),
  tokens: (history) => [...textOf(...history).matchAll(/<(.*?)>/g)].map((match) => match[1]!),
};

describe('in a session', () => {
  beforeEach(installFakeClock);

  test('a flush retries both pastes as one update and excludes later typing', async () => {
    const server = new FakeServer(simulated.compact);
    server.maxPayloadBytes = MAX_UPDATE_BYTES;
    const { session, content, transport } = startSession(server, simulated.create);
    await elapse(ROUND_TRIP);
    content.ytext.insert(0, '甲'.repeat(50_000));
    content.ytext.insert(50_000, '乙'.repeat(50_000));
    const pasted = content.ytext.toJSON();
    let saved = false;
    transport.nextFault = () => (transport.appends.length === 1 ? 'response-lost' : 'none');
    const flushed = session.flush().then((ok) => {
      saved = ok;
    });
    content.ytext.insert(0, '新');
    await elapse(50);
    assert.equal(saved, false);
    assert.equal(server.headSeq, 1);
    assert.equal(session.hasUnsavedEdits, true);
    session.poke();
    await elapse(ROUND_TRIP);
    await flushed;
    assert.equal(saved, true);
    assert.equal(session.hasUnsavedEdits, true);
    assert.equal(textOf(...server.history), pasted);
    assert.deepEqual(transport.appends[0], transport.appends[1]);
    await elapse(600);
    assert.equal(session.hasUnsavedEdits, false);
    assert.equal(textOf(...server.history), '新' + pasted);
  });

  test('clients converge without losing or repeating edits', async () => {
    for (let seed = 1; seed <= 10; seed += 1) await simulate(simulated, seed);
  });
});
