import assert from 'node:assert/strict';
import test from 'node:test';
import { canReadWhisper } from './whisper-access';

test('masters read whispers unless they are excluded and not a recipient', () => {
  const master = { userId: 'gm', isMaster: true };
  const player = { userId: 'alice', isMaster: false };
  for (const [whisperToUsers, whisperExcludesMaster, masterReads, playerReads] of [
    [undefined, false, true, true],
    [[], false, true, false],
    [['alice'], false, true, true],
    [['alice'], true, false, true],
    [['gm'], true, true, false],
  ] as const) {
    const message = {
      whisperToUsers: whisperToUsers && [...whisperToUsers],
      whisperExcludesMaster,
    };
    const label = JSON.stringify(message);
    assert.equal(canReadWhisper(message, master), masterReads, label);
    assert.equal(canReadWhisper(message, player), playerReads, label);
  }
});
