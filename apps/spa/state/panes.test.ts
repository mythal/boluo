import assert from 'node:assert/strict';
import test from 'node:test';
import { findPaneLocation, isPaneAtSlot, toggleCharacterDetailsPane } from './panes';
import type { Pane } from './view.types';

const spaceId = 'space-1';
const channelId = 'channel-1';
const characterA = { type: 'CHARACTER' as const, spaceId, characterId: 'char-a' };
const characterB = { type: 'CHARACTER' as const, spaceId, characterId: 'char-b' };

test('opening details from a child pane on mobile keeps both panes in the visible column', () => {
  const panes: Pane[] = [
    {
      type: 'SPACE',
      spaceId,
      key: 0,
      child: {
        ratio: '2/3',
        pane: { type: 'CHANNEL', channelId },
      },
    },
  ];

  const next = toggleCharacterDetailsPane(panes, characterA, {
    paneLimit: 1,
    paneKey: 0,
    isChildPane: true,
    ratio: '2/3',
  });

  assert.deepStrictEqual(next, [
    {
      type: 'CHANNEL',
      channelId,
      key: 0,
      child: {
        ratio: '2/3',
        pane: characterA,
      },
    },
  ]);
});

test('opening details from a child pane on desktop promotes the child pane to a new column', () => {
  const panes: Pane[] = [
    {
      type: 'SPACE',
      spaceId,
      key: 0,
      child: {
        ratio: '2/3',
        pane: { type: 'CHANNEL', channelId },
      },
    },
  ];

  const next = toggleCharacterDetailsPane(panes, characterA, {
    paneLimit: 10,
    paneKey: 0,
    isChildPane: true,
    ratio: '2/3',
  });

  assert.deepStrictEqual(next, [
    { type: 'SPACE', spaceId, key: 0, child: undefined },
    {
      type: 'CHANNEL',
      channelId,
      key: 1,
      child: {
        ratio: '2/3',
        pane: characterA,
      },
    },
  ]);
});

test('tapping the active character twice on mobile closes the child in place without replacing the parent pane', () => {
  const initial: Pane[] = [{ type: 'CHANNEL', channelId, key: 0 }];

  const opened = toggleCharacterDetailsPane(initial, characterA, {
    paneLimit: 1,
    paneKey: 0,
    isChildPane: false,
    ratio: '2/3',
  });
  assert.deepStrictEqual(opened, [
    {
      type: 'CHANNEL',
      channelId,
      key: 0,
      child: { ratio: '2/3', pane: characterA },
    },
  ]);

  const closed = toggleCharacterDetailsPane(opened, characterA, {
    paneLimit: 1,
    paneKey: 0,
    isChildPane: false,
    ratio: '2/3',
  });
  assert.deepStrictEqual(closed, [
    {
      type: 'CHANNEL',
      channelId,
      key: 0,
      child: undefined,
    },
  ]);
});

test('tapping a different character on mobile switches the child pane in place', () => {
  const panes: Pane[] = [
    {
      type: 'CHANNEL',
      channelId,
      key: 0,
      child: { ratio: '2/3', pane: characterA },
    },
  ];

  const switched = toggleCharacterDetailsPane(panes, characterB, {
    paneLimit: 1,
    paneKey: 0,
    isChildPane: false,
    ratio: '2/3',
  });
  assert.deepStrictEqual(switched, [
    {
      type: 'CHANNEL',
      channelId,
      key: 0,
      child: { ratio: '2/3', pane: characterB },
    },
  ]);
});

test('toggling a character open in another column on desktop closes that column', () => {
  const panes: Pane[] = [
    { ...characterA, key: 0 },
    { type: 'CHANNEL', channelId, key: 1 },
  ];

  const closed = toggleCharacterDetailsPane(panes, characterA, {
    paneLimit: 10,
    paneKey: 1,
    isChildPane: false,
    ratio: '2/3',
  });
  assert.deepStrictEqual(closed, [{ type: 'CHANNEL', channelId, key: 1 }]);
});

test('shrinking from multi-column desktop to mobile opens an off-screen character as child instead of replacing the visible pane', () => {
  const panes: Pane[] = [
    { type: 'CHANNEL', channelId, key: 0 },
    { ...characterA, key: 1 },
  ];

  const opened = toggleCharacterDetailsPane(panes, characterA, {
    paneLimit: 1,
    paneKey: 0,
    isChildPane: false,
    ratio: '2/3',
  });
  assert.deepStrictEqual(opened[0], {
    type: 'CHANNEL',
    channelId,
    key: 0,
    child: { ratio: '2/3', pane: characterA },
  });
});

test('findPaneLocation locates top-level and child panes by key', () => {
  const panes: Pane[] = [
    {
      type: 'SPACE',
      spaceId,
      key: 2,
      child: { ratio: '2/3', pane: { type: 'SPACE_MEMBERS', spaceId } },
    },
    { type: 'CHANNEL', channelId, key: 5 },
  ];

  assert.deepStrictEqual(findPaneLocation(panes, { type: 'SPACE_MEMBERS', spaceId }), {
    key: 2,
    isChild: true,
  });
  assert.deepStrictEqual(findPaneLocation(panes, { type: 'CHANNEL', channelId }), {
    key: 5,
    isChild: false,
  });
  assert.equal(findPaneLocation(panes, characterA), null);
});

test('isPaneAtSlot rejects slots after promotion, replacement, or close', () => {
  const childTarget = { type: 'CHANNEL' as const, channelId };
  const childOpen: Pane[] = [
    {
      type: 'SPACE',
      spaceId,
      key: 0,
      child: { ratio: '2/3', pane: childTarget },
    },
  ];
  assert.equal(isPaneAtSlot(childOpen, { paneKey: 0, isChildPane: true }, childTarget), true);

  const promoted: Pane[] = [
    {
      type: 'CHANNEL',
      channelId,
      key: 0,
      child: { ratio: '2/3', pane: characterA },
    },
  ];
  assert.equal(isPaneAtSlot(promoted, { paneKey: 0, isChildPane: true }, childTarget), false);

  const replacedByMembers: Pane[] = [
    {
      type: 'SPACE',
      spaceId,
      key: 0,
      child: { ratio: '2/3', pane: { type: 'SPACE_MEMBERS', spaceId } },
    },
  ];
  assert.equal(
    isPaneAtSlot(replacedByMembers, { paneKey: 0, isChildPane: true }, childTarget),
    false,
  );

  const closed: Pane[] = [{ type: 'SPACE', spaceId, key: 0 }];
  assert.equal(isPaneAtSlot(closed, { paneKey: 0, isChildPane: true }, childTarget), false);
});
