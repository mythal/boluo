import assert from 'node:assert/strict';
import test from 'node:test';
import { createGridMap, type Cell } from '../model';
import {
  cardFace,
  cardTransition,
  matchCards,
  TRANSITION_SECONDS,
  type PlacedCard,
} from './cardMotion';
import { facingYaw, project } from './projection';

const base = createGridMap(8, 1);

type Entry = string | { text: string; badge: string };

const cards = (entries: Record<number, Entry>): PlacedCard[] => {
  const cells: Record<string, Cell> = {};
  for (const [x, entry] of Object.entries(entries)) {
    const { text, badge } = typeof entry === 'string' ? { text: entry, badge: '' } : entry;
    cells[`${x},0`] = { text, badge, bg: null, fg: null };
  }
  const { sheets } = project(base, [{ ...base.layers[0]!, cells }], false);
  return [...sheets[0]!.tiles.values()].map((tile) => ({
    tile,
    state: {
      x: tile.center.x,
      y: 0,
      z: 0,
      towardCameraRight: 0,
      lift: 0,
      pinned: 0,
      scale: 1,
      turnedToYaw: tile.facing ? 1 : 0,
      yaw: facingYaw('square', tile) ?? 0,
    },
  }));
};

const match = (before: Record<number, Entry>, after: Record<number, Entry>) => {
  const { origins, leaving } = matchCards(cards(before), cards(after));
  return {
    from: Object.fromEntries([...origins].map(([to, old]) => [to.tile.x, old.tile.x])),
    leaving: leaving.map(({ tile }) => tile.x),
  };
};

test('a card that shows up elsewhere has moved, even onto another card', () => {
  assert.deepEqual(match({ 0: 'A', 3: 'B' }, { 2: 'A', 3: 'B' }), {
    from: { 2: 0, 3: 3 },
    leaving: [],
  });
  assert.deepEqual(match({ 0: 'A', 3: 'B' }, { 3: 'A' }), { from: { 3: 0 }, leaving: [3] });
});

test('identical cards stay put and the nearest free one moves', () => {
  assert.deepEqual(match({ 0: 'A', 4: 'A', 6: 'A' }, { 0: 'A', 5: 'A', 1: 'A' }), {
    from: { 0: 0, 1: 4, 5: 6 },
    leaving: [],
  });
  assert.deepEqual(
    match(
      { 0: { text: 'A', badge: '1' }, 1: { text: 'A', badge: '2' } },
      { 0: { text: 'A', badge: '1' }, 7: { text: 'A', badge: '2' } },
    ),
    {
      from: { 0: 0, 7: 1 },
      leaving: [],
    },
  );
});

test('copies are new, removed cards leave, and edits stay in their cell', () => {
  assert.deepEqual(match({ 0: 'A' }, { 0: 'A', 1: 'A' }), { from: { 0: 0 }, leaving: [] });
  assert.deepEqual(match({ 0: 'A', 1: 'B' }, { 1: 'B' }), { from: { 1: 1 }, leaving: [0] });
  assert.deepEqual(match({ 2: 'A' }, { 2: { text: 'A', badge: '1' } }), {
    from: { 2: 2 },
    leaving: [],
  });
});

test('a moved card hops over while others grow in or shrink away', () => {
  const next = cards({ 4: 'A', 6: 'C' });
  const transition = cardTransition(next, cards({ 0: 'A', 2: 'B' }));
  const { tiles, isLeaving, isMoving, advance, visibleCards } = transition;
  const shown = () => {
    const [moved, added, removed] = transition.currentStates;
    return { moved: moved!, added: added!, removed: removed! };
  };
  const close = (actual: number, expected: number) =>
    assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);
  assert.deepEqual(
    tiles.map(({ x }) => x),
    [4, 6, 2],
  );
  assert.deepEqual([0, 1, 2].map(isLeaving), [false, false, true]);
  assert.deepEqual([shown().moved.scale, shown().added.scale, shown().removed.scale], [1, 0, 1]);

  advance(TRANSITION_SECONDS / 2, 1);
  assert.equal(isMoving(), true);
  close(shown().moved.x, 2.5);
  assert.ok(shown().moved.y > 0.2);
  close(shown().added.scale, 0.5);
  close(shown().removed.scale, 0.5);
  assert.equal(visibleCards().length, 3);

  advance(Infinity, 1);
  assert.equal(isMoving(), false);
  close(shown().moved.y, 0);
  assert.equal(shown().moved.x, next[0]!.state.x);
  assert.deepEqual([shown().added.scale, shown().removed.scale], [1, 0]);
  assert.deepEqual(
    visibleCards().map(({ tile }) => tile.x),
    [4, 6],
  );
});

test('a transition interrupted halfway continues from where the card is', () => {
  const first = cardTransition(cards({ 4: 'A' }), cards({ 0: 'A' }));
  first.advance(TRANSITION_SECONDS / 2, 1);
  const second = cardTransition(cards({ 7: 'A' }), first.visibleCards());
  assert.deepEqual(second.currentStates[0], first.currentStates[0]);
  second.advance(Infinity, 1);
  assert.equal(second.currentStates[0]!.x, cards({ 7: 'A' })[0]!.state.x);
});

test('without previous cards everything is in place', () => {
  const next = cards({ 1: 'A' });
  const { currentStates, isMoving } = cardTransition(next);
  assert.equal(isMoving(), false);
  assert.deepEqual(currentStates[0], next[0]!.state);
});

test('a badge on a wall has a different face from one on a card showing the same symbol', () => {
  const [wall, note] = cards({
    0: { text: '─', badge: '1' },
    1: { text: '─\nnote', badge: '1' },
  }).map(({ tile }) => cardFace(tile));
  assert.notDeepEqual(wall, note);
});

test('a piece turns the short way to where its cell newly faces', () => {
  const degrees = (yaw: number) => Math.round((yaw * 180) / Math.PI);
  const turned = (before: string, after: string) => {
    const transition = cardTransition(cards({ 0: after }), cards({ 0: before }));
    const start = transition.currentStates[0]!;
    transition.advance(Infinity, 1);
    const end = transition.currentStates[0]!;
    return {
      from: degrees(start.yaw),
      to: degrees(end.yaw),
      turnedToYaw: [start.turnedToYaw, end.turnedToYaw],
    };
  };
  assert.deepEqual(turned('🧙 [↙]', '🧙 [↖]'), { from: -45, to: -135, turnedToYaw: [1, 1] });
  assert.deepEqual(turned('🧙 [↖]', '🧙 [↗]'), { from: -135, to: -225, turnedToYaw: [1, 1] });
  assert.deepEqual(turned('🧙', '🧙 [→]'), { from: 90, to: 90, turnedToYaw: [0, 1] });
  assert.deepEqual(turned('🧙 [→]', '🧙'), { from: 90, to: 90, turnedToYaw: [1, 0] });
});
