import assert from 'node:assert/strict';
import test from 'node:test';
import { springStanding } from './springStanding';

const FRAME = { dt: 1 / 60, instant: false };

function run(standing: ReturnType<typeof springStanding>, target: 0 | 1) {
  const frames = [];
  do {
    standing.advance(target, FRAME);
    frames.push(standing.poses());
    assert.ok(frames.length < 90, 'settles within a second and a half');
  } while (standing.isMoving());
  return frames;
}

test('models spring past their full height and settle exactly', () => {
  const standing = springStanding(0);
  const frames = run(standing, 1);
  const heights = frames.flat().map(({ upright }) => upright);
  assert.ok(Math.max(...heights) > 1.05 && Math.max(...heights) < 1.25);
  for (const pose of standing.poses()) assert.deepEqual(pose, { upright: 1, width: 1 });
});

test('models spread out while falling and narrow while rising', () => {
  const standing = springStanding(1);
  const widths = (target: 0 | 1) => run(standing, target).map((poses) => poses[0]!.width);
  assert.ok(Math.max(...widths(0)) > 1.05);
  assert.ok(Math.min(...widths(1)) < 0.95);
});

test('groups start one after another', () => {
  const standing = springStanding(1);
  standing.advance(0, FRAME);
  standing.advance(0, FRAME);
  const heights = standing.poses().map(({ upright }) => upright);
  assert.ok(heights[0]! < 1);
  assert.equal(heights.at(-1), 1);
});

test('a group that is still waiting ignores a quick change of mind', () => {
  const standing = springStanding(1);
  standing.advance(0, FRAME);
  for (let i = 0; i < 20; i++) {
    standing.advance(1, FRAME);
    assert.equal(standing.poses().at(-1)!.upright, 1);
  }
});

test('a rebuilt batch continues the motion, and reduced motion skips it', () => {
  const standing = springStanding(1);
  for (let i = 0; i < 5; i++) standing.advance(0, FRAME);
  const rebuilt = springStanding(1, standing.springs());
  assert.deepEqual(rebuilt.poses(), standing.poses());
  rebuilt.advance(1, { ...FRAME, instant: true });
  assert.equal(rebuilt.isMoving(), false);
  assert.equal(rebuilt.poses()[0]!.upright, 1);
});
