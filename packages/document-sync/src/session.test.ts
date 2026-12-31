import assert from 'node:assert/strict';
import test, { beforeEach, describe } from 'node:test';
import { type DocumentContent, type Submission } from './content';
import { type DocumentSnapshot, type DocumentUpdate } from './protocol';
import { elapse, settle, installFakeClock } from './testing/fakeClock';
import { FakeServer } from './testing/fakeServer';
import { FakeTransport, type Fault } from './testing/fakeTransport';
import { type OrderedContent, type Operation, compactOrdered } from './testing/orderedContent';
import { ROUND_TRIP, startOrdered, startSession } from './testing/startSession';

const insert = (item: string, at = 0): Operation => ({ type: 'insert', at, item });
const payloadOf = (...operations: Operation[]) =>
  new TextEncoder().encode(JSON.stringify(operations));

const faults = (...queue: Fault[]) => {
  return () => queue.shift() ?? 'none';
};

let server: FakeServer;
let others = 0;

const storeFromOther = (...operations: Operation[]): number =>
  server.store({ submissionId: `other${++others}`, format: 1, payload: payloadOf(...operations) });

beforeEach(() => {
  installFakeClock();
  server = new FakeServer(compactOrdered);
});

describe('loading', () => {
  test('shows the snapshot and the updates after it', async () => {
    storeFromOther(insert('a'));
    server.takeSnapshot();
    storeFromOther(insert('b', 1));
    const { session, content, transport } = startOrdered(server);
    assert.deepEqual(session.getSnapshot(), { kind: 'loading' });
    await elapse(ROUND_TRIP);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
    assert.deepEqual(content.state.items, ['a', 'b']);
    assert.deepEqual(transport.sent, [{ kind: 'open' }]);
  });

  test('retries a failed load', async () => {
    server.isDown = true;
    const { session, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    assert.deepEqual(session.getSnapshot(), { kind: 'load-failed' });
    server.isDown = false;
    await elapse(1000);
    assert.equal(transport.sent.length, 2);
    await elapse(ROUND_TRIP);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
  });

  test('retries when the opened document has a gap', async () => {
    storeFromOther(insert('a'));
    server.headSeq = 2;
    const { session, content } = startOrdered(server);
    await elapse(ROUND_TRIP);
    assert.deepEqual(session.getSnapshot(), { kind: 'load-failed' });
    assert.deepEqual(content.state.items, []);
    server.headSeq = 1;
    await elapse(1000 + ROUND_TRIP);
    assert.deepEqual(content.state.items, ['a']);
  });

  test('stops when the document cannot be read, and loads it after resuming', async () => {
    storeFromOther(insert('a'));
    server.readRefusal = 'no-permission';
    const { session, content, transport } = startOrdered(server);
    await elapse(60_000);
    session.poke();
    await elapse(ROUND_TRIP);
    assert.deepEqual(session.getSnapshot(), {
      kind: 'cannot-open',
      reason: 'no-permission',
      recovery: 'resume',
    });
    assert.equal(transport.sent.length, 1);
    server.readRefusal = null;
    session.resume();
    await elapse(ROUND_TRIP);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
    assert.deepEqual(content.state.items, ['a']);
  });
});

describe('committing', () => {
  test('waits for a pause of 500 ms', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    content.edit(insert('a'));
    assert.deepEqual(session.getSnapshot(), { kind: 'saving' });
    await elapse(300);
    content.edit(insert('b'));
    await elapse(490);
    assert.equal(transport.appends.length, 0);
    await elapse(10);
    assert.deepEqual(transport.appends[0]?.payload, payloadOf(insert('a'), insert('b')));
    await elapse(ROUND_TRIP);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
    assert.equal(session.hasUnsavedEdits, false);
  });

  test('waits at most 1.5 s while edits continue', async () => {
    const { content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    for (let elapsed = 0; elapsed < 1500; elapsed += 100) {
      assert.equal(transport.appends.length, 0);
      content.edit(insert('a'));
      await elapse(100);
    }
    assert.equal(transport.appends.length, 1);
  });

  test('other requests do not cut the pause short', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    content.edit(insert('a'));
    session.poke();
    await elapse(490);
    assert.equal(transport.appends.length, 0);
    await elapse(10);
    assert.equal(transport.appends.length, 1);
  });

  test('keeps edits made in flight for the next submission', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    transport.latency = () => 1000;
    content.edit(insert('a'));
    await elapse(500);
    content.edit(insert('b'));
    await elapse(1000);
    assert.equal(transport.appends.length, 1);
    await elapse(1000 + ROUND_TRIP);
    assert.equal(transport.appends.length, 2);
    assert.deepEqual(transport.appends[1]?.payload, payloadOf(insert('b')));
    await elapse(2000);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
    assert.equal(transport.mostInFlight, 1);
  });

  test('sends nothing when there is nothing left to submit', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    content.takeSubmission = () => null;
    content.edit(insert('a'));
    await elapse(500);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
    assert.equal(transport.appends.length, 0);
  });

  test('replays local edits on top of updates that came first', async () => {
    const { content } = startOrdered(server);
    await elapse(ROUND_TRIP);
    content.edit(insert('mine'));
    storeFromOther(insert('theirs'));
    await elapse(500 + ROUND_TRIP);
    assert.deepEqual(content.state.items, ['mine', 'theirs']);
  });
});

