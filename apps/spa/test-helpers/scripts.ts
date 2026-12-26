import assert from 'node:assert/strict';
import type { ScriptAccess } from '../counters/prepare-message';

/** For messages that must not touch any script. */
export const noScripts: ScriptAccess = {
  prepare: () => assert.fail('must not load scripts'),
  run: () => assert.fail('must not run scripts'),
};
