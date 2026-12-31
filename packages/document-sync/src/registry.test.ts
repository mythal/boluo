import assert from 'node:assert/strict';
import test, { beforeEach, describe } from 'node:test';
import { DocumentSessions } from './registry';
import { elapse, installFakeClock } from './testing/fakeClock';
import { FakeServer } from './testing/fakeServer';
import { FakeTransport } from './testing/fakeTransport';
import { compactOrdered } from './testing/orderedContent';
import { ROUND_TRIP, startOrdered } from './testing/startSession';

const setUp = () => {
  const server = new FakeServer(compactOrdered);
  const transport = new FakeTransport(server);
  const sessions = new DocumentSessions(() => startOrdered(server, { transport }).session);
  return { server, transport, sessions };
};

describe('DocumentSessions', () => {
  beforeEach(installFakeClock);

  test('shares a session until its last holder releases it', async () => {
    const { sessions } = setUp();
    const first = sessions.acquire('doc');
    const second = sessions.acquire('doc');
    assert.equal(first.session, second.session);
    await elapse(ROUND_TRIP);
    first.release();
    first.release();
    await elapse(ROUND_TRIP);
    assert.equal(sessions.find('doc'), second.session);
    second.release();
    await elapse(0);
    assert.equal(sessions.find('doc'), null);
  });

  test('survives a release and acquire in the same task', async () => {
    const { sessions, transport } = setUp();
    const first = sessions.acquire('doc');
    first.release();
    const second = sessions.acquire('doc');
    await elapse(ROUND_TRIP);
    assert.equal(second.session, first.session);
    assert.equal(sessions.find('doc'), second.session);
    assert.equal(transport.sent.length, 1);
  });

  test('saves unsaved edits at once before disposing', async () => {
    const { sessions, server } = setUp();
    const { session, release } = sessions.acquire('doc');
    await elapse(ROUND_TRIP);
    session.content.edit({ type: 'rename', title: 'a' });
    release();
    await elapse(0);
    assert.equal(sessions.find('doc'), session);
    assert.equal(sessions.hasUnsavedEdits, true);
    await elapse(ROUND_TRIP);
    assert.equal(server.history.length, 1);
    assert.equal(sessions.find('doc'), null);
    assert.equal(sessions.hasUnsavedEdits, false);
  });

  test('returns the same session when acquired again while saving', async () => {
    const { sessions } = setUp();
    const first = sessions.acquire('doc');
    await elapse(ROUND_TRIP);
    first.session.content.edit({ type: 'rename', title: 'a' });
    first.release();
    await elapse(10);
    const second = sessions.acquire('doc');
    assert.equal(second.session, first.session);
    await elapse(ROUND_TRIP);
    assert.equal(sessions.find('doc'), second.session);
  });

  test('keeps a stopped session with unsaved edits until they are saved', async () => {
    const { sessions, server } = setUp();
    const { session, release } = sessions.acquire('doc');
    await elapse(ROUND_TRIP);
    server.appendRefusal = 'archived';
    session.content.edit({ type: 'rename', title: 'a' });
    release();
    await elapse(10_000);
    assert.equal(sessions.find('doc'), session);
    assert.equal(sessions.hasUnsavedEdits, true);
    server.appendRefusal = null;
    session.resume();
    await elapse(ROUND_TRIP);
    assert.equal(server.history.length, 1);
    assert.equal(sessions.find('doc'), null);
  });

  test('discarding drops unsaved edits and lets holders acquire a new session', async () => {
    const { sessions, server } = setUp();
    let lease = sessions.acquire('doc');
    const old = lease;
    await elapse(ROUND_TRIP);
    old.session.subscribe(() => {
      if (old.session.getSnapshot().kind === 'disposed') lease = sessions.acquire('doc');
    });
    server.appendRefusal = 'archived';
    old.session.content.edit({ type: 'rename', title: 'a' });
    await elapse(1000);
    sessions.discard('doc');
    assert.notEqual(lease.session, old.session);
    assert.equal(sessions.hasUnsavedEdits, false);

    old.release();
    await elapse(ROUND_TRIP);
    assert.equal(sessions.find('doc'), lease.session);
    assert.deepEqual(lease.session.getSnapshot(), { kind: 'saved' });
    assert.equal(lease.session.content.state.title, '');
  });

  test('releasing a discarded session leaves its successor alone', async () => {
    const { sessions } = setUp();
    const old = sessions.acquire('doc');
    await elapse(ROUND_TRIP);
    sessions.discard('doc');
    const successor = sessions.acquire('doc');
    old.release();
    await elapse(ROUND_TRIP);
    assert.equal(sessions.find('doc'), successor.session);
  });

  test('pokes every session', async () => {
    const { sessions, transport } = setUp();
    sessions.acquire('a');
    sessions.acquire('b');
    await elapse(ROUND_TRIP);
    sessions.pokeAll();
    await elapse(ROUND_TRIP);
    assert.equal(transport.sent.filter((request) => request.kind === 'updates').length, 2);
  });

  test('resuming all asks again where it was refused', async () => {
    const { sessions, server } = setUp();
    server.readRefusal = 'no-permission';
    const { session } = sessions.acquire('doc');
    await elapse(ROUND_TRIP);
    assert.equal(session.getSnapshot().kind, 'cannot-open');
    server.readRefusal = null;
    sessions.resumeAll();
    await elapse(ROUND_TRIP);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
  });

  test('flushing all waits until everything is saved or refused', async () => {
    const { sessions, server } = setUp();
    const { session } = sessions.acquire('doc');
    await elapse(ROUND_TRIP);
    session.content.edit({ type: 'rename', title: 'a' });
    const flushed = sessions.flushAll();
    await elapse(ROUND_TRIP);
    await flushed;
    assert.equal(sessions.hasUnsavedEdits, false);
    assert.equal(server.history.length, 1);

    server.appendRefusal = 'archived';
    session.content.edit({ type: 'rename', title: 'b' });
    const refused = sessions.flushAll();
    await elapse(ROUND_TRIP);
    await refused;
    assert.equal(sessions.hasUnsavedEdits, true);
    sessions.discardAll();
    assert.equal(sessions.hasUnsavedEdits, false);
  });
});
