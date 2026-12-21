import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { decodeGridMap, encodeGridMap } from './codec';
import { ChangeSet, applyCommand } from './command';
import { facingsForGrid, snapFacing } from './facing';
import {
  canColorText,
  createGridMap,
  getCell,
  getVisibleCell,
  getVisibleCellParts,
  normalizeCell,
} from './model';
import { createLayerCommand, updateCellsFacing } from './operations';
import {
  MAX_TEXT_GRAPHEMES,
  isPureFacingText,
  normalizeText,
  setCellFacing,
  splitCellText,
} from './text';

describe('facing parsing and formatting', () => {
  test('parses square facings alongside symbols, words, and multiline notes', () => {
    assert.deepEqual(splitCellText('[↑]', 'square'), {
      inline: '',
      truncated: false,
      facing: 'N',
    });
    assert.deepEqual(splitCellText('🧙 [↗]', 'square'), {
      inline: '🧙',
      truncated: false,
      facing: 'NE',
    });
    assert.deepEqual(splitCellText('Thug [→]', 'square'), {
      inline: 'Thug',
      truncated: false,
      facing: 'E',
    });
    assert.deepEqual(splitCellText('🧙 首领 [↓]\nHP 28', 'square'), {
      inline: '🧙',
      truncated: true,
      detail: '首领\nHP 28',
      facing: 'S',
    });
    assert.deepEqual(splitCellText('🧙 [↓]\nHP 28', 'square'), {
      inline: '🧙',
      truncated: true,
      detail: 'HP 28',
      facing: 'S',
    });
    assert.deepEqual(splitCellText('[↑]\n暗箭机关', 'square'), {
      inline: '',
      truncated: true,
      detail: '暗箭机关',
      facing: 'N',
    });
    assert.deepEqual(splitCellText('Goblin [→]', 'square'), {
      inline: 'Gobl',
      truncated: true,
      detail: 'Goblin',
      facing: 'E',
    });
  });

  test('hex grids only parse their 6 edge facings and keep non-edge arrows as literal text', () => {
    assert.deepEqual(splitCellText('🧙 [↗]', 'hex'), {
      inline: '🧙',
      truncated: false,
      facing: 'NE',
    });
    assert.deepEqual(splitCellText('[↑]', 'hex'), {
      inline: '[↑]',
      truncated: false,
      facing: null,
    });
    assert.deepEqual(splitCellText('🧙 [↑]', 'hex'), {
      inline: '🧙',
      truncated: true,
      detail: '[↑]',
      facing: null,
    });
    assert.deepEqual(splitCellText('🧙 [↑]', 'flat-hex'), {
      inline: '🧙',
      truncated: false,
      facing: 'N',
    });
    assert.deepEqual(splitCellText('[→]', 'flat-hex'), {
      inline: '[→]',
      truncated: false,
      facing: null,
    });
  });

  test('setCellFacing adds, replaces, clears, preserves notes, and protects wall glyphs', () => {
    assert.equal(setCellFacing('', 'N', 'square'), '[↑]');
    assert.equal(setCellFacing('🧙 ', 'NE', 'square'), '🧙 [↗]');
    assert.equal(setCellFacing('🧙 [↗]', 'S', 'square'), '🧙 [↓]');
    assert.equal(setCellFacing('🧙 [↗]', null, 'square'), '🧙');
    assert.equal(setCellFacing('[↑]', null, 'square'), '');
    assert.equal(setCellFacing('🧙 首领\nHP 28', 'W', 'square'), '🧙 首领 [←]\nHP 28');
    assert.equal(setCellFacing('🧙 首领 [←]\nHP 28', 'E', 'square'), '🧙 首领 [→]\nHP 28');
    assert.equal(setCellFacing('🧙 首领 [←]\nHP 28', null, 'square'), '🧙 首领\nHP 28');
    assert.equal(setCellFacing('[↑]\n暗箭机关', 'SE', 'square'), '[↘]\n暗箭机关');
    assert.equal(setCellFacing('┌', 'N', 'square'), '┌');
    assert.equal(setCellFacing('─E,SE', 'E', 'hex'), '─E,SE');
    assert.equal(setCellFacing('🧙', 'N', 'hex'), '🧙');
    assert.equal(isPureFacingText('[↑]', 'square'), 'N');
    assert.equal(isPureFacingText('[↑]', 'hex'), null);
    assert.equal(isPureFacingText('[↑]\nNote', 'square'), null);
  });

  test('setCellFacing clamps single-line and multiline text within MAX_TEXT_GRAPHEMES without slicing the token', () => {
    const longLine = 'a'.repeat(MAX_TEXT_GRAPHEMES);
    const updated = normalizeText(setCellFacing(longLine, 'N', 'square'));
    assert.equal(splitCellText(updated, 'square').facing, 'N');

    const longMultiline = `🧙\n${'b'.repeat(MAX_TEXT_GRAPHEMES - 2)}`;
    const updatedMultiline = setCellFacing(longMultiline, 'E', 'square');
    assert.equal(updatedMultiline, normalizeText(updatedMultiline));
    assert.equal(splitCellText(updatedMultiline, 'square').facing, 'E');
  });

  test('snapFacing respects deadzone and grid directions', () => {
    assert.equal(snapFacing('square', 3, 4, 8), null);
    assert.equal(snapFacing('square', 0, -20, 8), 'N');
    assert.equal(snapFacing('square', 20, -20, 8), 'NE');
    assert.equal(snapFacing('square', 20, 0, 8), 'E');
    assert.equal(snapFacing('hex', 20, 0, 8), 'E');
    assert.equal(snapFacing('hex', 10, -17, 8), 'NE');
    assert.equal(facingsForGrid('hex').length, 6);
    assert.equal(snapFacing('flat-hex', 0, -20, 8), 'N');
    assert.equal(snapFacing('flat-hex', 17, 10, 8), 'SE');
    assert.equal(facingsForGrid('flat-hex').length, 6);
  });
});

