import assert from 'node:assert/strict';
import test from 'node:test';
import { applyPaneWorkspaceCommandsOrThrow, emptyPaneWorkspace } from '@boluo/pane/workspace';
import { paneBelowHasTarget } from './pane-workspace';
import type { PaneTarget } from './pane-target';

test('matches only the pane directly below the source', () => {
  const workspace = applyPaneWorkspaceCommandsOrThrow(emptyPaneWorkspace<PaneTarget>(), [
    {
      type: 'OPEN_PANE',
      pane: { id: 'source', target: { type: 'CHANNEL', channelId: 'source' } },
      destination: { type: 'NEW_COLUMN', columnId: 'main' },
    },
    {
      type: 'OPEN_PANE',
      pane: { id: 'middle', target: { type: 'CHANNEL', channelId: 'middle' } },
      destination: { type: 'COLUMN', columnId: 'main' },
    },
    {
      type: 'OPEN_PANE',
      pane: { id: 'target', target: { type: 'CHANNEL', channelId: 'target' } },
      destination: { type: 'COLUMN', columnId: 'main' },
    },
  ]);

  assert.equal(
    paneBelowHasTarget(workspace, 'source', { type: 'CHANNEL', channelId: 'target' }),
    false,
  );
  assert.equal(
    paneBelowHasTarget(workspace, 'middle', { type: 'CHANNEL', channelId: 'target' }),
    true,
  );
});
