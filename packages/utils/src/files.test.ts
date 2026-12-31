import assert from 'node:assert/strict';
import test from 'node:test';
import { safeFileName } from './files';

test('safeFileName leaves out what file systems refuse', () => {
  assert.equal(safeFileName('第一章: 灯塔/地下室?', 'Untitled'), '第一章_ 灯塔_地下室_');
  assert.equal(safeFileName('  ', 'Untitled'), 'Untitled');
});
