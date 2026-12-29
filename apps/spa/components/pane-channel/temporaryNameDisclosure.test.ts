import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getInitialTemporaryNameDisclosure,
  isValidTemporaryNameInput,
  parsePersistedTemporaryNameDisclosure,
  toggleTemporaryNameDisclosure,
} from './temporaryNameDisclosure';

test('an inactive section follows the persisted state without stealing focus', () => {
  assert.equal(getInitialTemporaryNameDisclosure('untracked', false), 'collapsed');
  assert.equal(getInitialTemporaryNameDisclosure('collapsed', false), 'collapsed');
  assert.equal(getInitialTemporaryNameDisclosure('expanded', false), 'expanded');
});

test('an active temporary name always starts expanded', () => {
  assert.equal(getInitialTemporaryNameDisclosure('untracked', true), 'expanded');
  assert.equal(getInitialTemporaryNameDisclosure('collapsed', true), 'expanded');
  assert.equal(getInitialTemporaryNameDisclosure('expanded', true), 'expanded');
});

test('toggling before entering a temporary name stays untracked', () => {
  assert.deepEqual(toggleTemporaryNameDisclosure('untracked', 'collapsed'), {
    persisted: 'untracked',
    view: 'expanded-focused',
  });
  assert.deepEqual(toggleTemporaryNameDisclosure('untracked', 'expanded-focused'), {
    persisted: 'untracked',
    view: 'collapsed',
  });
});

test('once tracked, toggling persists the visible state', () => {
  assert.deepEqual(toggleTemporaryNameDisclosure('expanded', 'expanded'), {
    persisted: 'collapsed',
    view: 'collapsed',
  });
  assert.deepEqual(toggleTemporaryNameDisclosure('collapsed', 'collapsed'), {
    persisted: 'expanded',
    view: 'expanded-focused',
  });
  // An active name shows the section expanded even though 'collapsed' is persisted.
  assert.deepEqual(toggleTemporaryNameDisclosure('collapsed', 'expanded'), {
    persisted: 'collapsed',
    view: 'collapsed',
  });
});

test('blank and @-prefixed text are not valid temporary names', () => {
  assert.equal(isValidTemporaryNameInput('Guard'), true);
  assert.equal(isValidTemporaryNameInput('   '), false);
  assert.equal(isValidTemporaryNameInput(' @alice'), false);
  assert.equal(isValidTemporaryNameInput('.h'), false);
  assert.equal(isValidTemporaryNameInput('。守卫'), false);
});

test('unexpected persisted values are treated as untracked', () => {
  assert.equal(parsePersistedTemporaryNameDisclosure('expanded'), 'expanded');
  assert.equal(parsePersistedTemporaryNameDisclosure('collapsed'), 'collapsed');
  assert.equal(parsePersistedTemporaryNameDisclosure('unexpected'), 'untracked');
  assert.equal(parsePersistedTemporaryNameDisclosure(null), 'untracked');
});