describe('unknown results', () => {
  test('resends the same submission until it is confirmed, less and less often', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    transport.nextFault = () => 'request-lost';
    content.edit(insert('a'));
    await elapse(500 + ROUND_TRIP);
    assert.deepEqual(session.getSnapshot(), { kind: 'retrying' });
    content.edit(insert('b'));
    await elapse(8000);
    assert.equal(transport.appends.length, 4);
    await elapse(300_000);
    const before = transport.appends.length;
    await elapse(300_000);
    assert.equal(transport.appends.length - before, 10);
    for (const append of transport.appends) assert.deepEqual(append, transport.appends[0]);
    transport.nextFault = () => 'none';
    session.poke();
    await elapse(2 * ROUND_TRIP);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
    assert.equal(server.history.length, 2);
  });

  test('a poll does not hurry a failing request', async () => {
    const server = new FakeServer(compactOrdered);
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    server.isDown = true;
    content.edit({ type: 'rename', title: 'a' });
    void session.flush();
    await elapse(4000);
    const sent = transport.sent.length;
    session.poll();
    await elapse(ROUND_TRIP);
    assert.equal(transport.sent.length, sent);
    server.isDown = false;
    await elapse(30_000);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
  });

  test('starts over with short delays after a poke or a success', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    server.isDown = true;
    content.edit(insert('a'));
    await elapse(60_000);
    session.poke();
    const before = transport.appends.length;
    await elapse(1000 + ROUND_TRIP);
    assert.equal(transport.appends.length, before + 1);

    server.isDown = false;
    await elapse(5000);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
    content.edit(insert('b'));
    assert.deepEqual(session.getSnapshot(), { kind: 'saving' });
  });

  test('jitter shortens the delay by up to half', async () => {
    server.isDown = true;
    const { transport } = startOrdered(server, { random: () => 0 });
    await elapse(500 + ROUND_TRIP);
    assert.equal(transport.sent.length, 2);
  });

  test('a lost response does not store the submission twice', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    transport.nextFault = faults('response-lost');
    content.edit(insert('a'));
    await elapse(500 + ROUND_TRIP);
    storeFromOther(insert('b'));
    session.poke();
    await elapse(ROUND_TRIP);
    assert.equal(transport.appends.length, 2);
    assert.equal(server.history.length, 2);
    assert.deepEqual(content.state.items, ['b', 'a']);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
  });

  test('retries when the transport throws', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    transport.nextFault = () => {
      throw new Error('offline');
    };
    content.edit(insert('a'));
    await elapse(500 + ROUND_TRIP);
    assert.deepEqual(session.getSnapshot(), { kind: 'retrying' });
  });
});

