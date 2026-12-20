import assert from 'node:assert/strict';
import test from 'node:test';
import { OrthographicCamera, Vector3 } from 'three';
import { cameraMotionClock, poseTime } from './cameraMotion';

test('orbit, pan and zoom animate props and idle redraws leave them at rest', () => {
  const clock = cameraMotionClock();
  const camera = new OrthographicCamera();
  const target = new Vector3();
  const step = (moving: boolean) => clock.update(camera, target, moving, 1 / 60);
  step(true);
  assert.equal(clock.time, 0);
  camera.rotateY(0.1);
  step(true);
  const orbit = clock.time;
  assert.ok(orbit > 0);
  target.x += 10;
  step(true);
  const pan = clock.time;
  assert.ok(pan > orbit);
  for (let i = 0; i < 60; i++) step(false);
  assert.equal(clock.time, 0);
  assert.equal(clock.settling, false);
  camera.zoom *= 2;
  step(true);
  assert.ok(clock.time > 0 && clock.time < 1 / 60);
});

test('motion eases in and slows down with the camera', () => {
  const clock = cameraMotionClock();
  const camera = new OrthographicCamera();
  const target = new Vector3();
  const advance = (distance: number) => {
    const before = clock.time;
    target.x += distance;
    clock.update(camera, target, true, 1 / 60);
    return clock.time - before;
  };
  const first = advance(10);
  const second = advance(10);
  assert.ok(second > first);
  assert.ok(advance(0.01) < second);
});

test('models hold the same poses at different display refresh rates', () => {
  for (const hz of [60, 120, 144]) {
    const poses = Array.from({ length: hz }, (_, i) => poseTime(i / hz));
    assert.equal(poses[0], 0);
    assert.equal(poses[1], 0);
    assert.equal(poses[hz / 2], 0.5);
    assert.equal(poses.filter((pose, i) => i > 0 && pose !== poses[i - 1]).length, 12);
  }
});

test('a stopped camera returns the held pose to rest in four steps and stops requesting frames', () => {
  const clock = cameraMotionClock();
  const camera = new OrthographicCamera();
  const target = new Vector3();
  const step = (moving: boolean) => clock.update(camera, target, moving, 1 / 60);
  step(false);
  for (let i = 0; i < 20; i++) {
    target.x++;
    step(true);
  }
  const held = clock.time;
  assert.ok(poseTime(held) > 0);
  for (const rest of [0.25, 0.5, 0.75]) {
    for (let i = 0; i < 5; i++) step(false);
    assert.equal(clock.time, held);
    assert.equal(clock.rest, rest);
    assert.ok(clock.settling);
  }
  for (let i = 0; i < 6; i++) step(false);
  assert.equal(clock.time, 0);
  assert.equal(clock.settling, false);
});

test('settling never goes back when a drag interrupts the return to rest', () => {
  const camera = new OrthographicCamera();
  const target = new Vector3();
  const clock = cameraMotionClock();
  clock.update(camera, target, false, 1 / 60);
  for (let i = 0; i < 60; i++) {
    const moving = i < 20 || i >= 33;
    if (moving) target.x++;
    const previous = clock.settled;
    clock.update(camera, target, moving, 1 / 60);
    assert.ok(clock.settled >= previous);
  }
  assert.equal(clock.rest, 0);
  assert.ok(clock.settled > 0);
  for (let i = 0; i < 30; i++) clock.update(camera, target, false, 1 / 60);
  assert.equal(clock.settled, 0);
});
