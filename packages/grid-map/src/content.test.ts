import assert from 'node:assert/strict';
import test, { beforeEach, describe } from 'node:test';
import {
  DocumentSession,
  type AppendRequest,
  type AppendResult,
  type Continuation,
  type DocumentSnapshot,
  type DocumentTransport,
  type DocumentUpdate,
  type OpenedDocument,
  type Outcome,
  type Refusal,
  GRID_MAP_MAX_UPDATE_BYTES,
} from '@boluo/document-sync';
import { ChangeSet } from './command';
import {
  GridMapDocumentContent,
  type GridMapConflictNotice,
  restoreGridMapVersion,
} from './content';
import { appendGmModeLog } from './log';
import { type GridMap, createGridMap, findLayer, getCell, gridMapEquals } from './model';
import {
  createLayerCommand,
  removeLayerCommand,
  reorderLayerCommand,
  setDefaultLayerCommand,
} from './operations';
import {
  GRID_MAP_DOCUMENT_FORMAT,
  applyMapSteps,
  commandToSteps,
  decodeGridMapBytes,
  decodeMapStepsBytes,
  encodeGridMapBytes,
  encodeMapSteps,
  encodeReplaceStep,
} from './steps';

const installFakeClock = () => {
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();

  globalThis.setTimeout = ((fn: () => void, ms = 0) => {
    const id = nextId++;
    timers.set(id, { at: now + ms, fn });
    return id as unknown as ReturnType<typeof setTimeout>;
  }) as typeof setTimeout;
  globalThis.clearTimeout = ((id: ReturnType<typeof setTimeout>) => {
    timers.delete(id as unknown as number);
  }) as typeof clearTimeout;

  const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };

  const elapse = async (ms: number) => {
    const target = now + ms;
    await settle();
    for (;;) {
      let earliest: { id: number; at: number; fn: () => void } | null = null;
      for (const [id, timer] of timers) {
        if (timer.at <= target && (earliest == null || timer.at < earliest.at)) {
          earliest = { id, ...timer };
        }
      }
      if (earliest == null) break;
      timers.delete(earliest.id);
      now = earliest.at;
      earliest.fn();
      await settle();
    }
    now = target;
    await settle();
  };

  const restore = () => {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  };
  return { elapse, settle, restore };
};

class InMemoryGridMapServer {
  headSeq = 1;
  layoutSeq = 0;
  snapshot: DocumentSnapshot;
  updates: DocumentUpdate[] = [];
  appendRefusal: Refusal | null = null;
  forceResetOnReplace = false;
  private readonly seqBySubmission = new Map<string, number>();

  constructor(initial = createGridMap(10, 10)) {
    this.snapshot = {
      seq: 1,
      format: GRID_MAP_DOCUMENT_FORMAT,
      state: encodeGridMapBytes(initial),
    };
  }

  open(): Outcome<OpenedDocument> {
    return {
      kind: 'ok',
      value: {
        snapshot: this.snapshot,
        updates: this.after(this.snapshot.seq),
        headSeq: this.headSeq,
        layoutSeq: this.layoutSeq,
      },
    };
  }

  append(request: AppendRequest): Outcome<AppendResult> {
    if (this.appendRefusal != null) {
      return { kind: 'refused', reason: this.appendRefusal };
    }
    const existing = this.seqBySubmission.get(request.submissionId);
    if (existing != null) {
      return {
        kind: 'ok',
        value: {
          type: 'Accepted',
          seq: existing,
          continuation: this.continueFrom(request.knownSeq),
        },
      };
    }
    if (request.payload.length > GRID_MAP_MAX_UPDATE_BYTES) {
      return { kind: 'ok', value: { type: 'Rejected', reason: 'too-large' } };
    }
    if (request.precondition.type === 'AtSeq' && request.precondition.baseSeq !== this.headSeq) {
      return {
        kind: 'ok',
        value: { type: 'Stale', continuation: this.continueFrom(request.knownSeq) },
      };
    }
    const base = this.materializeHead();
    const steps = decodeMapStepsBytes(request.payload);
    const next = applyMapSteps(base, steps);
    const seq = ++this.headSeq;
    const update: DocumentUpdate = {
      seq,
      submissionId: request.submissionId,
      authorId: 'tester',
      format: request.format,
      payload: request.payload.slice(),
    };
    this.updates.push(update);
    this.seqBySubmission.set(request.submissionId, seq);

    const hasReplace = steps.some((step) => step.type === 'replace');
    if (hasReplace || steps.some((step) => step.type === 'resize')) {
      this.layoutSeq = seq;
      this.snapshot = {
        seq,
        format: GRID_MAP_DOCUMENT_FORMAT,
        state: encodeGridMapBytes(next),
      };
    }
    const continuation: Continuation =
      hasReplace && this.forceResetOnReplace
        ? { type: 'Reset' }
        : this.continueFrom(request.knownSeq);
    return {
      kind: 'ok',
      value: { type: 'Accepted', seq, continuation },
    };
  }

  updatesAfter(afterSeq: number): Outcome<Continuation> {
    return { kind: 'ok', value: this.continueFrom(afterSeq) };
  }

  materializeHead(): GridMap {
    let map = decodeGridMapBytes(this.snapshot.state);
    for (const update of this.after(this.snapshot.seq)) {
      map = applyMapSteps(map, decodeMapStepsBytes(update.payload));
    }
    return map;
  }

  prune(): void {
    this.snapshot = {
      seq: this.headSeq,
      format: GRID_MAP_DOCUMENT_FORMAT,
      state: encodeGridMapBytes(this.materializeHead()),
    };
    this.updates = [];
  }

