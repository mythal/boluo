import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { ChangeSet, type Command, applyCommand } from './command';
import { gridMapTranscriptFileName } from './file';
import { type Cell, type GridMap, type Layer, createGridMap } from './model';
import { type ReplayUpdate } from './replay';
import { type MapStep, applyMapSteps, commandToSteps, encodeReplaceStep } from './steps';
import { transcribeGridMapReplay } from './transcript';

const makeStepUpdate = (
  map: GridMap,
  seq: number,
  command: Command,
  meta: { authorId?: string | null; created?: string } = {},
): { next: GridMap; update: ReplayUpdate } => {
  const steps = commandToSteps(command, map);
  return {
    next: applyMapSteps(map, steps),
    update: {
      seq,
      authorId: meta.authorId === undefined ? 'alice' : meta.authorId,
      created: meta.created,
      steps,
    },
  };
};

const makeRawUpdate = (
  map: GridMap,
  seq: number,
  steps: readonly MapStep[],
  meta: { authorId?: string | null; created?: string } = {},
): { next: GridMap; update: ReplayUpdate } => ({
  next: applyMapSteps(map, steps),
  update: {
    seq,
    authorId: meta.authorId === undefined ? 'alice' : meta.authorId,
    created: meta.created,
    steps,
  },
});

const cell = (partial: Partial<Cell>): Cell => ({
  text: '',
  badge: '',
  fg: null,
  bg: null,
  ...partial,
});

describe('gridMapTranscriptFileName', () => {
  test('formats safe transcript filename with local ISO date', () => {
    const name = gridMapTranscriptFileName('River / Crossing?', new Date(2026, 2, 7, 14, 5));
    assert.equal(name, 'River _ Crossing_ 2026-03-07.steps.txt');
  });
});