describe('announcements', () => {
  test('fetches announced updates once', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    storeFromOther(insert('a'));
    const seq = storeFromOther(insert('b'));
    session.hint(seq);
    session.hint(seq);
    session.hint(seq - 1);
    await elapse(ROUND_TRIP);
    session.hint(seq);
    session.hint(seq - 1);
    await elapse(ROUND_TRIP);
    assert.deepEqual(content.state.items, ['b', 'a']);
    assert.equal(transport.sent.filter((request) => request.kind === 'updates').length, 1);
  });

  test('its own announcement does not cause a request', async () => {
    const { session, content, transport } = startOrdered(server);
    server.onAppended = (seq) => session.hint(seq);
    await elapse(ROUND_TRIP);
    content.edit(insert('a'));
    await elapse(1000);
    assert.deepEqual(
      transport.sent.map((request) => request.kind),
      ['open', 'append'],
    );
  });

  test('asks only once about an update that the server does not have', async () => {
    const { session, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    session.hint(100);
    await elapse(1000);
    assert.equal(transport.sent.length, 2);
  });

  test('a poll finds updates that were never announced', async () => {
    const server = new FakeServer(compactOrdered);
    const reader = startOrdered(server);
    const writer = startOrdered(server);
    await elapse(ROUND_TRIP);
    writer.content.edit({ type: 'rename', title: 'a' });
    void writer.session.flush();
    await elapse(ROUND_TRIP);
    reader.session.poll();
    await elapse(ROUND_TRIP);
    assert.equal(reader.content.state.title, 'a');
  });

  test('a poke finds updates that were never announced', async () => {
    const { session, content } = startOrdered(server);
    await elapse(ROUND_TRIP);
    storeFromOther(insert('a'));
    await elapse(1000);
    assert.deepEqual(content.state.items, []);
    session.poke();
    await elapse(ROUND_TRIP);
    assert.deepEqual(content.state.items, ['a']);
  });

  test('remembers an announcement when fetching fails', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    transport.nextFault = faults('request-lost');
    session.hint(storeFromOther(insert('a')));
    await elapse(ROUND_TRIP);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
    await elapse(1000 + ROUND_TRIP);
    assert.deepEqual(content.state.items, ['a']);
  });
});

describe('opening again', () => {
  test('after a gap, without applying what came after it', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    storeFromOther(insert('a'));
    storeFromOther(insert('b'));
    const { updates } = server;
    server.updatesAfter = () => ({
      kind: 'ok',
      value: { type: 'Updates', updates: updates.slice(1), headSeq: 2 },
    });
    session.poke();
    await elapse(20);
    assert.deepEqual(content.state.items, []);
    await elapse(ROUND_TRIP);
    assert.deepEqual(content.state.items, ['b', 'a']);
    assert.deepEqual(
      transport.sent.map((request) => request.kind),
      ['open', 'updates', 'open'],
    );
  });

  test('keeps edits that are in flight or pending', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    storeFromOther(insert('theirs'));
    server.takeSnapshot();
    server.prune();
    transport.latency = () => 300;
    content.edit(insert('sent'));
    await elapse(500);
    content.edit(insert('pending'));
    await elapse(5000);
    assert.deepEqual(content.state.items, ['pending', 'sent', 'theirs']);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
    assert.equal(server.history.length, 3);
  });

  test('drops a submission that the loaded snapshot already has', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    transport.nextFault = faults('response-lost');
    content.edit(insert('a'));
    await elapse(500 + ROUND_TRIP);
    server.takeSnapshot();
    server.prune();
    await elapse(5000);
    assert.deepEqual(content.state.items, ['a']);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
    assert.equal(server.history.length, 1);
    // The one whose response was lost, and its retry.
    assert.equal(transport.appends.length, 2);
  });

  test('confirms a submission accepted with Reset when the reopened snapshot covers it', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    storeFromOther(insert('theirs'));
    server.takeSnapshot();
    server.prune();
    content.edit(insert('mine'));
    await elapse(500 + ROUND_TRIP);
    // 'mine' is stored, but the client was told to open the document again.
    server.takeSnapshot();
    server.prune();
    server.appendRefusal = 'archived';
    await elapse(ROUND_TRIP);
    assert.deepEqual(content.state.items, ['mine', 'theirs']);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
    assert.equal(transport.appends.length, 1);
  });
});

