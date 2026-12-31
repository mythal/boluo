import assert from 'node:assert/strict';
import { type DocumentContent } from '../content';
import { elapse } from './fakeClock';
import { type Compact, FakeServer } from './fakeServer';
import { FakeTransport } from './fakeTransport';
import { startSession } from './startSession';

const CLIENTS = 3;
const ROUNDS = 80;

export type Random = () => number;

/** Mulberry32. */
const createRandom = (seed: number): Random => {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
};

export const below = (random: Random, limit: number) => Math.floor(random() * limit);

export interface SimulatedContent<Content extends DocumentContent> {
  readonly compact: Compact;
  readonly create: (onEdit: () => void) => Content;
  /** Makes one edit that contains the token. */
  readonly edit: (content: Content, token: string, random: Random) => void;
  readonly read: (content: Content) => unknown;
  /** Reads what the server would have after replaying its whole history. */
  readonly replay: (history: readonly Uint8Array[]) => unknown;
  readonly tokens: (history: readonly Uint8Array[]) => readonly string[];
}

/**
 * Lets clients edit one document over a faulty connection, then checks that all of them have every
 * edit exactly once. Returns how often a client had to open the document again. Needs the fake clock.
 */
export const simulate = async <Content extends DocumentContent>(
  kind: SimulatedContent<Content>,
  seed: number,
): Promise<number> => {
  const random = createRandom(seed);
  const server = new FakeServer(kind.compact);
  let isCalm = false;
  let resets = 0;

  const clients = Array.from({ length: CLIENTS }, () => {
    const transport = new FakeTransport(server);
    transport.latency = () => 10 * (1 + below(random, 60));
    transport.nextFault = () => {
      if (isCalm) return 'none';
      const roll = random();
      if (roll < 0.15) return 'request-lost';
      return roll < 0.3 ? 'response-lost' : 'none';
    };
    return startSession(server, kind.create, { transport, random });
  });

  server.onAppended = (seq) => {
    for (const { session } of clients) {
      const copies = below(random, 3);
      for (let copy = 0; copy < copies; copy++) {
        setTimeout(() => session.hint(seq), 10 * below(random, 100));
      }
    }
  };

  const edits: string[] = [];
  for (let round = 0; round < ROUNDS; round++) {
    const { session } = clients[below(random, CLIENTS)]!;
    const roll = random();
    if (roll < 0.6) {
      const token = `e${edits.length}`;
      edits.push(token);
      kind.edit(session.content, token, random);
    } else if (roll < 0.7) {
      if (random() < 0.5) session.poke();
      else session.poll();
    } else if (roll < 0.8) {
      server.takeSnapshot();
      if (random() < 0.7) server.prune();
    } else if (roll < 0.85) {
      server.appendRefusal = server.appendRefusal == null ? 'no-permission' : null;
      if (server.appendRefusal == null) for (const client of clients) client.session.resume();
    }
    await elapse(10 * below(random, 60));
  }

  isCalm = true;
  server.appendRefusal = null;
  for (const { session } of clients) session.resume();
  await elapse(60_000);
  for (const { session } of clients) session.poke();
  await elapse(10_000);

  const expected = kind.replay(server.history);
  for (const { session, transport, errors } of clients) {
    assert.deepEqual(errors, []);
    assert.deepEqual(session.getSnapshot(), { kind: 'saved' });
    assert.deepEqual(kind.read(session.content), expected);
    assert.equal(transport.mostInFlight, 1);
    resets += transport.sent.filter((request) => request.kind === 'open').length - 1;
  }
  assert.deepEqual([...kind.tokens(server.history)].sort(), [...edits].sort());

  const sentBefore = clients.map(({ transport }) => transport.sent.length);
  await elapse(60_000);
  assert.deepEqual(
    clients.map(({ transport }) => transport.sent.length),
    sentBefore,
  );
  return resets;
};
