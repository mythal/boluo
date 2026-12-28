import assert from 'node:assert/strict';
import test from 'node:test';
import { isDraftOfSentMessage } from './compose-backup.drafts';

const sent = { previewId: 'sent', normalizedText: 'She steps into the archive and waits.' };

void test('every version saved while composing the message is a draft of it', () => {
  for (const normalizedText of [sent.normalizedText, 'She stpes in', 'He leaves.']) {
    assert.equal(isDraftOfSentMessage({ previewId: 'sent', normalizedText }, sent), true);
  }
});

void test('another message is a draft of it only when the text is the same', () => {
  const normalizedText = 'She steps into the archive and lights the lamp.';
  assert.equal(isDraftOfSentMessage({ previewId: 'abandoned', normalizedText }, sent), false);
  assert.equal(isDraftOfSentMessage({ normalizedText }, sent), false);
  assert.equal(isDraftOfSentMessage({ normalizedText: sent.normalizedText }, sent), true);
});

void test('a draft restored from the history is discarded although the message has a new ID', () => {
  const restored = { ...sent, previewId: 'before restoring' };
  assert.equal(isDraftOfSentMessage(restored, sent), true);
});
