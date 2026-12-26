import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CURRENT_HELP_VERSION,
  getHelpBadgeState,
  HELP_BADGE_LINGER_MS,
  parseHelpBadgeSeen,
  recordHelpSeen,
} from './help.atoms';

test('parseHelpBadgeSeen accepts valid records and rejects malformed values', () => {
  assert.deepEqual(parseHelpBadgeSeen({ version: 1, firstSeenAt: 1000 }), {
    version: 1,
    firstSeenAt: 1000,
  });
  assert.equal(parseHelpBadgeSeen(null), null);
  assert.equal(parseHelpBadgeSeen('invalid'), null);
  assert.equal(parseHelpBadgeSeen({ version: 1.5, firstSeenAt: 1000 }), null);
  assert.equal(parseHelpBadgeSeen({ version: 1, firstSeenAt: Number.NaN }), null);
});

test('getHelpBadgeState transitions from unseen to lingering for 7 days, then hidden', () => {
  const t0 = 1_700_000_000_000;
  assert.equal(getHelpBadgeState(null, t0), 'unseen');

  const seen = recordHelpSeen(null, t0);
  assert.deepEqual(seen, { version: CURRENT_HELP_VERSION, firstSeenAt: t0 });
  assert.equal(getHelpBadgeState(seen, t0), 'lingering');
  assert.equal(getHelpBadgeState(seen, t0 + HELP_BADGE_LINGER_MS - 1), 'lingering');
  assert.equal(getHelpBadgeState(seen, t0 + HELP_BADGE_LINGER_MS), 'hidden');
});

test('recordHelpSeen preserves firstSeenAt on repeat opens for the same version', () => {
  const t0 = 1_700_000_000_000;
  const seen = recordHelpSeen(null, t0);
  assert.equal(recordHelpSeen(seen, t0 + 60_000), seen);
});

test('getHelpBadgeState returns unseen when the help version increases', () => {
  const t0 = 1_700_000_000_000;
  const seen = recordHelpSeen(null, t0);
  assert.equal(
    getHelpBadgeState(seen, t0 + HELP_BADGE_LINGER_MS, CURRENT_HELP_VERSION + 1),
    'unseen',
  );
});
