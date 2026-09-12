import assert from 'node:assert/strict';
import test from 'node:test';
import { paneHref, paneHrefWithRoute } from '../href';
import { decodeViewHash, encodeViewHash } from './view-hash';
import type { PaneLayout } from './pane-layout.types';

const spaceId = '11111111-1111-4111-8111-111111111111';
const channelId = '22222222-2222-4222-8222-222222222222';

const layout: PaneLayout = {
  columns: [
    {
      width: 1,
      collapsed: false,
      tiles: [
        { target: { type: 'CHANNEL', channelId }, weight: 1, collapsed: false },
        { target: { type: 'SETTINGS' }, weight: 1, collapsed: false },
      ],
    },
  ],
  transient: [],
};

test('view hash combines route and readable pane layout', () => {
  const hash = `route=${spaceId}&layout=channel.${channelId}~settings`;
  assert.equal(encodeViewHash({ type: 'SPACE', spaceId }, layout).unwrap(), hash);
  assert.deepEqual(decodeViewHash(`#${hash}`).unwrap(), {
    route: { type: 'SPACE', spaceId },
    layout,
    source: 'LAYOUT',
  });
});

test('empty view state has no hash parameters', () => {
  assert.equal(encodeViewHash({ type: 'ROOT' }, { columns: [], transient: [] }).unwrap(), '');
  assert.deepEqual(decodeViewHash('').unwrap(), {
    route: { type: 'ROOT' },
    layout: { columns: [], transient: [] },
    source: 'EMPTY',
  });
});

test('panes JSON is identified for migration while preserving the route', () => {
  const panesJson = JSON.stringify([{ type: 'CHANNEL', channelId, key: 7 }]);
  assert.deepEqual(
    decodeViewHash(`route=${spaceId}&panes=${encodeURIComponent(panesJson)}`).unwrap(),
    {
      route: { type: 'SPACE', spaceId },
      layout: {
        columns: [
          {
            width: 1,
            collapsed: false,
            tiles: [{ target: { type: 'CHANNEL', channelId }, weight: 1, collapsed: false }],
          },
        ],
        transient: [],
      },
      source: 'PANES_JSON',
    },
  );
});

test('pane links use the layout format and omit the current space id', () => {
  assert.equal(paneHref({ type: 'SETTINGS' }), '#layout=settings');
  assert.equal(
    paneHrefWithRoute(spaceId, { type: 'SPACE_SETTINGS', spaceId }),
    `#route=${spaceId}&layout=space-settings`,
  );
});
