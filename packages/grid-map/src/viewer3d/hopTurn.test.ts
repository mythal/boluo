import assert from 'node:assert/strict';
import test from 'node:test';
import { hopTurn } from './hopTurn';

const QUARTER = Math.PI / 2;

test('a turn hops and lands exactly on the new side', () => {
  const turn = hopTurn(0);
  assert.deepEqual(turn.advance(0, 0.05), { yaw: 0, lift: 0 });
  assert.equal(turn.isTurning(), false);
  const midway = turn.advance(QUARTER, 0.1);
  assert.ok(midway.yaw > 0 && midway.yaw < QUARTER);
  assert.ok(midway.lift > 0);
  assert.equal(turn.isTurning(), true);
  assert.deepEqual(turn.advance(QUARTER, 1), { yaw: QUARTER, lift: 0 });
  assert.equal(turn.isTurning(), false);
});

test('an interrupted turn continues from where it was', () => {
  const turn = hopTurn(0);
  const before = turn.advance(QUARTER, 0.1);
  const after = turn.advance(0, 0.0001);
  assert.ok(Math.abs(after.yaw - before.yaw) < 0.01);
  assert.ok(Math.abs(after.lift - before.lift) < 0.01);
});

test('without motion a turn finishes at once', () => {
  assert.deepEqual(hopTurn(0).advance(QUARTER, Infinity), { yaw: QUARTER, lift: 0 });
});
