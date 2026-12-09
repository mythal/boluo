import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { emojiHalo, textHalo } from './halo';

describe('halo', () => {
  test('readable text has no outline', () => {
    assert.equal(textHalo(null, null), null);
    assert.equal(textHalo('#ffffff', '#1f2937'), null);
  });

  test('low-contrast text gets the opposite outline', () => {
    // Default dark text on a dark background.
    assert.equal(textHalo(null, '#1d4ed8'), '#ffffff');
    // Light text on a light background.
    assert.equal(textHalo('#facc15', '#ffffff'), '#000000');
    assert.equal(textHalo('#ffffff', null), '#000000');
  });

  test('emoji outline only on dark backgrounds', () => {
    assert.equal(emojiHalo(null), null);
    assert.equal(emojiHalo('#e5e7eb'), null);
    assert.equal(emojiHalo('#1f2937'), '#ffffff');
    assert.equal(emojiHalo('#166534'), '#ffffff');
  });
});