class ReplaceableTextContent implements DocumentContent {
  text = '';
  private dirty = false;
  private submitted: string | null = null;

  constructor(private readonly onEdit: () => void) {}

  set(text: string): void {
    this.text = text;
    this.dirty = true;
    this.onEdit();
  }

  canRead(format: number): boolean {
    return format === 1;
  }

  load(snapshot: DocumentSnapshot | null): void {
    this.text = snapshot == null ? '' : new TextDecoder().decode(snapshot.state);
  }

  receive(updates: readonly DocumentUpdate[], includesSubmission: boolean): void {
    if (includesSubmission) this.submitted = null;
    const last = updates.at(-1);
    if (last !== undefined) this.text = new TextDecoder().decode(last.payload);
  }

  takeSubmission(): Submission | null {
    if (!this.dirty && this.submitted === null) return null;
    this.submitted = this.text;
    this.dirty = false;
    return { format: 1, payload: new TextEncoder().encode(this.submitted) };
  }

  withdrawSubmission(): void {
    if (this.submitted !== null) this.dirty = true;
    this.submitted = null;
  }
}

const startReplaceable = () => {
  server = new FakeServer((state, payloads) => payloads.at(-1) ?? state ?? new Uint8Array());
  server.maxPayloadBytes = 1000;
  return startSession(server, (onEdit) => new ReplaceableTextContent(onEdit));
};

