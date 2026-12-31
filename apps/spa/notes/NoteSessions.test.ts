import type { AppendRequest, DocumentTransport, Refusal } from '@boluo/document-sync';
import type { NotePosition } from '@boluo/note';
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { defer, settle } from '../test-helpers/promises';
import { holdSession } from '../documents/held-session';
import {
  endDocumentSessions,
  registerDocumentSessionHost,
  setSessionUser,
} from '../documents/session-host';
import { documentKeyOf } from '../documents/UserDocumentSessions';
import { NoteSessions } from './NoteSessions';

const SPACE = 'space';
const DOCUMENT = 'document';
const keyOf = (user: string | null, documentId = DOCUMENT) =>
  documentKeyOf({ user, spaceId: SPACE, documentId });
const ALICE = keyOf('alice');
const END: NotePosition = 'End';

const setUp = () => {
  const server = {
    opened: 0,
    checkedAfter: [] as number[],
    appended: [] as AppendRequest[],
    refusal: null as Refusal | null,
  };
  const transport: DocumentTransport = {
    open: () => {
      server.opened += 1;
      return Promise.resolve({
        kind: 'ok',
        value: { snapshot: null, updates: [], headSeq: 0, layoutSeq: 0 },
      });
    },
    updates: (afterSeq) => {
      server.checkedAfter.push(afterSeq);
      const headSeq = server.appended.length;
      return Promise.resolve({ kind: 'ok', value: { type: 'Updates', updates: [], headSeq } });
    },
    append: (request) => {
      if (server.refusal) return Promise.resolve({ kind: 'refused', reason: server.refusal });
      server.appended.push(request);
      const seq = server.appended.length;
      const { submissionId, format, payload } = request;
      const updates = [{ seq, submissionId, format, payload, authorId: null }];
      const continuation = { type: 'Updates', updates, headSeq: seq } as const;
      return Promise.resolve({ kind: 'ok', value: { type: 'Accepted', seq, continuation } });
    },
  };
  const uploads = defer<string>();
  const warnings: boolean[] = [];
  const sessions = new NoteSessions({
    makeTransport: () => transport,
    uploadImage: () => uploads.promise,
    onContentError: (error) => assert.fail(String(error)),
    setUnloadWarning: (isNeeded) => warnings.push(isNeeded),
  });
  sessions.setUser('alice');
  const open = async (key: string) => {
    const lease = sessions.acquire(key);
    await settle();
    return { ...lease, ytext: lease.session.content.ytext };
  };
  return { server, sessions, uploads, warnings, open };
};

