import type { AppendRequest, DocumentTransport, Refusal } from '@boluo/document-sync';
import {
  ChangeSet,
  GRID_MAP_DOCUMENT_FORMAT,
  commandToSteps,
  createGridMap,
  encodeGridMapBytes,
  encodeMapSteps,
} from '@boluo/grid-map';
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  documentSessionHost,
  endDocumentSessions,
  registerDocumentSessionHost,
  setSessionUser,
} from '../documents/session-host';
import { settle } from '../test-helpers/promises';
import { documentKeyOf } from '../documents/UserDocumentSessions';
import { GridMapSessions } from './GridMapSessions';

const SPACE = 'space';
const DOCUMENT = 'map-doc';
const keyOf = (user: string | null, documentId = DOCUMENT) =>
  documentKeyOf({ user, spaceId: SPACE, documentId });
const ALICE = keyOf('alice');

const paintCell = (base: ReturnType<typeof createGridMap>, x: number, y: number, bg: string) => {
  const changes = new ChangeSet(base);
  changes.set('terrain', x, y, { text: '', badge: '', fg: null, bg });
  return changes.toCommand('paint')!;
};

const setUp = () => {
  const initialMap = createGridMap(10, 10);
  const initialBytes = encodeGridMapBytes(initialMap);
  const server = {
    opened: 0,
    checkedAfter: [] as number[],
    appended: [] as AppendRequest[],
    refusal: null as Refusal | null,
    remoteUpdates: [] as {
      seq: number;
      submissionId: string;
      format: number;
      payload: Uint8Array;
      authorId: string | null;
    }[],
  };
  const transport: DocumentTransport = {
    open: () => {
      server.opened += 1;
      return Promise.resolve({
        kind: 'ok',
        value: {
          snapshot: { seq: 1, format: GRID_MAP_DOCUMENT_FORMAT, state: initialBytes },
          updates: [],
          headSeq: 1,
          layoutSeq: 0,
        },
      });
    },
    updates: (afterSeq) => {
      server.checkedAfter.push(afterSeq);
      const pending = server.remoteUpdates.filter((u) => u.seq > afterSeq);
      const headSeq = pending.at(-1)?.seq ?? Math.max(1, server.appended.length + 1);
      return Promise.resolve({
        kind: 'ok',
        value: { type: 'Updates', updates: pending, headSeq },
      });
    },
    append: (request) => {
      if (server.refusal) return Promise.resolve({ kind: 'refused', reason: server.refusal });
      server.appended.push(request);
      const seq = server.appended.length + 1;
      const { submissionId, format, payload } = request;
      const updates = [{ seq, submissionId, format, payload, authorId: null }];
      const continuation = { type: 'Updates', updates, headSeq: seq } as const;
      return Promise.resolve({ kind: 'ok', value: { type: 'Accepted', seq, continuation } });
    },
  };
  const warnings: boolean[] = [];
  const sessions = new GridMapSessions({
    makeTransport: () => transport,
    onContentError: (error) => assert.fail(String(error)),
    setUnloadWarning: (isNeeded) => warnings.push(isNeeded),
  });
  sessions.setUser('alice');
  const open = async (key: string) => {
    const lease = sessions.acquire(key);
    await settle();
    return lease;
  };
  return { server, sessions, warnings, open };
};

describe('GridMapSessions', () => {
  test('notifies listeners on local edit and warns before unload while unsaved', async () => {
    const { sessions, warnings, open } = setUp();
    const { session } = await open(ALICE);
    let notifications = 0;
    const unsubscribe = sessions.subscribeView(session, () => {
      notifications += 1;
    });

    session.content.executeCommand(paintCell(session.content.map, 1, 1, '#ff0000'));
    assert.equal(notifications, 1);
    assert.equal(warnings.at(-1), true);
    assert.equal(sessions.getView(session).map.layers[0]?.cells['1,1']?.bg, '#ff0000');

    assert.equal(await session.flush(), true);
    assert.equal(warnings.at(-1), false);
    unsubscribe();
  });

  test('storeOf drives edits with stale-base rejection and stable snapshots across conflict changes', async () => {
    const { sessions, open } = setUp();
    const { session } = await open(ALICE);
    const store = sessions.storeOf(session);
    assert.equal(sessions.storeOf(session), store);

    let snapshotEvents = 0;
    const unsubscribe = store.subscribe(() => {
      snapshotEvents += 1;
    });

    const initialSnapshot = store.getSnapshot();
    const paintA = paintCell(initialSnapshot.map, 0, 0, '#111111');
    assert.ok(store.execute(initialSnapshot.map, paintA) != null);
    assert.equal(snapshotEvents, 1);

    // Stale base is rejected.
    const paintStale = paintCell(initialSnapshot.map, 1, 1, '#222222');
    assert.equal(store.execute(initialSnapshot.map, paintStale), null);
    assert.equal(snapshotEvents, 1);

    // Normal flush confirmation keeps the same map reference and snapshot.
    const beforeFlush = store.getSnapshot();
    assert.equal(await session.flush(), true);
    assert.equal(store.getSnapshot(), beforeFlush);
    assert.equal(snapshotEvents, 1);

    unsubscribe();
  });

  test('tracks and dismisses conflict notices when remote edits collide', async () => {
    const { server, sessions, open } = setUp();
    const { session } = await open(ALICE);

    const contested = [2, 2] as const;
    session.content.executeCommand(paintCell(session.content.map, ...contested, '#0000ff'));

    const remoteBase = createGridMap(10, 10);
    const remoteCommand = paintCell(remoteBase, ...contested, '#00ff00');
    const steps = commandToSteps(remoteCommand, remoteBase);
    server.remoteUpdates.push({
      seq: 2,
      submissionId: 'remote-sub',
      format: GRID_MAP_DOCUMENT_FORMAT,
      payload: encodeMapSteps(steps),
      authorId: 'bob',
    });

    sessions.receive(SPACE, { type: 'DOCUMENT_UPDATED', documentId: DOCUMENT, seq: 2 });
    await settle();

    assert.equal(sessions.getView(session).conflict?.overwrittenCells, 1);

    let notifications = 0;
    sessions.subscribeView(session, () => {
      notifications += 1;
    });
    sessions.dismissConflict(session);
    assert.equal(notifications, 1);
    assert.equal(sessions.getView(session).conflict, null);
  });

  test('coexists with other registered hosts in documentSessionHost', async () => {
    const { sessions, open } = setUp();
    const received: string[] = [];
    setSessionUser('alice');
    registerDocumentSessionHost('grid-map', sessions);
    registerDocumentSessionHost('other', {
      receive: (_spaceId, event) => received.push(event.documentId),
      setUser: () => {},
      hasUnsaved: false,
      saveAll: () => Promise.resolve(true),
      discardAll: () => {},
    });

    const { session } = await open(ALICE);
    session.content.executeCommand(paintCell(session.content.map, 0, 0, '#ff0000'));

    assert.equal(documentSessionHost()?.hasUnsaved, true);
    documentSessionHost()?.receive(SPACE, {
      type: 'DOCUMENT_UPDATED',
      documentId: 'other-doc',
      seq: 1,
    });
    assert.deepEqual(received, ['other-doc']);
    assert.equal(await documentSessionHost()?.saveAll(), true);
    assert.equal(documentSessionHost()?.hasUnsaved, false);

    endDocumentSessions();
    assert.equal(sessions.find(ALICE), null);
  });
});