describe('submissions that are not accepted', () => {
  test('without permission: keeps edits, follows others, and submits after resuming', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    server.appendRefusal = 'no-permission';
    content.edit(insert('mine'));
    await elapse(500 + ROUND_TRIP);
    const stopped = {
      kind: 'stopped',
      reason: 'no-permission',
      recovery: 'resume',
      hasUnsavedEdits: true,
    };
    assert.deepEqual(session.getSnapshot(), stopped);

    session.hint(storeFromOther(insert('theirs')));
    content.edit(insert('later'));
    session.poke();
    await elapse(10_000);
    assert.deepEqual(content.state.items, ['later', 'mine', 'theirs']);
    assert.deepEqual(session.getSnapshot(), stopped);
    assert.equal(transport.appends.length, 1);

    server.appendRefusal = null;
    session.resume();
    await elapse(3 * ROUND_TRIP);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
    assert.equal(transport.appends[1]?.submissionId, transport.appends[0]?.submissionId);
    assert.deepEqual(transport.appends[1]?.payload, transport.appends[0]?.payload);
  });

  test('an announcement from before a rejected submission is not forgotten', async () => {
    const { session, content } = startOrdered(server);
    await elapse(ROUND_TRIP);
    server.maxPayloadBytes = 0;
    session.poke();
    content.edit(insert('mine'));
    void session.flush();
    await elapse(10);
    session.hint(storeFromOther(insert('theirs')));
    await elapse(3 * ROUND_TRIP);
    assert.equal(session.getSnapshot().kind, 'stopped');
    assert.deepEqual(content.state.items, ['mine', 'theirs']);
  });

  test('a submission stored before permission was lost is confirmed by reading', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    transport.nextFault = faults('response-lost');
    content.edit(insert('a'));
    await elapse(500 + ROUND_TRIP);
    server.appendRefusal = 'no-permission';
    session.poke();
    await elapse(3 * ROUND_TRIP);
    assert.deepEqual(session.getSnapshot(), {
      kind: 'stopped',
      reason: 'no-permission',
      recovery: 'resume',
      hasUnsavedEdits: false,
    });
    assert.deepEqual(content.state.items, ['a']);
  });

  test('resuming while a refusal is on its way asks again', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    server.appendRefusal = 'no-permission';
    transport.latency = () => 100;
    content.edit(insert('a'));
    await elapse(650);
    server.appendRefusal = null;
    session.resume();
    await elapse(300);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
  });

  test('too large: tries again after the next edit, with a new submission', async () => {
    const { session, content, transport } = startReplaceable();
    await elapse(ROUND_TRIP);
    content.set('x'.repeat(5000));
    await elapse(500 + ROUND_TRIP);
    const stopped = {
      kind: 'stopped',
      reason: 'too-large',
      recovery: 'edit',
      hasUnsavedEdits: true,
    };
    assert.deepEqual(session.getSnapshot(), stopped);
    session.poke();
    await elapse(10_000);
    assert.equal(transport.appends.length, 1);

    content.set('x'.repeat(4000));
    await elapse(500 + ROUND_TRIP);
    assert.deepEqual(session.getSnapshot(), stopped);

    content.set('x'.repeat(100));
    await elapse(500 + ROUND_TRIP);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
    assert.equal(new Set(transport.appends.map((append) => append.submissionId)).size, 3);

    const reader = startSession(server, (onEdit) => new ReplaceableTextContent(onEdit));
    await elapse(ROUND_TRIP);
    assert.equal(reader.content.text, 'x'.repeat(100));
  });

  test('too large: retries automatically when an edit during the rejected request fits', async () => {
    const { session, content, transport } = startReplaceable();
    await elapse(ROUND_TRIP);

    content.set('x'.repeat(5000));
    await elapse(500 + 20);
    assert.equal(transport.appends.length, 1);
    content.set('x'.repeat(100));
    await elapse(ROUND_TRIP);
    await elapse(500 + ROUND_TRIP);
    assert.equal(transport.appends.length, 2);
    assert.notEqual(transport.appends[0]?.submissionId, transport.appends[1]?.submissionId);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
  });

  test('too large: flush waits for the retry of an edit which fits', async () => {
    const { session, content, transport } = startReplaceable();
    await elapse(ROUND_TRIP);

    content.set('x'.repeat(5000));
    await elapse(500 + 20);
    assert.equal(transport.appends.length, 1);
    content.set('x'.repeat(100));
    const flushed = session.flush();
    await elapse(ROUND_TRIP * 2);
    assert.equal(await flushed, true);
    assert.equal(transport.appends.length, 2);
    assert.notEqual(transport.appends[0]?.submissionId, transport.appends[1]?.submissionId);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
  });
});