describe('facing coloring, compositing, and operations', () => {
  test('all cells with a valid facing can carry fg color and preserve it across codec round-trip', () => {
    assert.equal(canColorText('[↑]', 'square'), true);
    assert.equal(canColorText('🧙 [↑]', 'square'), true);
    assert.equal(canColorText('Thug [↑]', 'square'), true);
    assert.equal(canColorText('🧙', 'square'), false);
    assert.equal(canColorText('🧙 [↑]', 'hex'), false);

    assert.equal(
      normalizeCell({ text: '🧙 [↑]', badge: '', fg: '#b91c1c', bg: null }, 'square')?.fg,
      '#b91c1c',
    );
    assert.equal(
      normalizeCell({ text: '🧙 [↑]', badge: '', fg: '#b91c1c', bg: null }, 'hex')?.fg,
      null,
    );

    let map = createGridMap(2, 2, 'square');
    const setup = new ChangeSet(map);
    setup.set('creature', 0, 0, { text: '🧙 [↑]', badge: '', fg: '#b91c1c', bg: null });
    map = applyCommand(map, setup.toCommand('text')!);
    const roundTripped = decodeGridMap(encodeGridMap(map));
    assert.equal(getCell(roundTripped, 'creature', 0, 0)?.fg, '#b91c1c');
  });

  test('upper text covers lower facing while upper pure facing overlays lower text', () => {
    const base = createGridMap(3, 3, 'square');
    const withOverlay = {
      ...base,
      layers: [
        ...base.layers,
        {
          id: 'overlay',
          name: { kind: 'preset', preset: 'overlay' } as const,
          kind: 'normal' as const,
          icon: null,
          description: '',
          cells: {},
        },
      ],
    };
    const changes = new ChangeSet(withOverlay);
    changes.set('object', 0, 0, { text: '🪑 [→]', badge: '', fg: null, bg: null });
    changes.set('creature', 0, 0, { text: '🧙', badge: '1', fg: null, bg: null });
    changes.set('creature', 1, 1, { text: '🧙', badge: '2', fg: null, bg: null });
    changes.set('overlay', 1, 1, { text: '[↑]', badge: '', fg: '#b91c1c', bg: null });
    const map = applyCommand(withOverlay, changes.toCommand('text')!);

    const covered = getVisibleCellParts(map.layers, 0, 0, { grid: 'square' });
    assert.equal(covered?.text?.layer, 'creature');
    assert.equal(covered?.facing, null);
    assert.equal(getVisibleCell(map.layers, 0, 0, { grid: 'square' })?.text, '🧙');

    const overlaid = getVisibleCellParts(map.layers, 1, 1, { grid: 'square' });
    assert.equal(overlaid?.text?.layer, 'creature');
    assert.equal(overlaid?.badge?.value, '2');
    assert.equal(overlaid?.facing?.layer, 'overlay');
    assert.equal(overlaid?.facing?.value.facing, 'N');
    assert.equal(overlaid?.facing?.value.fg, '#b91c1c');
    assert.deepEqual(getVisibleCell(map.layers, 1, 1, { grid: 'square' }), {
      text: '🧙 [↑]',
      badge: '2',
      fg: '#b91c1c',
      bg: null,
    });
  });

  test('updateCellsFacing updates tokens, skips walls and masks, and removes cleared pure-facing cells', () => {
    let map = createGridMap(4, 1, 'square');
    const mask = createLayerCommand(map, {
      kind: 'mask',
      name: { kind: 'custom', text: 'Fog' },
      fillMask: false,
    })!;
    map = applyCommand(map, mask.command);

    const setup = new ChangeSet(map);
    setup.set('creature', 0, 0, { text: '🧙', badge: '1', fg: null, bg: null });
    setup.set('creature', 1, 0, { text: '┌', badge: '', fg: null, bg: null });
    setup.set('creature', 2, 0, { text: '[↑]', badge: '', fg: '#b91c1c', bg: null });
    setup.set('creature', 3, 0, { text: '👹', badge: '', fg: null, bg: null });
    setup.set(mask.layerId, 3, 0, { text: '', badge: '', fg: null, bg: '#64748b' });
    map = applyCommand(map, setup.toCommand('text')!);

    const turnCmd = updateCellsFacing(
      map,
      [
        { layer: 'creature', point: { x: 0, y: 0 } },
        { layer: 'creature', point: { x: 1, y: 0 } },
        { layer: 'creature', point: { x: 3, y: 0 } },
      ],
      'SE',
      false,
    );
    assert.ok(turnCmd);
    assert.equal(turnCmd.kind, 'facing');
    map = applyCommand(map, turnCmd);
    assert.equal(getCell(map, 'creature', 0, 0)?.text, '🧙 [↘]');
    assert.equal(getCell(map, 'creature', 1, 0)?.text, '┌');
    assert.equal(getCell(map, 'creature', 3, 0)?.text, '👹');

    const clearCmd = updateCellsFacing(
      map,
      [{ layer: 'creature', point: { x: 2, y: 0 } }],
      null,
      false,
    );
    assert.ok(clearCmd);
    map = applyCommand(map, clearCmd);
    assert.equal(getCell(map, 'creature', 2, 0), null);
  });
});
