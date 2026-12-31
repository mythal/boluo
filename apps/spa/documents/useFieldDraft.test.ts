import assert from 'node:assert/strict';
import test from 'node:test';
import { isOvertaken } from './useFieldDraft';

const isSame = (a: string, b: string): boolean => a === b;
const draft = { base: 'old', value: 'mine' };

test('a draft is overtaken once the field is neither what it was nor what the user wants', () => {
  assert.equal(isOvertaken(draft, 'theirs', isSame), true);
  assert.equal(isOvertaken(draft, 'old', isSame), false);
  assert.equal(isOvertaken(draft, 'mine', isSame), false);
  assert.equal(isOvertaken(null, 'theirs', isSame), false);
});