describe('transcribeGridMapReplay', () => {
  test('pairs token moves, places and clears tokens, escapes multiline notes, and emits named versions', () => {
    let base = createGridMap(12, 12);
    const initCs = new ChangeSet(base);
    initCs.set('creature', 5, 8, cell({ text: '🕵️ Detective\nLine "2"', badge: '1' }));
    initCs.set('terrain', 0, 0, cell({ text: '┌' }));
    initCs.set('terrain', 1, 0, cell({ text: '─' }));
    initCs.set('terrain', 2, 0, cell({ text: '┐' }));
    base = applyCommand(base, initCs.toCommand('text')!);

    const updates: ReplayUpdate[] = [];
    let cur = base;

    {
      const cs = new ChangeSet(cur);
      const token = cur.layers.find((l) => l.id === 'creature')!.cells['5,8']!;
      cs.set('creature', 5, 8, null);
      cs.set('creature', 6, 8, token);
      const res = makeStepUpdate(cur, 2, cs.toCommand('move')!, {
        authorId: 'alice',
        created: '2026-01-01T12:00:05.123Z',
      });
      cur = res.next;
      updates.push(res.update);
    }

    {
      const cs = new ChangeSet(cur);
      cs.set('creature', 7, 8, cell({ text: '👹 Guard [←]', bg: '#ef4444' }));
      const res = makeStepUpdate(cur, 3, cs.toCommand('text')!, {
        authorId: 'gm',
        created: '2026-01-01T12:00:20Z',
      });
      cur = res.next;
      updates.push(res.update);
    }

    {
      const cs = new ChangeSet(cur);
      cs.set('creature', 7, 8, null);
      const res = makeStepUpdate(cur, 4, cs.toCommand('erase')!, {
        authorId: null,
        created: '2026-01-01T12:00:45Z',
      });
      updates.push(res.update);
    }

    const output = transcribeGridMapReplay({
      name: 'Tavern "Brawl"',
      baseMap: base,
      startSeq: 1,
      updates,
      gmMode: true,
      authors: { alice: 'Alice', gm: 'Keeper' },
      checkpoints: [
        { seq: 1, name: 'Setup', created: '2026-01-01T11:59:00Z' },
        { seq: 3, name: 'Ambush', created: '2026-01-01T12:00:25Z' },
      ],
    });

    assert.match(output, /^# boluo\.grid-map\.transcript v1\n/);
    assert.match(output, /# map: "Tavern \\"Brawl\\"" \| grid: square 12x12 \| view: gm/);
    assert.match(output, /@start seq=1 \[2026-01-01T11:59:00Z\] version="Setup"/);
    assert.match(output, /walls: A1\.\.C1/);
    assert.match(output, /F9 "🕵️ Detective\\nLine \\"2\\"" badge="1"/);
    assert.match(
      output,
      /#2 \[2026-01-01T12:00:05Z\] "Alice" move on creature: F9 -> G9 "🕵️ Detective\\nLine \\"2\\"" badge="1"/,
    );
    assert.match(
      output,
      /#3 \[2026-01-01T12:00:20Z\] "Keeper" text on creature: H9 "👹 Guard \[←\]" bg=#ef4444/,
    );
    assert.match(output, /@version seq=3 \[2026-01-01T12:00:25Z\] "Ambush"/);
    assert.match(
      output,
      /#4 \[2026-01-01T12:00:45Z\] unknown erase on creature: H9 "👹 Guard \[←\]"/,
    );
  });

  test('summarizes multi-cell uniform shifts (> 8 cells) and folds large 200-cell strokes', () => {
    let base = createGridMap(30, 30);
    const initCs = new ChangeSet(base);
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 5; x++) {
        initCs.set('creature', x, y, cell({ text: `T${y * 5 + x}` }));
      }
    }
    base = applyCommand(base, initCs.toCommand('text')!);

    const updates: ReplayUpdate[] = [];
    let cur = base;

    {
      const cs = new ChangeSet(cur);
      for (let y = 0; y < 2; y++) {
        for (let x = 0; x < 5; x++) {
          const prev = cur.layers.find((l) => l.id === 'creature')!.cells[`${x},${y}`]!;
          cs.set('creature', x, y, null);
          cs.set('creature', x + 5, y + 3, prev);
        }
      }
      const res = makeStepUpdate(cur, 2, cs.toCommand('move')!, { authorId: 'alice' });
      cur = res.next;
      updates.push(res.update);
    }

    {
      const cs = new ChangeSet(cur);
      let count = 0;
      for (let y = 0; y < 20 && count < 200; y++) {
        for (let x = 0; x < 20 && count < 200; x++) {
          if ((x + y) % 2 === 0) {
            cs.set('terrain', x, y, cell({ bg: '#22c55e' }));
            count += 1;
          }
        }
      }
      const res = makeStepUpdate(cur, 3, cs.toCommand('paint')!, { authorId: 'alice' });
      cur = res.next;
      updates.push(res.update);
    }

    {
      const cs = new ChangeSet(cur);
      for (let y = 0; y < 5; y++) {
        for (let x = 0; x < 10; x++) {
          cs.set('terrain', x, y, cell({ bg: '#3b82f6' }));
        }
      }
      const res = makeStepUpdate(cur, 4, cs.toCommand('fill')!, { authorId: 'alice' });
      updates.push(res.update);
    }

    const output = transcribeGridMapReplay({
      name: 'Large Field',
      baseMap: base,
      startSeq: 1,
      updates,
      gmMode: true,
      authors: { alice: 'Alice' },
    });

    assert.match(
      output,
      /#2 "Alice" move on creature: shift \(\+5, \+3\) A1\.\.E2 -> F4\.\.J5 \(10 cells\)/,
    );
    assert.match(output, /#3 "Alice" paint on terrain: A1\.\.T20 \(200 cells\) bg=#22c55e/);
    assert.match(output, /#4 "Alice" fill on terrain: A1\.\.J5 bg=#3b82f6/);
  });

  test('enforces gmMode privacy: omits draft and masked edits in player view, reveals on unmask, includes all in GM view', () => {
    const base = createGridMap(10, 10);
    const maskLayer: Layer = {
      id: 'fog',
      name: { kind: 'custom', text: 'Fog' },
      kind: 'mask',
      icon: null,
      description: '',
      cells: { '3,3': cell({ bg: '#9ca3af' }) },
    };
    const draftLayer: Layer = {
      id: 'gm-notes',
      name: { kind: 'custom', text: 'GM Secret' },
      kind: 'draft',
      icon: null,
      description: '',
      cells: { '0,0': cell({ text: '💀 Trap' }) },
    };
    const mapWithHidden: GridMap = {
      ...base,
      layers: [...base.layers, maskLayer, draftLayer],
    };

    const updates: ReplayUpdate[] = [];
    let cur = mapWithHidden;

    {
      const cs = new ChangeSet(cur);
      cs.set('gm-notes', 1, 0, cell({ text: '🗝️ Secret Key' }));
      const res = makeStepUpdate(cur, 2, cs.toCommand('text')!, { authorId: 'gm' });
      cur = res.next;
      updates.push(res.update);
    }

    {
      const cs = new ChangeSet(cur);
      cs.set('creature', 3, 3, cell({ text: '🐉 Dragon' }));
      const res = makeStepUpdate(cur, 3, cs.toCommand('text')!, { authorId: 'gm' });
      cur = res.next;
      updates.push(res.update);
    }

    {
      const cs = new ChangeSet(cur);
      cs.set('fog', 3, 3, null);
      const res = makeStepUpdate(cur, 4, cs.toCommand('erase')!, { authorId: 'gm' });
      updates.push(res.update);
    }

    const playerOutput = transcribeGridMapReplay({
      name: 'Dungeon',
      baseMap: mapWithHidden,
      startSeq: 1,
      updates,
      gmMode: false,
      authors: { gm: 'GM' },
      checkpoints: [{ seq: 2, name: 'Checkpoint', created: '2026-01-01T00:00:00Z' }],
    });

    assert.match(playerOutput, /view: player/);
    assert.doesNotMatch(playerOutput, /GM Secret/);
    assert.doesNotMatch(playerOutput, /Trap/);
    assert.doesNotMatch(playerOutput, /Secret Key/);
    assert.doesNotMatch(playerOutput, /#2 /);
    assert.doesNotMatch(playerOutput, /#3 /);
    assert.match(playerOutput, /@version seq=2 \[2026-01-01T00:00:00Z\] "Checkpoint"/);
    assert.match(playerOutput, /#4 "GM" erase on "Fog": D4; reveal on creature: D4 "🐉 Dragon"/);

    const gmOutput = transcribeGridMapReplay({
      name: 'Dungeon',
      baseMap: mapWithHidden,
      startSeq: 1,
      updates,
      gmMode: true,
      authors: { gm: 'GM' },
    });

    assert.match(gmOutput, /view: gm/);
    assert.match(gmOutput, /gm-notes "GM Secret" \(draft\)/);
    assert.match(gmOutput, /A1 "💀 Trap"/);
    assert.match(gmOutput, /#2 "GM" text on "GM Secret": B1 "🗝️ Secret Key"/);
    assert.match(gmOutput, /#3 "GM" text on creature: D4 "🐉 Dragon"/);
    assert.match(gmOutput, /#4 "GM" erase on "Fog": D4/);
  });

  test('formats hex and flat-hex coordinates, batched resize edits, replace, and layer operations', () => {
    const base = createGridMap(6, 6, 'hex');
    const updates: ReplayUpdate[] = [];
    let cur = base;

    {
      const cs = new ChangeSet(cur);
      cs.set('creature', 1, 1, cell({ text: '🦊' }));
      const res = makeStepUpdate(cur, 2, cs.toCommand('text')!, { authorId: 'alice' });
      cur = res.next;
      updates.push(res.update);
    }

    {
      const addedLayer: Layer = {
        id: 'notes-1',
        name: { kind: 'custom', text: 'Labels' },
        kind: 'normal',
        icon: null,
        description: '',
        cells: {},
      };
      const cmd: Command = {
        kind: 'addLayer',
        changes: [],
        layerOp: { type: 'add', layer: addedLayer, index: 3 },
      };
      const res = makeStepUpdate(cur, 3, cmd, { authorId: 'alice' });
      cur = res.next;
      updates.push(res.update);
    }

    {
      const cmd: Command = {
        kind: 'updateLayer',
        changes: [],
        layerOp: {
          type: 'update',
          id: 'notes-1',
          before: { name: { kind: 'custom', text: 'Labels' } },
          after: { name: { kind: 'custom', text: 'Annotations' } },
        },
      };
      const res = makeStepUpdate(cur, 4, cmd, { authorId: 'alice' });
      cur = res.next;
      updates.push(res.update);
    }

    {
      const preResizeCs = new ChangeSet(cur);
      preResizeCs.set('terrain', 0, 0, cell({ bg: '#22c55e' }));
      const preSteps = commandToSteps(preResizeCs.toCommand('paint')!, cur);
      const mid = applyMapSteps(cur, [
        ...preSteps,
        { type: 'resize', width: 10, height: 8, dx: 1, dy: 0 },
      ]);
      const postResizeCs = new ChangeSet(mid);
      postResizeCs.set('creature', 0, 0, cell({ text: '🐺' }));
      const postSteps = commandToSteps(postResizeCs.toCommand('text')!, mid);
      const res = makeRawUpdate(
        cur,
        5,
        [...preSteps, { type: 'resize', width: 10, height: 8, dx: 1, dy: 0 }, ...postSteps],
        { authorId: 'alice' },
      );
      cur = res.next;
      updates.push(res.update);
    }

    {
      let replacement = createGridMap(8, 8, 'flat-hex');
      const flatCs = new ChangeSet(replacement);
      flatCs.set('terrain', 1, 0, cell({ bg: '#3b82f6' }));
      flatCs.set('terrain', 1, 1, cell({ bg: '#3b82f6' }));
      flatCs.set('terrain', 1, 2, cell({ bg: '#3b82f6' }));
      replacement = applyCommand(replacement, flatCs.toCommand('paint')!);
      const res = makeRawUpdate(cur, 6, [encodeReplaceStep(replacement)], { authorId: 'alice' });
      cur = res.next;
      updates.push(res.update);
    }

    const output = transcribeGridMapReplay({
      name: 'Hex Island',
      baseMap: base,
      startSeq: 1,
      updates,
      gmMode: true,
      authors: { alice: 'Alice' },
    });

    assert.match(output, /grid: hex 6x6 \| view: gm/);
    assert.match(output, /#2 "Alice" text on creature: D2 "🦊"/);
    assert.match(output, /#3 "Alice" add layer notes-1 "Labels" \(normal\)/);
    assert.match(output, /#4 "Alice" rename layer "Labels" -> "Annotations"/);
    assert.match(
      output,
      /#5 "Alice" paint on terrain: A1 bg=#22c55e; resize 6x6 -> 10x8 \(shift \+1, \+0\); text on creature: A1 "🐺"/,
    );
    assert.match(output, /#6 "Alice" replace map \(flat-hex 8x8\)/);

    const flatOutput = transcribeGridMapReplay({
      name: 'Flat Hex',
      baseMap: cur,
      startSeq: 6,
      updates: [],
      gmMode: true,
    });
    assert.match(flatOutput, /bg=#3b82f6: B2\.\.B6/);
  });

  test('computes parity-independent uniform shift deltas and bounds on hex grids', () => {
    let hexBase = createGridMap(10, 10, 'hex');
    const initCs = new ChangeSet(hexBase);
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 3; x++) {
        initCs.set('creature', x, y, cell({ text: `H${y * 3 + x}` }));
      }
    }
    hexBase = applyCommand(hexBase, initCs.toCommand('text')!);

    const shiftCs = new ChangeSet(hexBase);
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 3; x++) {
        shiftCs.set('creature', x, y, null);
      }
    }
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 3; x++) {
        const prev = hexBase.layers.find((l) => l.id === 'creature')!.cells[`${x},${y}`]!;
        shiftCs.set('creature', x + (y & 1), y + 1, prev);
      }
    }
    const { update } = makeStepUpdate(hexBase, 2, shiftCs.toCommand('move')!, {
      authorId: 'alice',
    });

    const output = transcribeGridMapReplay({
      name: 'Hex Shift',
      baseMap: hexBase,
      startSeq: 1,
      updates: [update],
      gmMode: true,
      authors: { alice: 'Alice' },
    });
    assert.match(
      output,
      /#2 "Alice" move on creature: shift \(\+1, \+1\) A1\.\.F3 -> B2\.\.G4 \(9 cells\)/,
    );
  });
});