  /** What the server does for `/documents/restore_version`, apart from the backup. */
  restore(target: GridMap, submissionId = `restore-${this.headSeq}`): number {
    const outcome = this.append({
      submissionId,
      precondition: { type: 'AtSeq', baseSeq: this.headSeq },
      knownSeq: this.headSeq,
      format: GRID_MAP_DOCUMENT_FORMAT,
      payload: encodeMapSteps([encodeReplaceStep(target)]),
    });
    assert.ok(outcome.kind === 'ok' && outcome.value.type === 'Accepted');
    return outcome.value.seq;
  }

  private after(seq: number): DocumentUpdate[] {
    return this.updates.filter((update) => update.seq > seq);
  }

  private continueFrom(afterSeq: number): Continuation {
    const updates = this.after(afterSeq);
    if (afterSeq + updates.length !== this.headSeq) return { type: 'Reset' };
    return { type: 'Updates', updates, headSeq: this.headSeq };
  }
}

const makePaint = (map: GridMap, x: number, y: number, bg: string, text = '') => {
  const cs = new ChangeSet(map);
  cs.set('terrain', x, y, { text, badge: '', fg: null, bg });
  return cs.toCommand('paint')!;
};

const createRandom = (seed: number) => {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
};

describe('GridMapDocumentContent', () => {
  let clock: ReturnType<typeof installFakeClock>;
  let subSeq = 0;

  beforeEach(() => {
    clock = installFakeClock();
    subSeq = 0;
  });

  const makeClient = (
    server: InMemoryGridMapServer,
    options: {
      onConflict?: (notice: GridMapConflictNotice) => void;
      nextFault?: () => 'none' | 'request-lost' | 'response-lost';
      latency?: () => number;
    } = {},
  ) => {
    const sent: AppendRequest[] = [];
    const wait = (ms: number) =>
      ms <= 0 ? Promise.resolve() : new Promise<void>((resolve) => setTimeout(resolve, ms));
    const call = async <T>(fn: () => Outcome<T>): Promise<Outcome<T>> => {
      const fault = options.nextFault?.() ?? 'none';
      const delay = options.latency?.() ?? 0;
      await wait(delay);
      const outcome: Outcome<T> = fault === 'request-lost' ? { kind: 'unknown' } : fn();
      await wait(delay);
      return fault === 'response-lost' ? { kind: 'unknown' } : outcome;
    };
    const transport: DocumentTransport = {
      open: () => call(() => server.open()),
      updates: (afterSeq) => call(() => server.updatesAfter(afterSeq)),
      append: (req) => {
        sent.push(req);
        return call(() => server.append(req));
      },
    };
    const errors: unknown[] = [];
    const conflicts: GridMapConflictNotice[] = [];
    const session = new DocumentSession({
      transport,
      createContent: (onEdit) =>
        new GridMapDocumentContent(onEdit, {
          onConflict: (notice) => {
            conflicts.push(notice);
            options.onConflict?.(notice);
          },
        }),
      createSubmissionId: () => `sub-${++subSeq}`,
      onContentError: (error) => errors.push(error),
      random: () => 0.5,
    });
    return { session, content: session.content, sent, errors, conflicts };
  };

  test('two clients editing the same cell concurrently converge via Stale rebase', async () => {
    try {
      const server = new InMemoryGridMapServer(createGridMap(8, 8));
      const a = makeClient(server);
      const bConflicts: GridMapConflictNotice[] = [];
      const b = makeClient(server, { onConflict: (notice) => bConflicts.push(notice) });
      await clock.elapse(10);

      a.content.executeCommand(makePaint(a.content.map, 2, 3, '#ff0000'));
      b.content.executeCommand(makePaint(b.content.map, 2, 3, '#0000ff'));
      const fa = a.session.flush();
      const fb = b.session.flush();
      await clock.elapse(50);

      assert.equal(await fa, true);
      assert.equal(await fb, true);
      assert.equal(b.sent.length, 2);
      assert.equal(bConflicts.length, 1);
      assert.equal(bConflicts[0]?.overwrittenCells, 1);

      a.session.poke();
      await clock.elapse(20);
      assert.ok(gridMapEquals(a.content.map, b.content.map));
      assert.equal(getCell(a.content.map, 'terrain', 2, 3)?.bg, '#0000ff');
      assert.deepEqual(a.errors, []);
      assert.deepEqual(b.errors, []);
    } finally {
      clock.restore();
    }
  });

  test('own confirmed submission returned alongside remote resize still shifts pending edits', async () => {
    try {
      const server = new InMemoryGridMapServer(createGridMap(6, 6));
      const aFaults: ('none' | 'response-lost')[] = ['none', 'response-lost'];
      const a = makeClient(server, { nextFault: () => aFaults.shift() ?? 'none' });
      const b = makeClient(server);
      await clock.elapse(10);

      a.content.executeCommand(makePaint(a.content.map, 0, 0, '#111111'));
      void a.session.flush();
      await clock.elapse(10);

      a.content.executeCommand(makePaint(a.content.map, 1, 1, '#222222'));

      b.session.poke();
      await clock.elapse(10);
      b.content.resize(8, 8, { x: 'right', y: 'bottom' });
      assert.equal(await b.session.flush(), true);

      a.session.poke();
      await clock.elapse(2000);

      assert.deepEqual(a.errors, []);
      assert.deepEqual(a.session.getSnapshot(), { kind: 'saved' });
      assert.equal(a.content.map.width, 8);
      assert.equal(a.content.map.height, 8);
      // Both the confirmed cell and the pending one move by B's (2, 2).
      assert.equal(getCell(a.content.map, 'terrain', 2, 2)?.bg, '#111111');
      assert.equal(getCell(a.content.map, 'terrain', 3, 3)?.bg, '#222222');
      assert.equal(getCell(a.content.map, 'terrain', 1, 1), null);
      assert.ok(gridMapEquals(a.content.map, server.materializeHead()));
    } finally {
      clock.restore();
    }
  });

  test('cells painted after a dropped local resize shift back out of dropped resize frame', async () => {
    try {
      const server = new InMemoryGridMapServer(createGridMap(6, 6));
      const a = makeClient(server);
      const bConflicts: GridMapConflictNotice[] = [];
      const b = makeClient(server, { onConflict: (notice) => bConflicts.push(notice) });
      await clock.elapse(10);

      b.content.executeCommand(makePaint(b.content.map, 1, 1, '#00ff00'));
      b.content.resize(10, 10, { x: 'right', y: 'bottom' });
      b.content.executeCommand(makePaint(b.content.map, 6, 6, '#0000ff'));

      a.content.resize(8, 8, { x: 'right', y: 'bottom' });
      assert.equal(await a.session.flush(), true);

      const fb = b.session.flush();
      await clock.elapse(50);
      assert.equal(await fb, true);

      assert.ok(bConflicts.some((notice) => notice.droppedPendingResize));
      assert.equal(b.content.map.width, 8);
      assert.equal(b.content.map.height, 8);
      // (6, 6) was (2, 2) before B's own resize, which was dropped for A's by (2, 2).
      assert.equal(getCell(b.content.map, 'terrain', 3, 3)?.bg, '#00ff00');
      assert.equal(getCell(b.content.map, 'terrain', 4, 4)?.bg, '#0000ff');
      assert.ok(gridMapEquals(b.content.map, server.materializeHead()));
    } finally {
      clock.restore();
    }
  });

  test('remote ReplaceStep notifies when local pending edits are discarded', async () => {
    try {
      const server = new InMemoryGridMapServer(createGridMap(6, 6));
      const bConflicts: GridMapConflictNotice[] = [];
      const b = makeClient(server, { onConflict: (notice) => bConflicts.push(notice) });
      await clock.elapse(10);

      b.content.executeCommand(makePaint(b.content.map, 1, 1, '#ff0000'));
      server.restore(createGridMap(6, 6));

      const fb = b.session.flush();
      await clock.elapse(50);
      assert.equal(await fb, true);

      assert.ok(bConflicts.some((notice) => notice.discardedByRemoteReset));
      assert.equal(getCell(b.content.map, 'terrain', 1, 1), null);
      assert.deepEqual(b.session.getSnapshot(), { kind: 'saved' });
    } finally {
      clock.restore();
    }
  });

  test('offline Reset after net-zero dimension resize is noticed and discards stale pending cells', async () => {
    try {
      const server = new InMemoryGridMapServer(createGridMap(6, 6));
      const a = makeClient(server);
      const bConflicts: GridMapConflictNotice[] = [];
      const b = makeClient(server, { onConflict: (notice) => bConflicts.push(notice) });
      await clock.elapse(10);

      b.content.executeCommand(makePaint(b.content.map, 0, 0, '#112233'));
      a.content.resize(8, 8, { x: 'right', y: 'bottom' });
      assert.equal(await a.session.flush(), true);
      a.content.resize(6, 6, { x: 'left', y: 'top' });
      assert.equal(await a.session.flush(), true);
      server.prune();

      const fb = b.session.flush();
      await clock.elapse(100);
      assert.equal(await fb, true);

      assert.ok(bConflicts.some((notice) => notice.discardedByRemoteReset));
      assert.equal(getCell(b.content.map, 'terrain', 0, 0), null);
      assert.equal(b.content.history.past.length, 0);
      assert.ok(gridMapEquals(b.content.map, server.materializeHead()));
    } finally {
      clock.restore();
    }
  });

  test('removing default layer, setting another default, and undoing saves cleanly', async () => {
    try {
      const server = new InMemoryGridMapServer(createGridMap(6, 6));
      const client = makeClient(server);
      await clock.elapse(10);

      const removeCreature = removeLayerCommand(client.content.map, 'creature')!;
      client.content.executeCommand(removeCreature);
      const setTerrain = setDefaultLayerCommand(client.content.map, 'terrain')!;
      client.content.executeCommand(setTerrain);
      assert.equal(client.content.map.defaultLayer, 'terrain');

      const undone = client.content.undo();
      assert.ok(undone != null);
      assert.equal(client.content.map.defaultLayer, 'creature');

      assert.equal(await client.session.flush(), true);
      assert.deepEqual(client.errors, []);
      assert.deepEqual(client.session.getSnapshot(), { kind: 'saved' });
      assert.equal(server.materializeHead().defaultLayer, 'creature');
    } finally {
      clock.restore();
    }
  });

  test('subsequent load after Reset without layout change preserves pending cells and clears undo stack', async () => {
    try {
      const server = new InMemoryGridMapServer(createGridMap(6, 6));
      const a = makeClient(server);
      const b = makeClient(server);
      await clock.elapse(10);

      b.content.executeCommand(makePaint(b.content.map, 0, 0, '#111111'));
      assert.equal(b.content.history.past.length, 1);

      a.content.executeCommand(makePaint(a.content.map, 1, 1, '#222222'));
      await a.session.flush();
      server.prune();

      b.session.poke();
      await clock.elapse(600);
      assert.equal(b.content.history.past.length, 0);
      assert.equal(getCell(b.content.map, 'terrain', 0, 0)?.bg, '#111111');
      assert.equal(getCell(b.content.map, 'terrain', 1, 1)?.bg, '#222222');
    } finally {
      clock.restore();
    }
  });

  test('offline backlog > 512 KiB compacts into a ReplaceStep', async () => {
    try {
      const map = createGridMap(100, 100);
      const server = new InMemoryGridMapServer(map);
      const client = makeClient(server);
      await clock.elapse(10);

      for (let batch = 0; batch < 10; batch++) {
        const cs = new ChangeSet(client.content.map);
        for (let i = 0; i < 600; i++) {
          const idx = batch * 600 + i;
          const x = idx % 100;
          const y = Math.floor(idx / 100);
          cs.set('terrain', x, y, {
            text: `Cell ${idx} description with extra text to inflate step json`,
            badge: `${i % 99}`,
            fg: '#123456',
            bg: `#${(idx & 0xffffff).toString(16).padStart(6, '0')}`,
          });
        }
        client.content.executeCommand(cs.toCommand('paint')!);
      }
      const submission = client.content.takeSubmission();
      assert.ok(submission != null);
      const steps = decodeMapStepsBytes(submission.payload);
      assert.equal(steps.length, 1);
      assert.equal(steps[0]?.type, 'replace');
    } finally {
      clock.restore();
    }
  });

  test('undone paint and undone layer delete cancel cleanly without erasing remote edits', async () => {
    try {
      const server = new InMemoryGridMapServer(createGridMap(6, 6));
      const a = makeClient(server);
      const b = makeClient(server);
      await clock.elapse(10);

      a.content.executeCommand(makePaint(a.content.map, 1, 1, '#111111'));
      a.content.undo();
      b.content.executeCommand(makePaint(b.content.map, 1, 1, '#222222'));
      assert.equal(await b.session.flush(), true);

      a.content.executeCommand(removeLayerCommand(a.content.map, 'creature')!);
      a.content.undo();
      const csB = new ChangeSet(b.content.map);
      csB.set('creature', 2, 2, { text: 'B', badge: '', fg: null, bg: '#333333' });
      b.content.executeCommand(csB.toCommand('paint')!);
      assert.equal(await b.session.flush(), true);

      a.session.poke();
      await clock.elapse(2000);
      assert.equal(await a.session.flush(), true);
      assert.equal(a.conflicts.length, 0);
      assert.equal(getCell(server.materializeHead(), 'terrain', 1, 1)?.bg, '#222222');
      assert.equal(getCell(server.materializeHead(), 'creature', 2, 2)?.text, 'B');
      assert.equal(getCell(a.content.map, 'terrain', 1, 1)?.bg, '#222222');
      assert.equal(getCell(a.content.map, 'creature', 2, 2)?.text, 'B');
    } finally {
      clock.restore();
    }
  });

  test('own offline replacement triggering Reset preserves immediate follow-up paints', async () => {
    try {
      const server = new InMemoryGridMapServer(createGridMap(100, 100));
      server.forceResetOnReplace = true;
      const client = makeClient(server, { latency: () => 50 });
      await clock.elapse(100);

      const large = new ChangeSet(client.content.map);
      for (let i = 0; i < 6000; i++) {
        large.set('terrain', i % 100, Math.floor(i / 100), {
          text: `Cell ${i} description with extra text to inflate the step json beyond the limit`,
          badge: `${i % 99}`,
          fg: '#123456',
          bg: `#${i.toString(16).padStart(6, '0')}`,
        });
      }
      client.content.executeCommand(large.toCommand('paint')!);
      const firstFlush = client.session.flush();
      await clock.elapse(10);
      assert.equal(decodeMapStepsBytes(client.sent[0]!.payload)[0]?.type, 'replace');
      client.content.executeCommand(makePaint(client.content.map, 99, 99, '#ff9900'));

      await clock.elapse(1000);
      assert.equal(await firstFlush, true);
      assert.equal(await client.session.flush(), true);
      assert.equal(client.conflicts.length, 0);
      assert.equal(getCell(server.materializeHead(), 'terrain', 99, 99)?.bg, '#ff9900');
      assert.ok(gridMapEquals(client.content.map, server.materializeHead()));
    } finally {
      clock.restore();
    }
  });

  test('stale-view commands targeting deleted layers or out-of-bounds cells are ignored without halting session', async () => {
    try {
      const server = new InMemoryGridMapServer(createGridMap(6, 6));
      const a = makeClient(server);
      const b = makeClient(server);
      await clock.elapse(10);

      const staleMap = a.content.map;
      b.content.executeCommand(removeLayerCommand(b.content.map, 'object')!);
      b.content.resize(4, 4, { x: 'left', y: 'top' });
      assert.equal(await b.session.flush(), true);

      a.session.poke();
      await clock.elapse(100);
      assert.equal(findLayer(a.content.map, 'object'), undefined);

      const staleRemove = removeLayerCommand(staleMap, 'object')!;
      const staleCs = new ChangeSet(staleMap);
      staleCs.set('object', 0, 0, { text: 'X', badge: '', fg: null, bg: '#111111' });
      staleCs.set('terrain', 5, 5, { text: 'OOB', badge: '', fg: null, bg: '#222222' });
      const stalePaint = staleCs.toCommand('paint')!;

      a.content.executeCommand(staleRemove);
      a.content.executeCommand(stalePaint);
      a.content.executeCommand(makePaint(a.content.map, 1, 1, '#44aa88'));
      assert.equal(await a.session.flush(), true);
      assert.deepEqual(a.errors, []);
      assert.deepEqual(a.session.getSnapshot(), { kind: 'saved' });
      assert.equal(getCell(server.materializeHead(), 'terrain', 1, 1)?.bg, '#44aa88');
    } finally {
      clock.restore();
    }
  });

  test('1000 queued edits on a full 100x100 map coalesce into one CellsStep quickly', async () => {
    try {
      const fullMap = createGridMap(100, 100);
      const initCs = new ChangeSet(fullMap);
      for (let y = 0; y < 100; y++) {
        for (let x = 0; x < 100; x++) {
          initCs.set('terrain', x, y, { text: '', badge: '', fg: null, bg: '#112233' });
        }
      }
      const populated = createGridMap(100, 100);
      const populatedCmd = initCs.toCommand('paint')!;
      const server = new InMemoryGridMapServer(populated);
      const client = makeClient(server);
      await clock.elapse(10);
      client.content.executeCommand(populatedCmd);
      assert.equal(await client.session.flush(), true);

      for (let i = 0; i < 1000; i++) {
        const x = i % 100;
        const y = Math.floor(i / 100);
        client.content.executeCommand(makePaint(client.content.map, x, y, '#ff0000'));
      }

      const start = performance.now();
      const submission = client.content.takeSubmission();
      const takeMs = performance.now() - start;
      assert.ok(submission != null);
      const steps = decodeMapStepsBytes(submission.payload);
      assert.equal(steps.length, 1);
      assert.equal(steps[0]?.type, 'cells');
      assert.ok(takeMs < 200, `takeSubmission took ${takeMs.toFixed(1)}ms, expected < 200ms`);

      const remoteStart = performance.now();
      client.content.withdrawSubmission();
      const remote = makeClient(server);
      await clock.elapse(10);
      remote.content.executeCommand(makePaint(remote.content.map, 99, 99, '#00ff00'));
      assert.equal(await remote.session.flush(), true);
      client.session.poke();
      await clock.elapse(200);
      const rebaseMs = performance.now() - remoteStart;
      assert.ok(rebaseMs < 500, `rebase took ${rebaseMs.toFixed(1)}ms, expected < 500ms`);
    } finally {
      clock.restore();
    }
  });

  test('deleting a layer, receiving remote edits on it, then undoing keeps remote edits and layer position', async () => {
    try {
      const server = new InMemoryGridMapServer(createGridMap(6, 6));
      const a = makeClient(server);
      const b = makeClient(server);
      await clock.elapse(10);

      a.content.executeCommand(removeLayerCommand(a.content.map, 'creature')!);
      assert.equal(findLayer(a.content.map, 'creature'), undefined);

      const csB = new ChangeSet(b.content.map);
      csB.set('creature', 3, 3, { text: 'Dragon', badge: '', fg: null, bg: '#cc0000' });
      b.content.executeCommand(csB.toCommand('paint')!);
      b.content.executeCommand(reorderLayerCommand(b.content.map, 'creature', 0)!);
      assert.equal(await b.session.flush(), true);

      a.session.poke();
      await clock.elapse(100);
      assert.equal(findLayer(a.content.map, 'creature'), undefined);

      const undone = a.content.undo();
      assert.ok(undone != null);
      assert.equal(a.content.map.layers[0]?.id, 'creature');
      assert.equal(getCell(a.content.map, 'creature', 3, 3)?.text, 'Dragon');

      assert.equal(await a.session.flush(), true);
      assert.equal(server.materializeHead().layers[0]?.id, 'creature');
      assert.equal(getCell(server.materializeHead(), 'creature', 3, 3)?.text, 'Dragon');
    } finally {
      clock.restore();
    }
  });

  test('undoing a layer removal in flight keeps what others painted on the layer meanwhile', async () => {
    try {
      const server = new InMemoryGridMapServer(createGridMap(6, 6));
      const b = makeClient(server);
      await clock.elapse(10);
      const c = makeClient(server, { latency: () => 50 });
      await clock.elapse(100);
      c.content.executeCommand(removeLayerCommand(c.content.map, 'object')!);
      const inFlight = c.session.flush();
      await clock.elapse(10);
      c.content.undo();
      const csObj = new ChangeSet(b.content.map);
      csObj.set('object', 1, 2, { text: 'Chest', badge: '', fg: null, bg: '#996600' });
      b.content.executeCommand(csObj.toCommand('paint')!);
      assert.equal(await b.session.flush(), true);

      await clock.elapse(1000);
      assert.equal(await inFlight, true);
      assert.equal(getCell(server.materializeHead(), 'object', 1, 2)?.text, 'Chest');
      assert.equal(getCell(c.content.map, 'object', 1, 2)?.text, 'Chest');
    } finally {
      clock.restore();
    }
  });

  test('deduped confirmation with seq <= knownSeq refreshes displayed map immediately', async () => {
    try {
      const server = new InMemoryGridMapServer(createGridMap(6, 6));
      let faultsLeft: Array<'none' | 'response-lost'> = [];
      const a = makeClient(server, {
        nextFault: () => faultsLeft.shift() ?? 'none',
      });
      const b = makeClient(server);
      await clock.elapse(10);

      faultsLeft = ['response-lost'];
      a.content.executeCommand(makePaint(a.content.map, 0, 0, '#111111'));
      await clock.elapse(550);
      assert.equal(getCell(server.materializeHead(), 'terrain', 0, 0)?.bg, '#111111');

      b.session.poke();
      await clock.elapse(10);
      b.content.executeCommand(makePaint(b.content.map, 0, 0, '#222222'));
      assert.equal(await b.session.flush(), true);
      server.prune();

      a.content.load(server.snapshot, false);
      assert.equal(getCell(a.content.map, 'terrain', 0, 0)?.bg, '#111111');
      a.content.receive([], true, a.sent[0]!.submissionId);
      assert.equal(getCell(a.content.map, 'terrain', 0, 0)?.bg, '#222222');
    } finally {
      clock.restore();
    }
  });

  test('normal own confirmation preserves map reference and skips redundant onChange', () => {
    try {
      const server = new InMemoryGridMapServer(createGridMap(6, 6));
      let changes = 0;
      const content = new GridMapDocumentContent(() => {}, {
        onChange: () => {
          changes += 1;
        },
      });
      content.load(server.snapshot, false);
      changes = 0;

      const cmd = makePaint(content.map, 1, 1, '#123456');
      assert.ok(content.executeCommand(cmd) != null);
      assert.equal(changes, 1);
      const prevMap = content.map;

      const submission = content.takeSubmission()!;
      assert.ok(submission != null);
      content.receive(
        [
          {
            seq: 2,
            submissionId: 'own-sub',
            format: submission.format,
            payload: submission.payload,
            authorId: 'alice',
          },
        ],
        true,
        'own-sub',
      );
      assert.equal(content.map, prevMap);
      assert.equal(changes, 1);
    } finally {
      clock.restore();
    }
  });

  test('receive([], true) after a snapshot reload discards stale submitted edits', () => {
    const initial = createGridMap(6, 6);
    let changes = 0;
    const content = new GridMapDocumentContent(() => {}, {
      onChange: () => {
        changes += 1;
      },
    });
    content.load(
      { seq: 1, format: GRID_MAP_DOCUMENT_FORMAT, state: encodeGridMapBytes(initial) },
      false,
    );

    // Local client paints B and submits it, but the response is delayed/lost.
    content.executeCommand(makePaint(content.map, 1, 1, '#bbbbbb'));
    assert.ok(content.takeSubmission() != null);

    // Meanwhile the server accepted B and then someone else painted C on the same cell.
    const afterB = applyMapSteps(
      initial,
      commandToSteps(makePaint(initial, 1, 1, '#bbbbbb'), initial),
    );
    const afterC = applyMapSteps(
      afterB,
      commandToSteps(makePaint(afterB, 1, 1, '#cccccc'), afterB),
    );

    // Client reloads the snapshot (seq = 3): submitted B is replayed onto C, temporarily showing B.
    content.load(
      { seq: 3, format: GRID_MAP_DOCUMENT_FORMAT, state: encodeGridMapBytes(afterC) },
      false,
    );
    assert.equal(getCell(content.map, 'terrain', 1, 1)?.bg, '#bbbbbb');

    // Retry of the already-stored submission receives Accepted with seq <= knownSeq -> receive([], true).
    changes = 0;
    content.receive([], true);

    assert.equal(getCell(content.map, 'terrain', 1, 1)?.bg, '#cccccc');
    assert.equal(changes, 1);
  });

  test('withdrawSubmission after undoing an in-flight layer removal keeps remote edits and refreshes redo head', () => {
    const base = createGridMap(6, 6);
    let changes = 0;
    const content = new GridMapDocumentContent(() => {}, {
      onChange: () => {
        changes += 1;
      },
    });
    content.load(
      { seq: 1, format: GRID_MAP_DOCUMENT_FORMAT, state: encodeGridMapBytes(base) },
      false,
    );

    const removeObj = removeLayerCommand(content.map, 'object')!;
    assert.ok(content.executeCommand(removeObj) != null);
    assert.ok(content.takeSubmission() != null);

    // Remote client paints on the object layer before our removal is resolved.
    const remoteCs = new ChangeSet(base);
    remoteCs.set('object', 2, 2, { text: 'Chest', badge: '', fg: null, bg: '#996600' });
    const remoteCmd = remoteCs.toCommand('paint')!;
    const remotePayload = encodeMapSteps(commandToSteps(remoteCmd, base));
    content.receive(
      [
        {
          seq: 2,
          submissionId: 'remote-1',
          format: GRID_MAP_DOCUMENT_FORMAT,
          payload: remotePayload,
          authorId: 'bob',
        },
      ],
      false,
    );

    // Undo while removal is still in-flight (submitted).
    assert.ok(content.undo() != null);
    changes = 0;

    // Submission fails and is withdrawn: submitted remove cancels pending undo-add.
    content.withdrawSubmission();
    assert.equal(changes, 1);
    assert.equal(getCell(content.map, 'object', 2, 2)?.text, 'Chest');
    assert.equal(
      content.history.future[0]?.layerOp?.type === 'remove'
        ? content.history.future[0].layerOp.layer.cells['2,2']?.text
        : null,
      'Chest',
    );

    // Redoing removes the layer cleanly and re-undoing preserves the remote edit.
    assert.ok(content.redo() != null);
    assert.equal(findLayer(content.map, 'object'), undefined);
    assert.ok(content.undo() != null);
    assert.equal(getCell(content.map, 'object', 2, 2)?.text, 'Chest');
  });

  test('withdrawSubmission refreshes a deeper redo removal entry after undoing twice', () => {
    const base = createGridMap(6, 6);
    const content = new GridMapDocumentContent(() => {});
    content.load(
      { seq: 1, format: GRID_MAP_DOCUMENT_FORMAT, state: encodeGridMapBytes(base) },
      false,
    );

    // 1. Paint terrain cell, confirm it so it's in past[0].
    assert.ok(content.executeCommand(makePaint(content.map, 0, 0, '#112233')) != null);
    const paintSub = content.takeSubmission()!;
    content.receive(
      [
        {
          seq: 2,
          submissionId: 'own-paint',
          format: paintSub.format,
          payload: paintSub.payload,
          authorId: 'alice',
        },
      ],
      true,
      'own-paint',
    );

    // 2. Remove object layer (submitted in flight).
    assert.ok(content.executeCommand(removeLayerCommand(content.map, 'object')!) != null);
    assert.ok(content.takeSubmission() != null);

    // 3. Remote client edits object layer meanwhile.
    const remoteBase = content.confirmed;
    const remoteCs = new ChangeSet(remoteBase);
    remoteCs.set('object', 3, 3, { text: 'Relic', badge: '', fg: null, bg: '#886600' });
    const remoteCmd = remoteCs.toCommand('paint')!;
    content.receive(
      [
        {
          seq: 3,
          submissionId: 'remote-2',
          format: GRID_MAP_DOCUMENT_FORMAT,
          payload: encodeMapSteps(commandToSteps(remoteCmd, remoteBase)),
          authorId: 'bob',
        },
      ],
      false,
    );

    // 4. Undo twice: first undoes layer removal (future[0]), second undoes terrain paint (pushing layer removal to future[1]).
    assert.ok(content.undo() != null);
    assert.ok(content.undo() != null);
    assert.equal(content.history.future.length, 2);
    assert.equal(content.history.future[1]?.layerOp?.type, 'remove');

    // 5. Withdraw submitted removal -> refreshes future[1] with Bob's edit.
    content.withdrawSubmission();
    assert.equal(getCell(content.map, 'object', 3, 3)?.text, 'Relic');
    assert.equal(
      content.history.future[1]?.layerOp?.type === 'remove'
        ? content.history.future[1].layerOp.layer.cells['3,3']?.text
        : null,
      'Relic',
    );

    // 6. Redo twice: replays terrain paint then cleanly removes object layer.
    assert.ok(content.redo() != null);
    assert.equal(getCell(content.map, 'terrain', 0, 0)?.bg, '#112233');
    assert.ok(content.redo() != null);
    assert.equal(findLayer(content.map, 'object'), undefined);

    // Undo once brings back object layer with Bob's edit intact.
    assert.ok(content.undo() != null);
    assert.equal(getCell(content.map, 'object', 3, 3)?.text, 'Relic');
  });

  describe('restoreGridMapVersion', () => {
    const setUp = async () => {
      const original = createGridMap(6, 6);
      const server = new InMemoryGridMapServer(original);
      const client = makeClient(server, { latency: () => 20 });
      await clock.elapse(100);
      client.content.executeCommand(makePaint(client.content.map, 0, 0, '#aaaaaa'));
      return { original, server, client };
    };

    test('saves first, ignores edits until the restored map is shown, and is not undoable', async () => {
      try {
        const { original, server, client } = await setUp();
        let savedBefore: string | null | undefined;
        const restored = restoreGridMapVersion(client.session, () => {
          savedBefore = getCell(server.materializeHead(), 'terrain', 0, 0)?.bg;
          return Promise.resolve({ kind: 'ok', value: { seq: server.restore(original) } });
        });
        for (let waited = 0; client.content.isLocked; waited += 5) {
          assert.ok(waited < 1000);
          client.content.executeCommand(makePaint(client.content.map, 2, 2, '#ff00ff'));
          client.content.resize(9, 9);
          assert.equal(client.content.undo(), null);
          await clock.elapse(5);
        }
        assert.equal(await restored, true);
        assert.equal(savedBefore, '#aaaaaa');
        assert.ok(gridMapEquals(client.content.map, original));
        assert.equal(client.content.history.past.length, 0);
        assert.deepEqual(client.conflicts, []);

        client.content.executeCommand(makePaint(client.content.map, 2, 2, '#ff00ff'));
        const saved = client.session.flush();
        await clock.elapse(100);
        assert.equal(await saved, true);
        assert.equal(getCell(server.materializeHead(), 'terrain', 2, 2)?.bg, '#ff00ff');
      } finally {
        clock.restore();
      }
    });

    test('asks again after a lost response, and the version is restored once', async () => {
      try {
        const { original, server, client } = await setUp();
        let calls = 0;
        const restored = restoreGridMapVersion(client.session, () => {
          const seq = server.restore(original, 'same-restore');
          calls += 1;
          return Promise.resolve(
            calls === 1 ? { kind: 'unknown' } : { kind: 'ok', value: { seq } },
          );
        });
        await clock.elapse(1000);
        assert.equal(await restored, true);
        assert.equal(calls, 2);
        assert.equal(server.headSeq, 3);
        assert.ok(gridMapEquals(client.content.map, original));
      } finally {
        clock.restore();
      }
    });

    test('a refused or failing restore leaves the map as it is, editable, and nothing queued', async () => {
      try {
        for (const outcome of [
          { kind: 'refused', reason: 'archived' },
          { kind: 'unknown' },
        ] as const) {
          const { server, client } = await setUp();
          const restored = restoreGridMapVersion(client.session, () => Promise.resolve(outcome));
          await clock.elapse(1000);
          assert.equal(await restored, false);
          assert.equal(client.content.isLocked, false);
          assert.equal(client.session.hasUnsavedEdits, false);
          await clock.elapse(10_000);
          assert.equal(server.headSeq, 2);
          assert.equal(getCell(client.content.map, 'terrain', 0, 0)?.bg, '#aaaaaa');
        }
      } finally {
        clock.restore();
      }
    });
  });

  test('multi-client randomized simulation converges and preserves untouched content across resizes, layers, undo, replace, faults and resets', async () => {
    try {
      for (let seed = 1; seed <= 20; seed++) {
        const rand = createRandom(seed);
        // Nothing may lose the log entry. In rounds without replacements or resizes that crop the
        // top left, nothing may lose the sentinel cells either.
        const initial = createGridMap(6, 6);
        const sentinelCs = new ChangeSet(initial);
        sentinelCs.set('terrain', 0, 0, {
          text: 'SENTINEL',
          badge: '',
          fg: null,
          bg: '#010203',
        });
        sentinelCs.set('object', 1, 1, {
          text: 'KEEP',
          badge: '',
          fg: null,
          bg: '#102030',
        });
        const sentinelLog = appendGmModeLog(initial.log, { id: 'gm', name: 'GM' }, 1000);
        const initialWithSentinel: GridMap = {
          ...applyMapSteps(initial, commandToSteps(sentinelCs.toCommand('paint')!, initial)),
          log: [{ ...sentinelLog.entry, id: 'sentinel-log' }],
        };
        const server = new InMemoryGridMapServer(initialWithSentinel);
        let calm = false;
        const clients = Array.from({ length: 3 }, () =>
          makeClient(server, {
            latency: () => 10 * (1 + Math.floor(rand() * 15)),
            nextFault: () => {
              if (calm) return 'none';
              const r = rand();
              if (r < 0.12) return 'request-lost';
              return r < 0.24 ? 'response-lost' : 'none';
            },
          }),
        );
        await clock.elapse(200);
        const keepSentinelCell = seed % 2 === 1;

        for (let round = 0; round < 60; round++) {
          const client = clients[Math.floor(rand() * clients.length)]!;
          const map = client.content.map;
          const roll = rand();
          if (roll < 0.4) {
            const x = Math.floor(rand() * map.width);
            const y = Math.floor(rand() * map.height);
            const layer = map.layers[Math.floor(rand() * map.layers.length)]!;
            if (
              keepSentinelCell &&
              ((layer.id === 'terrain' && x === 0 && y === 0) ||
                (layer.id === 'object' && x === 1 && y === 1))
            ) {
              continue;
            }
            const cs = new ChangeSet(map);
            const color = `#${Math.floor(rand() * 0xffffff)
              .toString(16)
              .padStart(6, '0')}`;
            cs.set(
              layer.id,
              x,
              y,
              rand() < 0.2 ? null : { text: '', badge: '', fg: null, bg: color },
            );
            const cmd = cs.toCommand('paint');
            if (cmd != null) client.content.executeCommand(cmd);
          } else if (roll < 0.5 && keepSentinelCell) {
            // The other may paint on the layer before or after the removal is undone.
            const rem = removeLayerCommand(map, 'object');
            if (rem != null) {
              client.content.executeCommand(rem);
              const peer = clients[(clients.indexOf(client) + 1) % clients.length]!;
              if (findLayer(peer.content.map, 'object') != null) {
                const peerCs = new ChangeSet(peer.content.map);
                peerCs.set('object', 2, 2, {
                  text: `P${round}`,
                  badge: '',
                  fg: null,
                  bg: '#445566',
                });
                const peerCmd = peerCs.toCommand('paint');
                if (peerCmd != null) peer.content.executeCommand(peerCmd);
              }
              if (rand() < 0.5) {
                await clock.elapse(10 * Math.floor(rand() * 15));
                client.content.undo();
              } else {
                client.content.undo();
                await clock.elapse(10 * Math.floor(rand() * 15));
              }
            }
          } else if (roll < 0.6) {
            client.content.undo();
          } else if (roll < 0.65) {
            const w = 4 + Math.floor(rand() * 6);
            const h = 4 + Math.floor(rand() * 6);
            const anchors = ['left', 'center', 'right'] as const;
            const yAnchors = ['top', 'center', 'bottom'] as const;
            const xAnchor = keepSentinelCell ? 'left' : anchors[Math.floor(rand() * 3)]!;
            const yAnchor = keepSentinelCell ? 'top' : yAnchors[Math.floor(rand() * 3)]!;
            client.content.resize(w, h, { x: xAnchor, y: yAnchor });
          } else if (roll < 0.72) {
            const created = createLayerCommand(map, {
              kind: rand() < 0.3 ? 'draft' : 'normal',
              name: { kind: 'custom', text: `L${round}` },
            });
            if (created != null) client.content.executeCommand(created.command);
          } else if (roll < 0.78) {
            const target = map.layers[Math.floor(rand() * map.layers.length)]!;
            if (keepSentinelCell && (target.id === 'terrain' || target.id === 'object')) continue;
            const rem = removeLayerCommand(map, target.id);
            if (rem != null) client.content.executeCommand(rem);
          } else if (roll < 0.84) {
            const target = map.layers[Math.floor(rand() * map.layers.length)]!;
            const def = setDefaultLayerCommand(map, target.id);
            if (def != null) client.content.executeCommand(def);
          } else if (roll < 0.89) {
            if (keepSentinelCell) continue;
            const replacement = createGridMap(
              4 + Math.floor(rand() * 4),
              4 + Math.floor(rand() * 4),
            );
            server.restore(replacement);
          } else if (roll < 0.94) {
            server.prune();
          } else {
            client.session.poke();
          }
          await clock.elapse(10 * Math.floor(rand() * 30));
        }

        calm = true;
        await clock.elapse(60_000);
        for (const client of clients) client.session.poke();
        await clock.elapse(10_000);

        const expected = server.materializeHead();
        assert.ok(
          expected.log.some((entry) => entry.id === 'sentinel-log'),
          `seed ${seed} lost sentinel log entry`,
        );
        if (keepSentinelCell) {
          assert.equal(
            getCell(expected, 'terrain', 0, 0)?.text,
            'SENTINEL',
            `seed ${seed} lost untouched sentinel cell`,
          );
          assert.equal(
            getCell(expected, 'object', 1, 1)?.text,
            'KEEP',
            `seed ${seed} lost untouched object sentinel cell`,
          );
        }
        for (const [idx, client] of clients.entries()) {
          assert.deepEqual(client.errors, [], `seed ${seed} client ${idx} had errors`);
          assert.deepEqual(
            client.session.getSnapshot(),
            { kind: 'saved' },
            `seed ${seed} client ${idx} not saved`,
          );
          assert.ok(
            gridMapEquals(client.content.map, expected),
            `seed ${seed} client ${idx} diverged from server`,
          );
        }
      }
    } finally {
      clock.restore();
    }
  });
});