describe('at-seq precondition', () => {
  test('rebases and immediately retries with a new submissionId and baseSeq after Stale', async () => {
    const { session, content, transport } = startOrdered(server, { mode: 'at-seq' });
    await elapse(ROUND_TRIP);
    storeFromOther(insert('first'));
    session.poke();
    await elapse(ROUND_TRIP);

    content.edit(insert('mine', 1));
    await elapse(500);
    storeFromOther(insert('theirs', 1));
    const statuses: string[] = [];
    session.subscribe(() => statuses.push(session.getSnapshot().kind));
    await elapse(ROUND_TRIP * 2);

    assert.equal(transport.appends.length, 2);
    assert.deepEqual(transport.appends[0]?.precondition, { type: 'AtSeq', baseSeq: 1 });
    assert.deepEqual(transport.appends[1]?.precondition, { type: 'AtSeq', baseSeq: 2 });
    assert.notEqual(transport.appends[0]?.submissionId, transport.appends[1]?.submissionId);
    assert.ok(!statuses.includes('retrying'));
    assert.ok(!statuses.includes('stopped'));
    assert.deepEqual(content.state.items, ['first', 'mine', 'theirs']);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
  });

  test('reopens after Stale with Reset and retries at the snapshot seq', async () => {
    const { session, content, transport } = startOrdered(server, { mode: 'at-seq' });
    await elapse(ROUND_TRIP);
    content.edit(insert('mine'));
    await elapse(500);
    storeFromOther(insert('theirs'));
    server.takeSnapshot();
    server.prune();
    await elapse(ROUND_TRIP * 3);

    assert.equal(transport.sent.filter((request) => request.kind === 'open').length, 2);
    assert.deepEqual(transport.appends[0]?.precondition, { type: 'AtSeq', baseSeq: 0 });
    assert.deepEqual(transport.appends[1]?.precondition, { type: 'AtSeq', baseSeq: 1 });
    assert.deepEqual(content.state.items, ['mine', 'theirs']);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
  });

  test('a lost response on a stored AtSeq submission returns Accepted on retry instead of Stale', async () => {
    const { session, content, transport } = startOrdered(server, { mode: 'at-seq' });
    await elapse(ROUND_TRIP);
    transport.nextFault = faults('response-lost');
    content.edit(insert('mine'));
    await elapse(500 + ROUND_TRIP);
    storeFromOther(insert('theirs'));
    session.poke();
    await elapse(ROUND_TRIP);

    assert.equal(transport.appends.length, 2);
    assert.equal(transport.appends[1]?.submissionId, transport.appends[0]?.submissionId);
    assert.deepEqual(transport.appends[0]?.precondition, { type: 'AtSeq', baseSeq: 0 });
    assert.deepEqual(transport.appends[1]?.precondition, { type: 'AtSeq', baseSeq: 0 });
    assert.equal(server.history.length, 2);
    assert.deepEqual(content.state.items, ['theirs', 'mine']);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
  });

  test('keeps baseSeq frozen across request-lost retries', async () => {
    const { session, content, transport } = startOrdered(server, { mode: 'at-seq' });
    await elapse(ROUND_TRIP);
    transport.nextFault = () => 'request-lost';
    content.edit(insert('mine'));
    await elapse(500 + ROUND_TRIP);
    storeFromOther(insert('theirs'));
    await elapse(4000);
    assert.ok(transport.appends.length >= 2);
    for (const append of transport.appends) {
      assert.equal(append.submissionId, transport.appends[0]?.submissionId);
      assert.deepEqual(append.precondition, { type: 'AtSeq', baseSeq: 0 });
    }
    transport.nextFault = () => 'none';
    session.poke();
    await elapse(ROUND_TRIP * 2);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
    assert.deepEqual(content.state.items, ['mine', 'theirs']);
  });
});

