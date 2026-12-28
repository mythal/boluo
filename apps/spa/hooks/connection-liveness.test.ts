import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkLiveness,
  DOUBT_LIMIT_MS,
  type Liveness,
  LIVENESS_CHECK_INTERVAL_MS,
  messageReceived,
  networkChanged,
  SILENCE_LIMIT_MS,
} from './connection-liveness';

const lostAt = (
  start: Liveness | 'lost',
  from: number,
  until: number,
  checkInterval = LIVENESS_CHECK_INTERVAL_MS,
): number | null => {
  let liveness = start;
  for (let now = from + checkInterval; now <= until; now += checkInterval) {
    if (liveness !== 'lost') liveness = checkLiveness(liveness, now);
    if (liveness === 'lost') return now;
  }
  return null;
};

test('an idle connection with heartbeats stays up, even if one is missed or late', () => {
  for (const gap of [8_000, 16_000, 25_000]) {
    for (let time = 0; time < 300_000; time += gap) {
      assert.equal(lostAt(messageReceived(time), time, time + gap), null);
    }
  }
});

test('a silent connection is lost after a few missed heartbeats', () => {
  const lost = lostAt(messageReceived(0), 0, 120_000);
  assert.ok(lost !== null && lost > SILENCE_LIMIT_MS);
  assert.ok(lost <= SILENCE_LIMIT_MS + LIVENESS_CHECK_INTERVAL_MS);
});

test('a network change shortens the wait, but a message clears the doubt', () => {
  const doubted = networkChanged(messageReceived(0), 5_000);
  const lost = lostAt(doubted, 0, 120_000);
  assert.ok(lost !== null && lost <= 5_000 + DOUBT_LIMIT_MS + LIVENESS_CHECK_INTERVAL_MS);
  assert.equal(lostAt(doubted, 0, 16_000), null);
  assert.equal(lostAt(messageReceived(12_000), 12_000, 12_000 + 24_000), null);
});

test('repeated network changes do not put off the deadline', () => {
  const first = networkChanged(messageReceived(0), 1_000);
  assert.equal(networkChanged(first, 10_000).deadline, first.deadline);
});

test('waking up leaves time for the messages that were waiting', () => {
  const wokenAt = 3_600_000;
  const woken = checkLiveness(messageReceived(0), wokenAt);
  assert.notEqual(woken, 'lost');
  assert.equal(lostAt(woken, wokenAt, wokenAt + DOUBT_LIMIT_MS), null);
  assert.ok(lostAt(woken, wokenAt, wokenAt + 60_000));
});

test('a background tab with throttled timers still finds a lost connection', () => {
  assert.equal(lostAt(messageReceived(0), 0, 600_000, 60_000), 120_000);
});