describe('NoteSessions', () => {
  test('fetches what is announced for the note', async () => {
    const { server, sessions, open } = setUp();
    await open(ALICE);
    const announce = (documentId: string) =>
      sessions.receive(SPACE, { type: 'DOCUMENT_UPDATED', documentId, seq: 1 });
    announce('another');
    await settle();
    assert.deepEqual(server.checkedAfter, []);
    announce(DOCUMENT);
    await settle();
    assert.deepEqual(server.checkedAfter, [0]);
  });

  test('tries again after the metadata changed', async () => {
    const { server, sessions, open } = setUp();
    const { session, ytext } = await open(ALICE);
    server.refusal = 'archived';
    ytext.insert(0, 'a');
    assert.equal(await session.flush(), false);
    assert.equal(session.getSnapshot().kind, 'stopped');

    server.refusal = null;
    sessions.receive(SPACE, { type: 'DOCUMENT_CHANGED', documentId: DOCUMENT });
    assert.equal(await session.flush(), true);
    assert.equal(server.appended.length, 1);
  });

  test('discards the previous user’s sessions and uploads when the user changes', async () => {
    const { server, sessions, warnings, open } = setUp();
    const { session, ytext } = await open(ALICE);
    ytext.insert(0, 'secret');
    sessions.uploads.start(ALICE, [new File([], 'map.png')], END);
    assert.equal(warnings.at(-1), true);

    sessions.setUser('bob');
    await settle();
    assert.equal(session.getSnapshot().kind, 'disposed');
    assert.equal(sessions.find(ALICE), null);
    assert.deepEqual(sessions.uploads.of(ALICE), []);
    assert.equal(warnings.at(-1), false);
    assert.deepEqual(server.appended, []);

    const bob = await open(keyOf('bob'));
    bob.ytext.insert(0, 'bob');
    // As after logging out in another tab, while the current user is fetched again.
    sessions.setUser(undefined);
    sessions.setUser(null);
    await settle();
    assert.equal(bob.session.getSnapshot().kind, 'disposed');
    assert.equal(sessions.find(keyOf('bob')), null);
    assert.equal(warnings.at(-1), false);
  });

  test('opens nothing for someone who is not logged in', async () => {
    const { server, open } = setUp();
    const { session } = await open(keyOf('bob'));
    assert.equal(session.getSnapshot().kind, 'cannot-open');
    assert.equal(server.opened, 0);
  });

  test('warns before unload only while something is unsaved', async () => {
    const { warnings, open } = setUp();
    const { session, ytext } = await open(ALICE);
    assert.equal(warnings.at(-1), false);
    ytext.insert(0, 'a');
    assert.equal(warnings.at(-1), true);
    await session.flush();
    assert.equal(warnings.at(-1), false);
  });

  test('inserts an image after the pane was closed, where it was meant to be', async () => {
    const { sessions, uploads, warnings, open, server } = setUp();
    const { session, ytext, release } = await open(ALICE);
    ytext.insert(0, 'text');
    await session.flush();
    sessions.uploads.start(ALICE, [new File([], 'map.png')], END);
    release();
    await settle();
    assert.equal(warnings.at(-1), true);
    uploads.resolve('asset');
    await settle();
    await settle();
    assert.match(ytext.toJSON(), /^text\s*!\[map\]\(asset:asset\)\s*$/);
    assert.equal(server.appended.length, 2);
    assert.equal(warnings.at(-1), false);
    assert.equal((await open(ALICE)).session === session, false);
  });

  test('drops uploads together with the edits', async () => {
    const { sessions, open } = setUp();
    const { ytext } = await open(ALICE);
    ytext.insert(0, 'a');
    sessions.uploads.start(ALICE, [new File([], 'map.png')], END);
    sessions.discard(ALICE);
    assert.deepEqual(sessions.uploads.of(ALICE), []);
    assert.equal(sessions.find(ALICE), null);
  });

  test('observing an existing session does not reopen it after discard', async () => {
    const { server, sessions, open } = setUp();
    const { session, ytext } = await open(ALICE);
    ytext.insert(0, 'draft');
    let notifications = 0;
    const unsubscribe = sessions.find(ALICE)!.subscribe(() => {
      notifications += 1;
    });
    sessions.discard(ALICE);
    await settle();
    unsubscribe();
    assert.equal(session.getSnapshot().kind, 'disposed');
    assert.equal(sessions.find(ALICE), null);
    assert.equal(notifications, 1);
    assert.equal(server.opened, 1);
  });

  test('drops failed uploads together with the edits, too', async () => {
    const { sessions, uploads, open } = setUp();
    await open(ALICE);
    sessions.uploads.start(ALICE, [new File([], 'map.png')], END);
    uploads.reject(new Error('offline'));
    await settle();
    assert.equal(sessions.uploads.of(ALICE)[0]?.status.type, 'Failed');
    sessions.discard(ALICE);
    assert.deepEqual(sessions.uploads.of(ALICE), []);
  });

  test('saveAll tells whether something is left', async () => {
    const { server, sessions, open } = setUp();
    const { ytext } = await open(ALICE);
    ytext.insert(0, 'a');
    assert.equal(await sessions.saveAll(), true);
    server.refusal = 'no-permission';
    ytext.insert(0, 'b');
    assert.equal(await sessions.saveAll(), false);
    sessions.discardAll();
    assert.equal(await sessions.saveAll(), true);
  });

  test('exposes live preview text for open notes and notifies on edits', async () => {
    const { sessions, open } = setUp();
    assert.equal(sessions.readPreviewText(SPACE, DOCUMENT), null);

    const { ytext } = await open(ALICE);
    assert.equal(sessions.readPreviewText(SPACE, DOCUMENT), '');

    let notifications = 0;
    const unsubscribe = sessions.subscribePreviewText(SPACE, DOCUMENT, () => {
      notifications += 1;
    });
    ytext.insert(0, '![封面](asset:01930000-0000-7000-8000-000000000001)\n正文');
    assert.equal(
      sessions.readPreviewText(SPACE, DOCUMENT),
      '![封面](asset:01930000-0000-7000-8000-000000000001)\n正文',
    );
    assert.ok(notifications > 0);

    sessions.discard(ALICE);
    assert.equal(sessions.readPreviewText(SPACE, DOCUMENT), null);
    unsubscribe();
  });
});

describe('logging out', () => {
  test('leaves no text of the user, even where a note is still shown', async () => {
    const { server, sessions, open } = setUp();
    setSessionUser('alice');
    registerDocumentSessionHost('note', sessions);
    const { ytext, release } = await open(ALICE);
    const held = holdSession(() => sessions.acquire(ALICE));
    held.subscribe(() => {});
    ytext.insert(0, 'a');
    endDocumentSessions();
    release();
    await settle();
    const shown = held.getSnapshot();
    assert.equal(shown?.status.kind, 'cannot-open');
    assert.equal(shown?.session.content.ytext.toJSON(), '');
    assert.equal(server.opened, 1);
    assert.deepEqual(server.appended, []);
    assert.equal(await sessions.saveAll(), true);

    setSessionUser('alice');
    await settle();
    assert.equal(held.getSnapshot()?.status.kind, 'saved');
  });

  test('a host that is installed later knows who is logged in', async () => {
    const { sessions, server, open } = setUp();
    setSessionUser('bob');
    registerDocumentSessionHost('note', sessions);
    await open(keyOf('bob'));
    assert.equal(server.opened, 1);
  });
});

describe('holdSession', () => {
  test('acquires a new session after the old one was discarded', async () => {
    const { server, sessions } = setUp();
    const held = holdSession(() => sessions.acquire(ALICE));
    assert.equal(held.getSnapshot(), null);
    let changes = 0;
    const unsubscribe = held.subscribe(() => (changes += 1));
    const first = held.getSnapshot()?.session;
    await settle();
    first?.content.ytext.insert(0, 'a');
    sessions.discard(ALICE);
    const second = held.getSnapshot();
    assert.notEqual(second?.session, first);
    assert.equal(second?.status.kind, 'loading');
    await settle();
    assert.equal(held.getSnapshot()?.status.kind, 'saved');
    assert.equal(server.opened, 2);

    unsubscribe();
    await settle();
    const changesBefore = changes;
    sessions.discard(ALICE);
    assert.equal(changes, changesBefore);
  });

  test('keeps the session when React subscribes twice', async () => {
    const { server, sessions } = setUp();
    const held = holdSession(() => sessions.acquire(ALICE));
    held.subscribe(() => {})();
    held.subscribe(() => {});
    await settle();
    assert.equal(server.opened, 1);
    assert.equal(held.getSnapshot()?.status.kind, 'saved');
  });
});