describe('content that cannot be applied', () => {
  test('stops at an unknown format, after the updates before it', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    storeFromOther(insert('a'));
    server.store({ submissionId: 'new', format: 2, payload: new Uint8Array() });
    storeFromOther(insert('b'));
    session.poke();
    await elapse(ROUND_TRIP);
    session.resume();
    session.poke();
    await elapse(10_000);
    assert.deepEqual(content.state.items, ['a']);
    assert.deepEqual(session.getSnapshot(), {
      kind: 'stopped',
      reason: 'unsupported-format',
      recovery: 'reload',
      hasUnsavedEdits: false,
    });
    assert.equal(transport.sent.length, 2);
  });

  test('stops at a snapshot of unknown format', async () => {
    server.snapshot = { seq: 1, format: 2, state: new Uint8Array() };
    server.headSeq = 1;
    const { session } = startOrdered(server);
    await elapse(ROUND_TRIP);
    assert.deepEqual(session.getSnapshot(), {
      kind: 'cannot-open',
      reason: 'unsupported-format',
      recovery: 'reload',
    });
  });

  test('cannot open when an initial update has an unknown format or broken content', async () => {
    server.store({ submissionId: 'new', format: 2, payload: new Uint8Array() });
    const unknown = startOrdered(server);
    await elapse(ROUND_TRIP);
    assert.deepEqual(unknown.session.getSnapshot(), {
      kind: 'cannot-open',
      reason: 'unsupported-format',
      recovery: 'reload',
    });

    const brokenServer = new FakeServer(compactOrdered);
    brokenServer.store({ submissionId: 'bad', format: 1, payload: new Uint8Array([1]) });
    const broken = startOrdered(brokenServer);
    await elapse(ROUND_TRIP);
    assert.deepEqual(broken.session.getSnapshot(), {
      kind: 'cannot-open',
      reason: 'broken-content',
      recovery: 'reload',
    });
    assert.ok(broken.errors[0] instanceof SyntaxError);
  });

  test('stops and reports the error when applying throws', async () => {
    const { session, transport, errors } = startOrdered(server);
    await elapse(ROUND_TRIP);
    server.store({ submissionId: 'bad', format: 1, payload: new Uint8Array([1]) });
    session.poke();
    await elapse(ROUND_TRIP);
    session.resume();
    session.poke();
    await elapse(10_000);
    assert.deepEqual(session.getSnapshot(), {
      kind: 'stopped',
      reason: 'broken-content',
      recovery: 'reload',
      hasUnsavedEdits: false,
    });
    assert.ok(errors[0] instanceof SyntaxError);
    assert.equal(transport.sent.length, 2);
  });
});

describe('flush', () => {
  test('saves at once and waits only for earlier edits', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    transport.latency = () => 100;
    content.edit(insert('a'));
    const flushed = session.flush();
    assert.equal(transport.appends.length, 1);
    content.edit(insert('b'));
    await elapse(200);
    assert.equal(await flushed, true);
    assert.equal(session.hasUnsavedEdits, true);
  });

  test('includes edits made while another submission is in flight', async () => {
    const { session, content, transport } = startOrdered(server);
    await elapse(ROUND_TRIP);
    transport.latency = () => 100;
    content.edit(insert('a'));
    void session.flush();
    content.edit(insert('b'));
    let saved: boolean | null = null;
    void session.flush().then((value) => (saved = value));
    await elapse(250);
    assert.equal(saved, null);
    await elapse(200);
    assert.equal(saved, true);
    assert.equal(server.history.length, 2);
  });

  test('resolves to false when the session stops', async () => {
    const { session, content } = startOrdered(server);
    await elapse(ROUND_TRIP);
    server.appendRefusal = 'archived';
    content.edit(insert('a'));
    const flushed = session.flush();
    await elapse(ROUND_TRIP);
    assert.equal(await flushed, false);
    assert.equal(await session.flush(), false);
  });

  test('has nothing to wait for without unsaved edits', async () => {
    const { session } = startOrdered(server);
    assert.equal(await session.flush(), true);
  });
});

test('keeps the same snapshot while the status stays the same', async () => {
  const { session, content } = startOrdered(server);
  await elapse(ROUND_TRIP);
  let changes = 0;
  session.subscribe(() => (changes += 1));
  const saved = session.getSnapshot();
  session.poke();
  await elapse(ROUND_TRIP);
  assert.equal(session.getSnapshot(), saved);
  content.edit(insert('a'));
  const saving = session.getSnapshot();
  content.edit(insert('b'));
  assert.equal(session.getSnapshot(), saving);
  assert.equal(changes, 1);
});

test('does nothing after being disposed', async () => {
  const { session, content, transport } = startOrdered(server);
  await elapse(ROUND_TRIP);
  content.edit(insert('a'));
  const flushed = session.flush();
  session.dispose();
  assert.equal(await flushed, false);
  assert.deepEqual(session.getSnapshot(), { kind: 'disposed' });
  session.poke();
  session.resume();
  content.edit(insert('b'));
  await elapse(10_000);
  await settle();
  assert.equal(transport.sent.length, 2);
});

test('aborts the in-flight request when disposed', async () => {
  let activeSignal: AbortSignal | undefined;
  let resolveAppend!: () => void;
  const { session, content } = startOrdered(server, {
    transport: Object.assign(new FakeTransport(server), {
      append: (_request: Parameters<FakeTransport['append']>[0], signal?: AbortSignal) => {
        activeSignal = signal;
        return new Promise<{ kind: 'unknown' }>((resolve) => {
          resolveAppend = () => resolve({ kind: 'unknown' });
        });
      },
    }),
  });
  await elapse(ROUND_TRIP);
  content.edit(insert('a'));
  void session.flush();
  await settle();
  assert.equal(activeSignal?.aborted, false);
  session.dispose();
  assert.equal(activeSignal?.aborted, true);
  resolveAppend();
  await settle();
});

describe('catchUp', () => {
  test('resolves once the update has arrived, without waiting for an announcement', async () => {
    const { session, content } = startOrdered(server);
    await elapse(ROUND_TRIP);
    storeFromOther(insert('theirs'));
    const caughtUp = session.catchUp(server.headSeq);
    await elapse(ROUND_TRIP);
    assert.equal(await caughtUp, true);
    assert.deepEqual(content.state.items, ['theirs']);
  });

  test('resolves after opening again when the updates are gone', async () => {
    const { session, content } = startOrdered(server);
    await elapse(ROUND_TRIP);
    storeFromOther(insert('theirs'));
    server.takeSnapshot();
    server.prune();
    const caughtUp = session.catchUp(server.headSeq);
    await elapse(ROUND_TRIP * 2);
    assert.equal(await caughtUp, true);
    assert.deepEqual(content.state.items, ['theirs']);
  });

  test('resolves to false when the session stops first', async () => {
    const { session } = startOrdered(server);
    await elapse(ROUND_TRIP);
    storeFromOther(insert('theirs'));
    server.readRefusal = 'no-permission';
    const caughtUp = session.catchUp(server.headSeq);
    await elapse(ROUND_TRIP);
    assert.equal(await caughtUp, false);
  });
});

describe('layoutChanged', () => {
  const start = () => startOrdered(server, { mode: 'at-seq' });
  const changesSeen = (content: OrderedContent) => content.loads.map((load) => load.layoutChanged);
  const loseUpdates = () => {
    server.takeSnapshot();
    server.prune();
  };

  test('is false for the first load, and for changes which are already in place', async () => {
    storeFromOther(insert('one'));
    server.layoutSeq = 1;
    loseUpdates();
    const { session, content } = start();
    await elapse(ROUND_TRIP);
    storeFromOther(insert('two'));
    loseUpdates();
    session.poll();
    await elapse(ROUND_TRIP * 2);
    assert.deepEqual(changesSeen(content), [false, false]);
  });

  test('is true when the layout changed after the last known update', async () => {
    const { session, content } = start();
    await elapse(ROUND_TRIP);
    storeFromOther(insert('one'));
    server.layoutSeq = 1;
    storeFromOther(insert('two'));
    loseUpdates();
    session.poll();
    await elapse(ROUND_TRIP * 2);
    assert.deepEqual(changesSeen(content), [false, true]);
  });

  test('is false when only the own submission changed it', async () => {
    const { session, content } = start();
    await elapse(ROUND_TRIP);
    const append = server.append.bind(server);
    server.append = (request) => {
      const outcome = append(request);
      server.layoutSeq = server.headSeq;
      loseUpdates();
      return outcome.kind === 'ok' && outcome.value.type === 'Accepted'
        ? { ...outcome, value: { ...outcome.value, continuation: { type: 'Reset' } } }
        : outcome;
    };
    content.edit(insert('mine'));
    const saved = session.flush();
    await elapse(ROUND_TRIP * 2);
    assert.equal(await saved, true);
    assert.deepEqual(changesSeen(content), [false, false]);
  });
});
