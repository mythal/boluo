import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStore } from 'jotai';
import { composeAtomFamily, toComposeSessionKey } from './compose.atoms';
import {
  canDuplicatePane,
  clampFloatingPosition,
  createEmptyWorkspace,
  getColumnBottomNode,
  getColumnTopNode,
  getFocusedSlot,
  getFloatingMaxHeight,
  getFloatingMaxWidth,
  getPaneNodeAtSlot,
  getSplitBottom,
  getSplitTop,
  getSubPaneMaxWidth,
  getTiledColumnMaxWidth,
  getTiledColumnWidth,
  isPaneAtSlot,
  listOpenPanes,
  listVisibleChannelIds,
  reduceWorkspaceCommand,
  rehydrateWorkspaceFromUrl,
  serializeUrlLayout,
  subHistoryActiveIndex,
  subHistoryCount,
  subHistoryToItems,
} from './panes';
import { isDesktopSidebarExpandedAtom } from './ui.atoms';
import {
  desktopVisibleChannelIdsAtom,
  focusedSlotAtom,
  isMobileSidebarOpenAtom,
  locationHashAtom,
  openChannelIdsAtom,
  openPanesAtom,
  paneWorkspaceAtom,
  routeAtom,
  subPaneWidthAtom,
  tiledVisibleColumnIdsAtom,
} from './view.atoms';
import { paneHref, paneHrefWithRoute } from '../href';
import {
  decodePaneToken,
  encodePaneToken,
  type ChannelPane,
  type CharacterPane,
  type PaneData,
  type SettingsPane,
  type SpaceSettingsPane,
} from './pane-specs';
import type {
  MainSubLayout,
  TiledLayout,
  WorkspaceCanvas,
  WorkspaceCommand,
  WorkspaceState,
} from './view.types';

const desktopCanvas: WorkspaceCanvas = { isMobile: false, width: 1024, height: 760 };
const mobileCanvas: WorkspaceCanvas = { isMobile: true, width: 390, height: 760 };

const SPACE_A = '11111111-1111-4111-8111-111111111111';
const SPACE_B = '22222222-2222-4222-8222-222222222222';

const channelA: ChannelPane = { type: 'CHANNEL', channelId: 'ch-a' };
const channelB: ChannelPane = { type: 'CHANNEL', channelId: 'ch-b' };
const channelC: ChannelPane = { type: 'CHANNEL', channelId: 'ch-c' };
const charElara: CharacterPane = { type: 'CHARACTER', spaceId: SPACE_A, characterId: 'elara' };
const charBram: CharacterPane = { type: 'CHARACTER', spaceId: SPACE_A, characterId: 'bram' };
const spaceSettings: SpaceSettingsPane = { type: 'SPACE_SETTINGS', spaceId: SPACE_A };
const settingsPane: SettingsPane = { type: 'SETTINGS' };

const runCommands = (initial: WorkspaceState, commands: WorkspaceCommand[]): WorkspaceState =>
  commands.reduce(reduceWorkspaceCommand, initial);

const expectMainSub = (ws: WorkspaceState): MainSubLayout => {
  assert.equal(ws.layout.mode, 'main-sub');
  return ws.layout;
};

const expectTiled = (ws: WorkspaceState): TiledLayout => {
  assert.equal(ws.layout.mode, 'tiled');
  return ws.layout;
};

test('URL hash sync ignores geometry mutations, isolates spaces, and reclaims floated panes on Back', () => {
  const store = createStore();
  store.set(routeAtom, { type: 'SPACE', spaceId: SPACE_A });

  store.set(isDesktopSidebarExpandedAtom, false);
  assert.equal(store.get(isMobileSidebarOpenAtom), true);

  store.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: channelA,
    canvas: mobileCanvas,
  });
  assert.equal(store.get(isMobileSidebarOpenAtom), false);

  store.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: charElara,
    canvas: desktopCanvas,
  });
  const hashWithMainAndSub = store.get(locationHashAtom);
  const beforeFloatWs = store.get(paneWorkspaceAtom);
  const mainId = getSplitTop(expectMainSub(beforeFloatWs).main)!.instanceId;
  const elaraId = expectMainSub(beforeFloatWs).sub!.current.instanceId;

  store.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: settingsPane,
    placement: 'floating',
    canvas: desktopCanvas,
  });
  assert.equal(store.get(locationHashAtom), hashWithMainAndSub);

  const activePanesRef = store.get(openPanesAtom);
  const visibleChannelsRef = store.get(desktopVisibleChannelIdsAtom);
  const focusSlotRef = store.get(focusedSlotAtom);
  const floatId = store.get(paneWorkspaceAtom).floats[0]!.id;
  store.set(paneWorkspaceAtom, { type: 'MOVE_FLOAT', floatId, x: 120, y: 90 });
  assert.equal(store.get(locationHashAtom), hashWithMainAndSub);
  assert.equal(store.get(openPanesAtom), activePanesRef);
  assert.equal(store.get(desktopVisibleChannelIdsAtom), visibleChannelsRef);
  assert.equal(store.get(focusedSlotAtom), focusSlotRef);

  store.set(paneWorkspaceAtom, {
    type: 'FLOAT_FROM_SLOT',
    slot: { kind: 'sub' },
    canvasSize: desktopCanvas,
  });
  const hashAfterFloatOut = store.get(locationHashAtom);
  assert.notEqual(hashAfterFloatOut, hashWithMainAndSub);
  assert.equal(store.get(paneWorkspaceAtom).floats.length, 2);

  store.set(locationHashAtom, hashWithMainAndSub);
  const backWs = store.get(paneWorkspaceAtom);
  const backLayout = expectMainSub(backWs);
  assert.equal(getSplitTop(backLayout.main)?.instanceId, mainId);
  assert.equal(backLayout.sub?.current.instanceId, elaraId);
  assert.equal(backWs.floats.length, 1);
  assert.deepEqual(backWs.floats[0]!.node.data, settingsPane);

  store.set(routeAtom, { type: 'SPACE', spaceId: SPACE_B });
  assert.equal(store.get(locationHashAtom), `route=${SPACE_B}`);
  const spaceBWs = store.get(paneWorkspaceAtom);
  assert.equal(spaceBWs.floats.length, 0);
  assert.equal(expectMainSub(spaceBWs).main, null);
  assert.equal(store.get(isMobileSidebarOpenAtom), true);

  store.set(
    locationHashAtom,
    `route=${SPACE_B}&t=c.${channelA.channelId}&t=c.${channelA.channelId}`,
  );
  const coldLayout = expectTiled(store.get(paneWorkspaceAtom));
  const col0Node = getColumnTopNode(coldLayout.columns[0]);
  const col1Node = getColumnTopNode(coldLayout.columns[1]!);
  assert.notEqual(col0Node.instanceId, col1Node.instanceId);
  assert.equal(Boolean(col0Node.isolated), false);
  assert.equal(col1Node.isolated, true);
});

test('SubPaneHistory supports step bounds, jump, forward truncation, back dedupe, clearHistory, and CLOSE_SUB', () => {
  let ws = runCommands(createEmptyWorkspace(), [
    { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: charElara, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: spaceSettings, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: settingsPane, canvas: desktopCanvas },
  ]);

  assert.equal(subHistoryCount(expectMainSub(ws).sub!), 3);
  assert.equal(subHistoryActiveIndex(expectMainSub(ws).sub!), 2);

  ws = reduceWorkspaceCommand(ws, { type: 'SUB_STEP', delta: 1 });
  assert.equal(subHistoryActiveIndex(expectMainSub(ws).sub!), 2);

  ws = reduceWorkspaceCommand(ws, { type: 'SUB_JUMP', index: 0 });
  assert.equal(subHistoryActiveIndex(expectMainSub(ws).sub!), 0);
  assert.deepEqual(expectMainSub(ws).sub?.current.data, charElara);
  ws = reduceWorkspaceCommand(ws, { type: 'SUB_STEP', delta: -1 });
  assert.equal(subHistoryActiveIndex(expectMainSub(ws).sub!), 0);

  // Opening a new pane while in the middle of history truncates forward stack.
  ws = reduceWorkspaceCommand(ws, { type: 'OPEN_PANE', pane: charBram, canvas: desktopCanvas });
  assert.deepEqual(subHistoryToItems(expectMainSub(ws).sub!), [charElara, charBram]);
  assert.equal(expectMainSub(ws).sub?.forward.length, 0);

  // Re-opening a pane already in back deduplicates it and moves it to current.
  ws = reduceWorkspaceCommand(ws, { type: 'OPEN_PANE', pane: settingsPane, canvas: desktopCanvas });
  ws = reduceWorkspaceCommand(ws, { type: 'OPEN_PANE', pane: charElara, canvas: desktopCanvas });
  assert.deepEqual(subHistoryToItems(expectMainSub(ws).sub!), [charBram, settingsPane, charElara]);

  ws = reduceWorkspaceCommand(ws, { type: 'SUB_CLEAR_HISTORY' });
  assert.equal(subHistoryCount(expectMainSub(ws).sub!), 1);
  assert.deepEqual(expectMainSub(ws).sub?.current.data, charElara);

  // Toggle closing current sub closes the secondary pane instead of resurrecting history.
  ws = runCommands(ws, [
    { type: 'OPEN_PANE', pane: charBram, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: charBram, interaction: 'toggle', canvas: desktopCanvas },
  ]);
  assert.equal(expectMainSub(ws).sub, null);
  assert.deepEqual(getFocusedSlot(ws), { kind: 'main' });

  // Floating current sub also closes the secondary pane instead of resurrecting history.
  ws = runCommands(ws, [
    { type: 'OPEN_PANE', pane: charElara, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: charBram, canvas: desktopCanvas },
    { type: 'FLOAT_FROM_SLOT', slot: { kind: 'sub' }, canvasSize: desktopCanvas },
  ]);
  assert.equal(expectMainSub(ws).sub, null);

  ws = runCommands(ws, [
    { type: 'OPEN_PANE', pane: charElara, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: settingsPane, canvas: desktopCanvas },
    { type: 'CLOSE_SUB' },
  ]);
  assert.equal(expectMainSub(ws).sub, null);
});

test('Tiled mode unfolds only active panes, collapses extra columns to pills on EXIT_TILED, supports UNDO_NOTICE, and exits cleanly when last column closes', () => {
  let ws = runCommands(createEmptyWorkspace(), [
    { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: charElara, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: settingsPane, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: charBram, canvas: desktopCanvas },
    { type: 'SUB_STEP', delta: -1 },
  ]);
  const mainId = getSplitTop(expectMainSub(ws).main)!.instanceId;
  const activeSubId = expectMainSub(ws).sub!.current.instanceId;

  // Entering tiled unfolds only main + sub.current (not sub history).
  ws = reduceWorkspaceCommand(ws, { type: 'ENTER_TILED' });
  assert.equal(expectTiled(ws).columns.length, 2);
  assert.equal(getColumnTopNode(expectTiled(ws).columns[0]).instanceId, mainId);
  assert.equal(getColumnTopNode(expectTiled(ws).columns[1]!).instanceId, activeSubId);

  ws = runCommands(ws, [
    { type: 'OPEN_PANE', pane: channelB, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: charElara, canvas: desktopCanvas },
  ]);
  const fourColLayout = expectTiled(ws);
  assert.equal(fourColLayout.columns.length, 4);

  ws = reduceWorkspaceCommand(ws, { type: 'EXIT_TILED', canvasSize: desktopCanvas });
  const folded = expectMainSub(ws);
  assert.deepEqual(getSplitTop(folded.main)?.data, channelA);
  assert.ok(folded.sub != null);
  assert.deepEqual(folded.sub.current.data, charElara);
  assert.equal(subHistoryCount(folded.sub), 1);
  assert.equal(ws.notice?.kind, 'folded-to-pills');
  assert.equal(ws.floats.length, 2);
  assert.ok(ws.floats.every((fp) => fp.presentation.kind === 'collapsed'));
  const restoredIds = new Set([
    getSplitTop(folded.main)!.instanceId,
    folded.sub.current.instanceId,
    ...ws.floats.map((fp) => fp.node.instanceId),
  ]);
  assert.ok(restoredIds.has(mainId));
  assert.ok(restoredIds.has(activeSubId));

  ws = reduceWorkspaceCommand(ws, { type: 'UNDO_NOTICE' });
  assert.equal(expectTiled(ws).columns.length, 4);
  assert.equal(ws.floats.length, 0);
  assert.equal(ws.notice, null);

  while (ws.layout.mode === 'tiled') {
    const colId = ws.layout.columns[0].id;
    ws = reduceWorkspaceCommand(ws, {
      type: 'CLOSE_SLOT',
      slot: { kind: 'column', columnId: colId, position: 'top' },
    });
  }
  assert.equal(expectMainSub(ws).main, null);
  assert.equal(expectMainSub(ws).sub, null);
});

test('Floating focus stack drops to next expanded float before docked layout focus, and focus-first toggle expands pills first', () => {
  let ws = runCommands(createEmptyWorkspace(), [
    { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas },
    {
      type: 'OPEN_PANE',
      pane: channelB,
      placement: 'new-column',
      canvas: desktopCanvas,
    },
    {
      type: 'OPEN_PANE',
      pane: charElara,
      placement: 'floating',
      canvas: desktopCanvas,
    },
    {
      type: 'OPEN_PANE',
      pane: charBram,
      placement: 'floating',
      canvas: desktopCanvas,
    },
  ]);

  const colBId = expectTiled(ws).columns[1]!.id;
  const elaraFloatId = ws.floats[0]!.id;
  const bramFloatId = ws.floats[1]!.id;
  assert.deepEqual(getFocusedSlot(ws), { kind: 'floating', floatId: bramFloatId });

  ws = reduceWorkspaceCommand(ws, {
    type: 'SET_FLOAT_COLLAPSED',
    floatId: bramFloatId,
    collapsed: true,
  });
  assert.deepEqual(getFocusedSlot(ws), { kind: 'floating', floatId: elaraFloatId });

  ws = reduceWorkspaceCommand(ws, {
    type: 'SET_FLOAT_COLLAPSED',
    floatId: elaraFloatId,
    collapsed: true,
  });
  assert.deepEqual(getFocusedSlot(ws), {
    kind: 'column',
    columnId: colBId,
    position: 'top',
  });

  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: charElara,
    interaction: 'toggle',
    canvas: desktopCanvas,
  });
  assert.deepEqual(getFocusedSlot(ws), { kind: 'floating', floatId: elaraFloatId });

  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: charElara,
    interaction: 'toggle',
    canvas: desktopCanvas,
  });
  assert.equal(ws.floats.length, 1);
  assert.deepEqual(getFocusedSlot(ws), {
    kind: 'column',
    columnId: colBId,
    position: 'top',
  });
});

test('Strict REPLACE_SLOT, expectedInstanceId CLOSE_SLOT, isPaneAtSlot, and CLOSE_MATCHING protect unrelated panes', () => {
  let ws = runCommands(createEmptyWorkspace(), [
    { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: spaceSettings, canvas: desktopCanvas },
  ]);
  const staleSubInstanceId = getPaneNodeAtSlot(ws, { kind: 'sub' })!.instanceId;
  assert.equal(isPaneAtSlot(ws, { kind: 'sub' }, spaceSettings), true);

  ws = runCommands(ws, [
    {
      type: 'FLOAT_FROM_SLOT',
      slot: { kind: 'sub' },
      canvasSize: desktopCanvas,
    },
    { type: 'OPEN_PANE', pane: charElara, canvas: desktopCanvas },
  ]);
  assert.equal(isPaneAtSlot(ws, { kind: 'sub' }, spaceSettings), false);

  const afterStaleClose = reduceWorkspaceCommand(ws, {
    type: 'CLOSE_SLOT',
    slot: { kind: 'sub' },
    expectedInstanceId: staleSubInstanceId,
  });
  assert.deepEqual(expectMainSub(afterStaleClose).sub?.current.data, charElara);

  const afterStaleReplace = reduceWorkspaceCommand(ws, {
    type: 'REPLACE_SLOT',
    slot: { kind: 'sub' },
    pane: channelB,
    expectedInstanceId: staleSubInstanceId,
  });
  assert.deepEqual(expectMainSub(afterStaleReplace).sub?.current.data, charElara);
  assert.deepEqual(getSplitTop(expectMainSub(afterStaleReplace).main)?.data, channelA);

  ws = reduceWorkspaceCommand(ws, { type: 'CLOSE_SUB' });
  ws = reduceWorkspaceCommand(ws, {
    type: 'REPLACE_SLOT',
    slot: { kind: 'sub' },
    pane: channelB,
  });
  assert.deepEqual(getSplitTop(expectMainSub(ws).main)?.data, channelA);

  let tiledWs = runCommands(createEmptyWorkspace(), [
    { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: channelB, placement: 'new-column', canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: channelC, placement: 'new-column', canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: settingsPane, placement: 'new-column', canvas: desktopCanvas },
  ]);
  const colCId = expectTiled(tiledWs).columns[2]!.id;
  const colSettingsId = expectTiled(tiledWs).columns[3]!.id;
  tiledWs = reduceWorkspaceCommand(tiledWs, {
    type: 'FOCUS_SLOT',
    slot: { kind: 'column', columnId: colCId, position: 'top' },
  });
  tiledWs = reduceWorkspaceCommand(tiledWs, {
    type: 'CLOSE_MATCHING',
    predicate: (p) => p.type === 'CHANNEL' && p.channelId === 'ch-c',
  });
  assert.deepEqual(getFocusedSlot(tiledWs), {
    kind: 'column',
    columnId: colSettingsId,
    position: 'top',
  });
});

test('Desktop split-below promotes bottom child to new column, clamps column/float geometry, and reorders splits', () => {
  let ws = runCommands(createEmptyWorkspace(), [
    { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas },
    {
      type: 'OPEN_PANE',
      pane: charElara,
      placement: 'split-below',
      sourceSlot: { kind: 'main' },
      canvas: desktopCanvas,
    },
  ]);
  const col0Id = expectTiled(ws).columns[0].id;
  assert.equal(expectTiled(ws).columns[0].body.kind, 'split');

  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: charBram,
    placement: 'split-below',
    sourceSlot: { kind: 'column', columnId: col0Id, position: 'bottom' },
    canvas: desktopCanvas,
  });
  const promoted = expectTiled(ws);
  assert.equal(promoted.columns.length, 2);
  assert.deepEqual(getColumnTopNode(promoted.columns[0]).data, channelA);
  assert.equal(promoted.columns[0].body.kind, 'single');
  assert.deepEqual(getColumnTopNode(promoted.columns[1]!).data, charElara);
  assert.deepEqual(getColumnBottomNode(promoted.columns[1]!)?.data, charBram);

  const col1Id = promoted.columns[1]!.id;
  ws = runCommands(ws, [
    { type: 'SET_COLUMN_WIDTH', columnId: col0Id, customWidth: 820 },
    { type: 'SET_COLUMN_WIDTH', columnId: col1Id, customWidth: 900 },
  ]);
  assert.equal(getTiledColumnWidth(expectTiled(ws).columns[0], 1400), 820);
  assert.equal(getTiledColumnWidth(expectTiled(ws).columns[1]!, 1400), 640);
  assert.equal(getTiledColumnWidth(expectTiled(ws).columns[0], 500), 484);

  ws = reduceWorkspaceCommand(ws, { type: 'DETACH_COLUMN_BOTTOM', columnId: col1Id });
  assert.equal(expectTiled(ws).columns.length, 3);
  const col2Id = expectTiled(ws).columns[2]!.id;
  ws = reduceWorkspaceCommand(ws, {
    type: 'REORDER_TILED',
    source: { columnId: col2Id, position: 'top' },
    dropTarget: { kind: 'split-below', targetColumnId: col0Id },
  });
  assert.equal(expectTiled(ws).columns.length, 2);
  assert.deepEqual(getColumnBottomNode(expectTiled(ws).columns[0])?.data, charBram);

  assert.deepEqual(clampFloatingPosition(920, 640, 380, 460, 800, 600), { x: 412, y: 132 });
});

test('Mobile single-active-sheet invariant, atomic DOCK_TO_SPLIT_BELOW, and display-mode listVisibleChannelIds', () => {
  const ws = runCommands(createEmptyWorkspace(), [
    { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: channelB, placement: 'new-column', canvas: desktopCanvas },
    {
      type: 'OPEN_PANE',
      pane: channelC,
      placement: { kind: 'floating', collapsed: true },
      canvas: desktopCanvas,
    },
  ]);

  assert.equal(listOpenPanes(ws).length, 3);
  assert.deepEqual(listVisibleChannelIds(ws, 'desktop'), ['ch-a', 'ch-b']);

  const mobileExited = reduceWorkspaceCommand(ws, {
    type: 'EXIT_TILED',
    canvasSize: mobileCanvas,
    isMobile: true,
  });
  assert.equal(expectMainSub(mobileExited).main?.kind, 'single');
  assert.equal(mobileExited.notice, null);
  assert.deepEqual(listVisibleChannelIds(mobileExited, 'mobile'), ['ch-b', 'ch-a']);

  let mobileWs = runCommands(createEmptyWorkspace(), [
    { type: 'OPEN_PANE', pane: channelA, canvas: mobileCanvas },
    {
      type: 'OPEN_PANE',
      pane: charElara,
      placement: { kind: 'floating', collapsed: true },
      canvas: mobileCanvas,
    },
  ]);
  const pillId = mobileWs.floats[0]!.id;
  mobileWs = runCommands(mobileWs, [
    { type: 'SNAP_MOBILE_PILL', floatId: pillId, snap: { side: 'left', y: 240 } },
    { type: 'SET_FLOAT_COLLAPSED', floatId: pillId, collapsed: false, isMobile: true },
    { type: 'OPEN_PANE', pane: charBram, canvas: mobileCanvas },
  ]);
  assert.deepEqual(mobileWs.floats[0]!.presentation, { kind: 'collapsed' });
  assert.deepEqual(mobileWs.floats[0]!.mobileSnap, { side: 'left', y: 240 });

  const bramId = expectMainSub(mobileWs).sub!.current.instanceId;
  mobileWs = reduceWorkspaceCommand(mobileWs, {
    type: 'DOCK_TO_SPLIT_BELOW',
    source: { kind: 'sub' },
  });
  assert.equal(expectMainSub(mobileWs).sub, null);
  assert.equal(getSplitBottom(expectMainSub(mobileWs).main)?.instanceId, bramId);
});

test('Channel-scoped vs pane-scoped compose drafts survive container migration and GC collapsed isolated pills', () => {
  const store = createStore();
  store.set(routeAtom, { type: 'SPACE', spaceId: SPACE_A });

  store.set(subPaneWidthAtom, 720);
  assert.equal(store.get(subPaneWidthAtom), 720);
  store.set(subPaneWidthAtom, 9999);
  assert.equal(store.get(subPaneWidthAtom), 4096);
  store.set(subPaneWidthAtom, 120);
  assert.equal(store.get(subPaneWidthAtom), 300);

  store.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: channelA,
    canvas: desktopCanvas,
  });
  assert.deepEqual(store.get(openChannelIdsAtom), ['ch-a']);
  const openChannelIdsRef = store.get(openChannelIdsAtom);

  store.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: charElara,
    canvas: desktopCanvas,
  });
  store.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: settingsPane,
    canvas: desktopCanvas,
  });
  assert.equal(store.get(openChannelIdsAtom), openChannelIdsRef);

  const channelOwnerNode = getSplitTop(expectMainSub(store.get(paneWorkspaceAtom)).main)!;
  assert.equal(channelOwnerNode.data.type, 'CHANNEL');
  assert.equal(Boolean(channelOwnerNode.isolated), false);
  const sharedKey = toComposeSessionKey(
    'ch-a',
    channelOwnerNode.instanceId,
    channelOwnerNode.isolated,
  );
  store.set(composeAtomFamily(sharedKey), {
    type: 'setSource',
    payload: { channelId: 'ch-a', source: 'shared channel draft' },
  });

  store.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: channelA,
    placement: { kind: 'new-column', duplicate: true },
    canvas: desktopCanvas,
  });
  const tiled = expectTiled(store.get(paneWorkspaceAtom));
  const col0Id = tiled.columns[0].id;
  const isolatedCol = tiled.columns.find(
    (c) =>
      getColumnTopNode(c).instanceId !== channelOwnerNode.instanceId &&
      getColumnTopNode(c).data.type === 'CHANNEL',
  )!;
  const isolatedNode = getColumnTopNode(isolatedCol);
  assert.equal(isolatedNode.data.type, 'CHANNEL');
  assert.equal(isolatedNode.isolated, true);
  const isolatedKey = toComposeSessionKey('ch-a', isolatedNode.instanceId, isolatedNode.isolated);
  store.set(composeAtomFamily(isolatedKey), {
    type: 'setSource',
    payload: { channelId: 'ch-a', source: 'isolated pane draft' },
  });
  assert.equal(store.get(composeAtomFamily(sharedKey)).source, 'shared channel draft');
  assert.equal(store.get(composeAtomFamily(isolatedKey)).source, 'isolated pane draft');

  store.set(paneWorkspaceAtom, { type: 'EXIT_TILED', canvasSize: desktopCanvas });
  const collapsedMain = getSplitTop(expectMainSub(store.get(paneWorkspaceAtom)).main)!;
  assert.equal(collapsedMain.instanceId, channelOwnerNode.instanceId);
  assert.equal(Boolean(collapsedMain.isolated), false);
  store.set(paneWorkspaceAtom, { type: 'UNDO_NOTICE' });
  assert.equal(store.get(composeAtomFamily(isolatedKey)).source, 'isolated pane draft');

  store.set(paneWorkspaceAtom, {
    type: 'CLOSE_SLOT',
    slot: { kind: 'column', columnId: col0Id, position: 'top' },
  });
  store.set(paneWorkspaceAtom, {
    type: 'FLOAT_FROM_SLOT',
    slot: { kind: 'column', columnId: isolatedCol.id, position: 'top' },
    canvasSize: desktopCanvas,
  });
  const floatedIsolated = store.get(paneWorkspaceAtom).floats[0]!;
  assert.equal(floatedIsolated.node.instanceId, isolatedNode.instanceId);
  assert.equal(floatedIsolated.node.data.type, 'CHANNEL');
  assert.equal(floatedIsolated.node.isolated, true);
  const remountedKey = toComposeSessionKey(
    'ch-a',
    floatedIsolated.node.instanceId,
    floatedIsolated.node.isolated,
  );
  assert.equal(store.get(composeAtomFamily(remountedKey)).source, 'isolated pane draft');

  store.set(paneWorkspaceAtom, {
    type: 'SET_FLOAT_COLLAPSED',
    floatId: floatedIsolated.id,
    collapsed: true,
  });
  store.set(paneWorkspaceAtom, {
    type: 'CLOSE_SLOT',
    slot: { kind: 'floating', floatId: floatedIsolated.id },
  });
  assert.equal(store.get(composeAtomFamily(isolatedKey)).source, '');
  assert.equal(store.get(composeAtomFamily(sharedKey)).source, 'shared channel draft');

  store.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: channelA,
    canvas: desktopCanvas,
  });
  const beforeDupHash = store.get(locationHashAtom);
  store.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: channelA,
    placement: { kind: 'new-column', duplicate: true },
    canvas: desktopCanvas,
  });
  const dupTiled = expectTiled(store.get(paneWorkspaceAtom));
  const dupNode = dupTiled.columns
    .map(getColumnTopNode)
    .find((n) => n.data.type === 'CHANNEL' && n.isolated)!;
  assert.equal(dupNode.data.type, 'CHANNEL');
  assert.equal(dupNode.isolated, true);
  const dupKey = toComposeSessionKey('ch-a', dupNode.instanceId, true);
  store.set(composeAtomFamily(dupKey), {
    type: 'setSource',
    payload: { channelId: 'ch-a', source: 'back-gc draft' },
  });
  store.set(locationHashAtom, beforeDupHash);
  store.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: charBram,
    canvas: desktopCanvas,
  });
  assert.equal(store.get(composeAtomFamily(dupKey)).source, '');
});

test('Layout notice clears on subsequent structural layout changes and main-sub split survives URL round-trip', () => {
  let ws = createEmptyWorkspace();
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: channelA,
    canvas: desktopCanvas,
  });
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: channelB,
    placement: 'new-column',
    canvas: desktopCanvas,
  });
  assert.equal(ws.notice?.kind, 'entered-tiled');

  ws = reduceWorkspaceCommand(ws, {
    type: 'SET_COLUMN_WIDTH',
    columnId: expectTiled(ws).columns[0].id,
    customWidth: 480,
  });
  assert.equal(ws.notice?.kind, 'entered-tiled');

  ws = reduceWorkspaceCommand(ws, { type: 'EXIT_TILED', canvasSize: desktopCanvas });
  assert.equal(ws.layout.mode, 'main-sub');
  assert.equal(ws.notice, null);

  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: charElara,
    canvas: desktopCanvas,
  });
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: settingsPane,
    placement: 'new-column',
    canvas: desktopCanvas,
  });
  ws = reduceWorkspaceCommand(ws, { type: 'EXIT_TILED', canvasSize: desktopCanvas });
  assert.equal(ws.notice?.kind, 'folded-to-pills');

  ws = reduceWorkspaceCommand(ws, {
    type: 'FLOAT_FROM_SLOT',
    slot: { kind: 'sub' },
    canvasSize: desktopCanvas,
  });
  assert.equal(ws.notice, null);

  let mobileSplitWs = createEmptyWorkspace();
  mobileSplitWs = reduceWorkspaceCommand(mobileSplitWs, {
    type: 'OPEN_PANE',
    pane: channelA,
    canvas: mobileCanvas,
  });
  mobileSplitWs = reduceWorkspaceCommand(mobileSplitWs, {
    type: 'OPEN_PANE',
    pane: charElara,
    placement: 'split-below',
    canvas: mobileCanvas,
  });
  const encoded = serializeUrlLayout(mobileSplitWs.layout);
  const restored = rehydrateWorkspaceFromUrl(encoded, null);
  assert.equal(getSplitTop(expectMainSub(restored).main)?.data.type, 'CHANNEL');
  assert.equal(getSplitBottom(expectMainSub(restored).main)?.data.type, 'CHARACTER');
});

test('Edge cases: CLOSE_MATCHING sub cursor, sub split without main, non-destructive vertical split, mobile tiled dedupe, and Back geometry preservation', () => {
  let ws = createEmptyWorkspace();
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: channelA,
    placement: 'sub',
    canvas: desktopCanvas,
  });
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: charElara,
    placement: 'sub',
    canvas: desktopCanvas,
  });
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: settingsPane,
    placement: 'sub',
    canvas: desktopCanvas,
  });
  ws = reduceWorkspaceCommand(ws, { type: 'SUB_STEP', delta: -1 });
  assert.equal(expectMainSub(ws).sub?.current.data.type, 'CHARACTER');

  ws = reduceWorkspaceCommand(ws, {
    type: 'CLOSE_MATCHING',
    predicate: (pane) => pane.type === 'CHANNEL' && pane.channelId === 'ch-a',
  });
  assert.equal(expectMainSub(ws).sub?.current.data.type, 'CHARACTER');

  let noMainSplitWs = createEmptyWorkspace();
  noMainSplitWs = reduceWorkspaceCommand(noMainSplitWs, {
    type: 'OPEN_PANE',
    pane: charElara,
    placement: 'sub',
    canvas: desktopCanvas,
  });
  noMainSplitWs = reduceWorkspaceCommand(noMainSplitWs, {
    type: 'OPEN_PANE',
    pane: channelA,
    placement: 'sub',
    canvas: desktopCanvas,
  });
  noMainSplitWs = reduceWorkspaceCommand(noMainSplitWs, {
    type: 'OPEN_PANE',
    pane: channelA,
    placement: { kind: 'split-below', duplicate: true },
    sourceSlot: { kind: 'sub' },
    canvas: desktopCanvas,
  });
  const noMainTiled = expectTiled(noMainSplitWs);
  assert.equal(noMainTiled.columns.length, 1);
  assert.equal(getColumnTopNode(noMainTiled.columns[0]).data.type, 'CHANNEL');
  assert.equal(getColumnBottomNode(noMainTiled.columns[0])?.data.type, 'CHANNEL');

  noMainSplitWs = reduceWorkspaceCommand(noMainSplitWs, {
    type: 'OPEN_PANE',
    pane: charBram,
    placement: { kind: 'split-below' },
    sourceSlot: { kind: 'column', columnId: noMainTiled.columns[0].id, position: 'top' },
    canvas: desktopCanvas,
  });
  const afterPreservedSplit = expectTiled(noMainSplitWs);
  assert.equal(afterPreservedSplit.columns.length, 2);
  assert.equal(getColumnBottomNode(afterPreservedSplit.columns[0])?.data.type, 'CHARACTER');
  assert.equal(getColumnTopNode(afterPreservedSplit.columns[1]!).data.type, 'CHANNEL');

  let mobileExitWs = runCommands(createEmptyWorkspace(), [
    { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: channelB, placement: 'new-column', canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: charElara, placement: 'floating', canvas: desktopCanvas },
  ]);
  mobileExitWs = reduceWorkspaceCommand(mobileExitWs, {
    type: 'EXIT_TILED',
    canvasSize: mobileCanvas,
    isMobile: true,
  });
  assert.equal(expectMainSub(mobileExitWs).main?.kind, 'single');
  assert.equal(mobileExitWs.notice, null);
  assert.equal(
    mobileExitWs.floats.every((fp) => fp.presentation.kind === 'collapsed'),
    true,
  );

  let geomWs = createEmptyWorkspace();
  geomWs = reduceWorkspaceCommand(geomWs, {
    type: 'OPEN_PANE',
    pane: channelA,
    canvas: desktopCanvas,
  });
  geomWs = reduceWorkspaceCommand(geomWs, {
    type: 'OPEN_PANE',
    pane: channelB,
    placement: 'new-column',
    canvas: desktopCanvas,
  });
  const firstColId = expectTiled(geomWs).columns[0].id;
  geomWs = reduceWorkspaceCommand(geomWs, {
    type: 'OPEN_PANE',
    pane: charElara,
    placement: { kind: 'split-below', ratio: 0.6 },
    sourceSlot: { kind: 'column', columnId: firstColId, position: 'top' },
    canvas: desktopCanvas,
  });
  geomWs = reduceWorkspaceCommand(geomWs, {
    type: 'SET_COLUMN_WIDTH',
    columnId: firstColId,
    customWidth: 610,
  });
  const geomUrl = serializeUrlLayout(geomWs.layout);
  const rehydrated = rehydrateWorkspaceFromUrl(geomUrl, geomWs);
  const rehydratedCol0 = expectTiled(rehydrated).columns[0];
  assert.equal(rehydratedCol0.id, firstColId);
  assert.equal(rehydratedCol0.customWidth, 610);
  assert.equal(rehydratedCol0.body.kind === 'split' ? rehydratedCol0.body.bottomRatio : null, 0.6);
  assert.equal(rehydrated.notice, null);

  const store = createStore();
  store.set(routeAtom, { type: 'SPACE', spaceId: SPACE_A });
  store.set(paneWorkspaceAtom, { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas });
  store.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: channelA,
    placement: { kind: 'new-column', duplicate: true },
    canvas: desktopCanvas,
  });
  const dupCol = expectTiled(store.get(paneWorkspaceAtom)).columns[1]!;
  const dupNode = getColumnTopNode(dupCol);
  assert.ok(dupNode.data.type === 'CHANNEL' && dupNode.isolated);
  const dupKey = toComposeSessionKey('ch-a', dupNode.instanceId, true);
  store.set(composeAtomFamily(dupKey), {
    type: 'setSource',
    payload: { channelId: 'ch-a', source: 'floated duplicate draft' },
  });
  store.set(paneWorkspaceAtom, {
    type: 'FLOAT_FROM_SLOT',
    slot: { kind: 'column', columnId: dupCol.id, position: 'top' },
    canvasSize: desktopCanvas,
  });
  const dupFloatId = store.get(paneWorkspaceAtom).floats[0]!.id;
  store.set(paneWorkspaceAtom, { type: 'DOCK_FLOAT', floatId: dupFloatId });
  assert.equal(expectTiled(store.get(paneWorkspaceAtom)).columns.length, 2);
  assert.equal(store.get(composeAtomFamily(dupKey)).source, 'floated duplicate draft');

  let displacedMobileWs = createEmptyWorkspace();
  displacedMobileWs = reduceWorkspaceCommand(displacedMobileWs, {
    type: 'OPEN_PANE',
    pane: channelA,
    canvas: mobileCanvas,
  });
  displacedMobileWs = reduceWorkspaceCommand(displacedMobileWs, {
    type: 'OPEN_PANE',
    pane: channelA,
    placement: { kind: 'split-below', duplicate: true },
    canvas: mobileCanvas,
  });
  const originalBottomId = getSplitBottom(expectMainSub(displacedMobileWs).main)!.instanceId;
  displacedMobileWs = reduceWorkspaceCommand(displacedMobileWs, {
    type: 'OPEN_PANE',
    pane: charElara,
    canvas: mobileCanvas,
  });
  displacedMobileWs = reduceWorkspaceCommand(displacedMobileWs, {
    type: 'DOCK_TO_SPLIT_BELOW',
    source: { kind: 'sub' },
  });
  assert.equal(getSplitBottom(expectMainSub(displacedMobileWs).main)?.data.type, 'CHARACTER');
  assert.equal(displacedMobileWs.floats.length, 1);
  assert.equal(displacedMobileWs.floats[0]!.node.instanceId, originalBottomId);
  assert.equal(displacedMobileWs.floats[0]!.presentation.kind, 'collapsed');
});

test('MOVE_SUB_TO_MAIN promotes active sub pane without pushing old main back to sub', () => {
  let ws = createEmptyWorkspace();
  ws = reduceWorkspaceCommand(ws, { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas });
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: channelB,
    placement: 'split-below',
    canvas: mobileCanvas,
  });
  ws = reduceWorkspaceCommand(ws, { type: 'OPEN_PANE', pane: charElara, canvas: desktopCanvas });
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: channelC,
    placement: 'sub',
    canvas: desktopCanvas,
  });

  ws = reduceWorkspaceCommand(ws, { type: 'MOVE_SUB_TO_MAIN' });
  const afterFirst = expectMainSub(ws);
  assert.deepEqual(getSplitTop(afterFirst.main)?.data, channelC);
  assert.deepEqual(getSplitBottom(afterFirst.main)?.data, channelB);
  assert.equal(afterFirst.sub, null);
  assert.deepEqual(afterFirst.focusedSlot, { kind: 'main' });

  let emptyMainWs = createEmptyWorkspace();
  emptyMainWs = reduceWorkspaceCommand(emptyMainWs, {
    type: 'OPEN_PANE',
    pane: charElara,
    canvas: desktopCanvas,
  });
  emptyMainWs = reduceWorkspaceCommand(emptyMainWs, { type: 'MOVE_SUB_TO_MAIN' });
  const promoted = expectMainSub(emptyMainWs);
  assert.deepEqual(getSplitTop(promoted.main)?.data, charElara);
  assert.equal(promoted.sub, null);
  assert.deepEqual(promoted.focusedSlot, { kind: 'main' });
});

test('floating window size scales with viewport and pane size spec', () => {
  const tallCanvas: WorkspaceCanvas = { isMobile: false, width: 1600, height: 1200 };
  assert.ok(getFloatingMaxWidth(tallCanvas.width) > 560);
  assert.ok(getFloatingMaxHeight(tallCanvas.height) > 680);

  let ws = createEmptyWorkspace();
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: channelA,
    placement: 'floating',
    canvas: tallCanvas,
  });
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: charElara,
    placement: 'floating',
    canvas: tallCanvas,
  });

  const channelFloat = ws.floats[0]!;
  const charFloat = ws.floats[1]!;
  assert.ok(channelFloat.rect.height > charFloat.rect.height);
  assert.ok(channelFloat.rect.height > 680);

  ws = reduceWorkspaceCommand(ws, {
    type: 'RESIZE_FLOAT',
    floatId: channelFloat.id,
    width: 960,
    height: 1050,
    canvasSize: tallCanvas,
  });
  assert.equal(ws.floats[0]!.rect.width, 960);
  assert.equal(ws.floats[0]!.rect.height, 1050);

  ws = reduceWorkspaceCommand(ws, {
    type: 'RESIZE_FLOAT',
    floatId: channelFloat.id,
    width: 5000,
    height: 5000,
    canvasSize: tallCanvas,
  });
  assert.equal(ws.floats[0]!.rect.width, getFloatingMaxWidth(tallCanvas.width));
  assert.equal(ws.floats[0]!.rect.height, getFloatingMaxHeight(tallCanvas.height));
});

test('viewport-relative sub-pane and unbounded tiled column widths scale beyond legacy caps', () => {
  assert.ok(getSubPaneMaxWidth(1400, false) > 560);
  assert.equal(getSubPaneMaxWidth(1400, false), Math.round(1400 * 0.65));
  assert.equal(getSubPaneMaxWidth(700, false), 700 - 320);
  assert.equal(getSubPaneMaxWidth(500, true), 500 - 48);

  const wideCanvas = 1600;
  let ws = createEmptyWorkspace();
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: channelA,
    canvas: { isMobile: false, width: wideCanvas, height: 900 },
  });
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: charElara,
    placement: 'new-column',
    canvas: { isMobile: false, width: wideCanvas, height: 900 },
  });
  const tiled = expectTiled(ws);
  const channelCol = { ...tiled.columns[0], customWidth: 1200 };
  const charCol = { ...tiled.columns[1]!, customWidth: 1200 };

  assert.equal(getTiledColumnMaxWidth(channelCol, wideCanvas), wideCanvas - 16);
  assert.equal(getTiledColumnWidth(channelCol, wideCanvas), 1200);
  assert.equal(getTiledColumnMaxWidth(charCol, wideCanvas), 640);
  assert.equal(getTiledColumnWidth(charCol, wideCanvas), 640);

  assert.equal(canDuplicatePane(channelA), true);
  assert.equal(canDuplicatePane(charElara), false);
});

test('MOVE_MAIN_TO_SUB demotes main top into sub history and promotes main-bottom when split', () => {
  let ws = createEmptyWorkspace();
  ws = reduceWorkspaceCommand(ws, { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas });
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: channelB,
    placement: 'split-below',
    canvas: mobileCanvas,
  });

  ws = reduceWorkspaceCommand(ws, { type: 'MOVE_MAIN_TO_SUB' });
  const afterFirst = expectMainSub(ws);
  assert.deepEqual(getSplitTop(afterFirst.main)?.data, channelB);
  assert.equal(getSplitBottom(afterFirst.main), null);
  assert.deepEqual(afterFirst.sub?.current.data, channelA);
  assert.deepEqual(afterFirst.focusedSlot, { kind: 'sub' });

  ws = reduceWorkspaceCommand(ws, { type: 'MOVE_MAIN_TO_SUB' });
  const afterSecond = expectMainSub(ws);
  assert.equal(afterSecond.main, null);
  assert.deepEqual(afterSecond.sub?.current.data, channelB);
  assert.equal(subHistoryCount(afterSecond.sub), 2);
  assert.deepEqual(afterSecond.focusedSlot, { kind: 'sub' });
});

test('in-pane toggle button closes target column in tiled mode even after mousedown focuses source pane', () => {
  let ws = createEmptyWorkspace();
  ws = reduceWorkspaceCommand(ws, { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas });
  ws = reduceWorkspaceCommand(ws, { type: 'ENTER_TILED' });
  const channelSlot = {
    kind: 'column' as const,
    columnId: expectTiled(ws).columns[0].id,
    position: 'top' as const,
  };
  const channelSettings = { type: 'CHANNEL_SETTINGS' as const, channelId: 'ch-a' };

  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: channelSettings,
    interaction: 'toggle',
    sourceSlot: channelSlot,
    canvas: desktopCanvas,
  });
  assert.equal(expectTiled(ws).columns.length, 2);

  // Simulate PaneBox onMouseDown focusing the source channel pane before button onClick fires.
  ws = reduceWorkspaceCommand(ws, { type: 'FOCUS_SLOT', slot: channelSlot });
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: channelSettings,
    interaction: 'toggle',
    sourceSlot: channelSlot,
    canvas: desktopCanvas,
  });
  assert.equal(expectTiled(ws).columns.length, 1);
  assert.deepEqual(getColumnTopNode(expectTiled(ws).columns[0]).data, channelA);
});

test('DOCK_FLOAT_TO_MAIN and TILED_KEEP_ONLY_COLUMN update workspace cleanly', () => {
  let ws = createEmptyWorkspace();
  ws = reduceWorkspaceCommand(ws, { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas });
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: charElara,
    placement: 'floating',
    canvas: desktopCanvas,
  });
  const floatId = ws.floats[0]!.id;

  ws = reduceWorkspaceCommand(ws, { type: 'DOCK_FLOAT_TO_MAIN', floatId });
  assert.equal(ws.floats.length, 0);
  const ms = expectMainSub(ws);
  assert.deepEqual(getSplitTop(ms.main)?.data, charElara);
  assert.deepEqual(ms.focusedSlot, { kind: 'main' });

  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: channelA,
    placement: 'new-column',
    canvas: desktopCanvas,
  });
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: channelB,
    placement: 'new-column',
    canvas: desktopCanvas,
  });
  const keepColId = expectTiled(ws).columns[1]!.id;
  ws = reduceWorkspaceCommand(ws, { type: 'TILED_KEEP_ONLY_COLUMN', columnId: keepColId });
  const remaining = expectTiled(ws);
  assert.equal(remaining.columns.length, 1);
  assert.equal(remaining.columns[0].id, keepColId);
  assert.deepEqual(getColumnTopNode(remaining.columns[0]).data, channelA);
});

test('EXIT_TILED keeps separate pills for duplicate channel copies, clears Undo on float changes, and single-axis RESIZE_FLOAT preserves the other dimension', () => {
  let ws = runCommands(createEmptyWorkspace(), [
    { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: charElara, placement: 'floating', canvas: desktopCanvas },
    {
      type: 'OPEN_PANE',
      pane: channelA,
      placement: { kind: 'new-column', duplicate: true },
      canvas: desktopCanvas,
    },
    {
      type: 'OPEN_PANE',
      pane: channelA,
      placement: { kind: 'new-column', duplicate: true },
      canvas: desktopCanvas,
    },
    { type: 'OPEN_PANE', pane: settingsPane, placement: 'new-column', canvas: desktopCanvas },
  ]);
  const existingFloatId = ws.floats[0]!.id;

  // 4 tiled columns (canonical channelA + 2 duplicate channelA + settingsPane):
  // EXIT_TILED keeps channelA in main and settingsPane in sub, folding both duplicates into separate pills.
  ws = reduceWorkspaceCommand(ws, { type: 'EXIT_TILED', canvasSize: desktopCanvas });
  assert.equal(ws.notice?.kind, 'folded-to-pills');
  if (ws.notice?.kind === 'folded-to-pills') {
    assert.equal(ws.notice.foldedCount, 2);
  }
  const channelPills = ws.floats.filter(
    (fp) => fp.presentation.kind === 'collapsed' && fp.node.data.type === 'CHANNEL',
  );
  assert.equal(channelPills.length, 2);
  assert.notEqual(channelPills[0]!.node.instanceId, channelPills[1]!.node.instanceId);

  // Closing an unrelated existing float clears the folded-to-pills notice so Undo cannot resurrect it.
  ws = reduceWorkspaceCommand(ws, {
    type: 'CLOSE_SLOT',
    slot: { kind: 'floating', floatId: existingFloatId },
  });
  assert.equal(ws.notice, null);

  // Single-axis RESIZE_FLOAT updates only the dragged axis, preserving the saved other dimension.
  const targetFloatId = channelPills[0]!.id;
  ws = reduceWorkspaceCommand(ws, {
    type: 'RESIZE_FLOAT',
    floatId: targetFloatId,
    width: 600,
    height: 700,
    canvasSize: { width: 1400, height: 1000 },
  });
  ws = reduceWorkspaceCommand(ws, {
    type: 'RESIZE_FLOAT',
    floatId: targetFloatId,
    width: 480,
    canvasSize: { width: 1400, height: 500 },
  });
  const resized = ws.floats.find((fp) => fp.id === targetFloatId)!;
  assert.equal(resized.rect.width, 480);
  assert.equal(resized.rect.height, 700);
});

test('opening a pane in main dismisses a sub pane that covers it, but keeps one beside it', () => {
  const narrowCanvas: WorkspaceCanvas = { isMobile: false, width: 600, height: 800 };
  const openChannelOverSub = (
    canvas: WorkspaceCanvas,
    channel: ChannelPane,
    subPane: PaneData = charElara,
  ): MainSubLayout =>
    expectMainSub(
      runCommands(createEmptyWorkspace(), [
        { type: 'OPEN_PANE', pane: channelA, canvas },
        { type: 'OPEN_PANE', pane: subPane, placement: 'sub', canvas },
        { type: 'OPEN_PANE', pane: channel, canvas },
      ]),
    );

  for (const canvas of [narrowCanvas, mobileCanvas]) {
    // Choosing the channel already behind the sub pane reveals it too.
    for (const channel of [channelA, channelB]) {
      const layout = openChannelOverSub(canvas, channel);
      assert.deepEqual(getSplitTop(layout.main)?.data, channel);
      assert.equal(layout.sub, null);
      assert.deepEqual(layout.focusedSlot, { kind: 'main' });
    }

    // A channel already shown in the sub pane is focused there.
    const shownInSub = openChannelOverSub(canvas, channelB, channelB);
    assert.deepEqual(getSplitTop(shownInSub.main)?.data, channelA);
    assert.deepEqual(shownInSub.sub?.current.data, channelB);
    assert.deepEqual(shownInSub.focusedSlot, { kind: 'sub' });
  }

  const wide = openChannelOverSub(desktopCanvas, channelB);
  assert.deepEqual(getSplitTop(wide.main)?.data, channelB);
  assert.deepEqual(wide.sub?.current.data, charElara);
});

test('canvas-role panes float in wide main-sub, fall back to sub when narrow or mobile, stay docked if already docked, and open as columns in tiled mode', () => {
  const gridMapsPane: PaneData = { type: 'GRID_MAPS', spaceId: 'sp-1' };
  const gridMapPane: PaneData = {
    type: 'GRID_MAP',
    spaceId: 'sp-1',
    documentId: 'map-1',
  };
  const narrowDesktopCanvas = { isMobile: false, width: 800, height: 800 };

  // Wide desktop main-sub: opens as a floating window, keeping GRID_MAPS in sub.
  let ws = runCommands(createEmptyWorkspace(), [
    { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: gridMapsPane, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: gridMapPane, placement: 'auto', canvas: desktopCanvas },
  ]);
  assert.equal(ws.layout.mode, 'main-sub');
  assert.equal(ws.layout.sub?.current.data.type, 'GRID_MAPS');
  assert.equal(ws.floats.length, 1);
  assert.equal(ws.floats[0]!.node.data.type, 'GRID_MAP');
  assert.equal(ws.focusedLayer, 'floating');

  // Toggling from the sub pane closes the front floating map.
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: gridMapPane,
    placement: 'auto',
    interaction: 'toggle',
    sourceSlot: { kind: 'sub' },
    canvas: desktopCanvas,
  });
  assert.equal(ws.floats.length, 0);

  // Narrow desktop main-sub: falls back to sub instead of floating.
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: gridMapPane,
    placement: 'auto',
    canvas: narrowDesktopCanvas,
  });
  assert.equal(ws.layout.mode, 'main-sub');
  assert.equal(ws.layout.sub?.current.data.type, 'GRID_MAP');
  assert.equal(ws.floats.length, 0);

  // If already docked in sub when viewport widens, auto keeps it docked instead of extracting to float.
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: gridMapPane,
    placement: 'auto',
    canvas: desktopCanvas,
  });
  assert.equal(ws.layout.mode, 'main-sub');
  assert.equal(ws.layout.sub?.current.data.type, 'GRID_MAP');
  assert.equal(ws.floats.length, 0);

  // Mobile main-sub: falls back to sub.
  const mobileWs = runCommands(createEmptyWorkspace(), [
    { type: 'OPEN_PANE', pane: channelA, canvas: mobileCanvas },
    { type: 'OPEN_PANE', pane: gridMapPane, placement: 'auto', canvas: mobileCanvas },
  ]);
  assert.equal(mobileWs.layout.mode, 'main-sub');
  assert.equal(mobileWs.layout.sub?.current.data.type, 'GRID_MAP');
  assert.equal(mobileWs.floats.length, 0);

  // Tiled mode on wide desktop: opens as a tiled column, not a floating window.
  let tiledWs = runCommands(createEmptyWorkspace(), [
    { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas },
    { type: 'ENTER_TILED' },
    { type: 'OPEN_PANE', pane: gridMapPane, placement: 'auto', canvas: desktopCanvas },
  ]);
  assert.equal(tiledWs.layout.mode, 'tiled');
  assert.equal(tiledWs.floats.length, 0);
  assert.equal(tiledWs.layout.columns.length, 2);
  assert.equal(
    tiledWs.layout.columns.some(
      (c) => c.body.kind === 'single' && c.body.pane.data.type === 'GRID_MAP',
    ),
    true,
  );

  // Exiting tiled mode still treats canvas role as sub-affinity when picking main vs sub.
  tiledWs = reduceWorkspaceCommand(tiledWs, { type: 'EXIT_TILED', canvasSize: desktopCanvas });
  assert.equal(tiledWs.layout.mode, 'main-sub');
  assert.equal(
    tiledWs.layout.main?.kind === 'single' && tiledWs.layout.main.pane.data.type,
    'CHANNEL',
  );
  assert.equal(tiledWs.layout.sub?.current.data.type, 'GRID_MAP');
});

test('EXIT_TILED preserves both isolated copies when canonical copy is closed, and mobile split-below preserves displaced bottom pane as a pill', () => {
  // 1. Open channelA, duplicate twice, close canonical copy, then EXIT_TILED.
  let ws = runCommands(createEmptyWorkspace(), [
    { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas },
    {
      type: 'OPEN_PANE',
      pane: channelA,
      placement: { kind: 'new-column', duplicate: true },
      canvas: desktopCanvas,
    },
    {
      type: 'OPEN_PANE',
      pane: channelA,
      placement: { kind: 'new-column', duplicate: true },
      canvas: desktopCanvas,
    },
  ]);
  const canonicalCol = expectTiled(ws).columns[0];
  ws = reduceWorkspaceCommand(ws, {
    type: 'CLOSE_SLOT',
    slot: { kind: 'column', columnId: canonicalCol.id, position: 'top' },
  });
  const remainingIds = expectTiled(ws).columns.map((c) => getColumnTopNode(c).instanceId);
  assert.equal(remainingIds.length, 2);

  ws = reduceWorkspaceCommand(ws, { type: 'EXIT_TILED', canvasSize: desktopCanvas });
  const mainId = getSplitTop(expectMainSub(ws).main)!.instanceId;
  assert.equal(expectMainSub(ws).sub, null);
  assert.equal(ws.floats.length, 1);
  assert.equal(ws.floats[0]!.presentation.kind, 'collapsed');
  assert.notEqual(ws.floats[0]!.node.instanceId, mainId);
  assert.deepEqual(new Set([mainId, ws.floats[0]!.node.instanceId]), new Set(remainingIds));
  assert.equal(ws.notice?.kind, 'folded-to-pills');

  // 2. Mobile vertical split preserves an occupied different lower pane as a collapsed pill.
  let mobileWs = runCommands(createEmptyWorkspace(), [
    { type: 'OPEN_PANE', pane: channelA, canvas: mobileCanvas },
    {
      type: 'OPEN_PANE',
      pane: channelB,
      placement: 'split-below',
      sourceSlot: { kind: 'main' },
      canvas: mobileCanvas,
    },
  ]);
  const displacedBottomId = getSplitBottom(expectMainSub(mobileWs).main)!.instanceId;

  mobileWs = reduceWorkspaceCommand(mobileWs, {
    type: 'OPEN_PANE',
    pane: channelA,
    placement: { kind: 'split-below', duplicate: true },
    interaction: 'toggle',
    sourceSlot: { kind: 'main' },
    canvas: mobileCanvas,
  });
  assert.equal(mobileWs.floats.length, 1);
  assert.equal(mobileWs.floats[0]!.presentation.kind, 'collapsed');
  assert.equal(mobileWs.floats[0]!.node.instanceId, displacedBottomId);
});

test('Mobile auto EXIT_TILED keeps the tiled URL hash untouched so history and reloads stay intact', () => {
  const store = createStore();
  store.set(routeAtom, { type: 'SPACE', spaceId: SPACE_A });
  store.set(paneWorkspaceAtom, { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas });
  store.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: channelB,
    placement: 'new-column',
    canvas: desktopCanvas,
  });
  store.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: settingsPane,
    placement: 'new-column',
    canvas: desktopCanvas,
  });

  const tiledHash = store.get(locationHashAtom);
  assert.equal(expectTiled(store.get(paneWorkspaceAtom)).columns.length, 3);

  // Simulate loading the tiled URL directly on a phone (fresh store, no prior memory).
  const mobileStore = createStore();
  mobileStore.set(locationHashAtom, tiledHash);
  assert.equal(expectTiled(mobileStore.get(paneWorkspaceAtom)).columns.length, 3);

  let hashWriteCount = 0;
  const unsub = mobileStore.sub(locationHashAtom, () => {
    hashWriteCount += 1;
  });
  mobileStore.set(paneWorkspaceAtom, {
    type: 'EXIT_TILED',
    canvasSize: mobileCanvas,
    isMobile: true,
  });
  unsub();

  assert.equal(hashWriteCount, 0);
  assert.equal(mobileStore.get(locationHashAtom), tiledHash);
  const folded = mobileStore.get(paneWorkspaceAtom);
  assert.equal(folded.layout.mode, 'main-sub');
  assert.equal(folded.floats.length, 1);
  assert.equal(folded.floats[0]!.presentation.kind, 'collapsed');
  assert.equal(folded.notice, null);

  // Reloading from the preserved hash still rehydrates all 3 tiled panes.
  const reloadedStore = createStore();
  reloadedStore.set(locationHashAtom, mobileStore.get(locationHashAtom));
  assert.equal(expectTiled(reloadedStore.get(paneWorkspaceAtom)).columns.length, 3);

  // Subsequent user layout edits on mobile do sync the new main-sub layout to the URL.
  mobileStore.set(paneWorkspaceAtom, { type: 'CLOSE_SLOT', slot: { kind: 'sub' } });
  assert.notEqual(mobileStore.get(locationHashAtom), tiledHash);
  assert.equal(expectMainSub(mobileStore.get(paneWorkspaceAtom)).sub, null);
});

test('EXIT_TILED preserves the focused column vertical split and focus position', () => {
  let ws = runCommands(createEmptyWorkspace(), [
    { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas },
    {
      type: 'OPEN_PANE',
      pane: charElara,
      placement: 'split-below',
      sourceSlot: { kind: 'main' },
      canvas: desktopCanvas,
    },
    {
      type: 'OPEN_PANE',
      pane: settingsPane,
      placement: 'new-column',
      canvas: desktopCanvas,
    },
    {
      type: 'OPEN_PANE',
      pane: channelB,
      placement: 'new-column',
      canvas: desktopCanvas,
    },
  ]);

  const tiled = expectTiled(ws);
  const splitCol = tiled.columns[0];
  assert.equal(splitCol.body.kind, 'split');

  // Focus the bottom pane of the split column, then fold (e.g. mobile EXIT_TILED).
  ws = reduceWorkspaceCommand(ws, {
    type: 'FOCUS_SLOT',
    slot: { kind: 'column', columnId: splitCol.id, position: 'bottom' },
  });
  ws = reduceWorkspaceCommand(ws, {
    type: 'EXIT_TILED',
    canvasSize: mobileCanvas,
    isMobile: true,
  });

  const mainSub = expectMainSub(ws);
  assert.equal(mainSub.main?.kind, 'split');
  assert.equal(getSplitTop(mainSub.main)?.data.type, 'CHANNEL');
  assert.equal(getSplitBottom(mainSub.main)?.data.type, 'CHARACTER');
  assert.deepEqual(mainSub.focusedSlot, { kind: 'main-bottom' });
  assert.equal(mainSub.sub?.current.data.type, 'SETTINGS');
  assert.equal(ws.floats.length, 1);
  assert.equal(ws.floats[0]!.node.data.type, 'CHANNEL');
  assert.equal(ws.floats[0]!.presentation.kind, 'collapsed');
});

test('modal-role panes open in modal slot, support toggle/replace/downgrade/CLOSE_MATCHING, and preserve underlying focus', () => {
  let ws = runCommands(createEmptyWorkspace(), [
    { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas },
    { type: 'OPEN_PANE', pane: charElara, placement: 'floating', canvas: desktopCanvas },
  ]);
  const floatId = ws.floats[0]!.id;
  assert.deepEqual(getFocusedSlot(ws), { kind: 'floating', floatId });

  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: { type: 'LOGIN' },
    canvas: desktopCanvas,
  });
  assert.equal(ws.modal?.data.type, 'LOGIN');
  assert.deepEqual(getFocusedSlot(ws), { kind: 'modal' });
  assert.equal(
    listOpenPanes(ws).some((p) => p.type === 'LOGIN'),
    true,
  );

  ws = reduceWorkspaceCommand(ws, {
    type: 'REPLACE_SLOT',
    slot: { kind: 'modal' },
    pane: { type: 'SIGN_UP' },
    expectedInstanceId: ws.modal.instanceId,
  });
  assert.equal(ws.modal?.data.type, 'SIGN_UP');
  ws = reduceWorkspaceCommand(ws, {
    type: 'REPLACE_SLOT',
    slot: { kind: 'modal' },
    pane: { type: 'RESET_PASSWORD' },
  });
  assert.equal(ws.modal?.data.type, 'RESET_PASSWORD');

  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: { type: 'RESET_PASSWORD' },
    interaction: 'toggle',
    canvas: desktopCanvas,
  });
  assert.equal(ws.modal, null);
  assert.deepEqual(getFocusedSlot(ws), { kind: 'floating', floatId });

  const createChannelPane: PaneData = { type: 'CREATE_CHANNEL', spaceId: SPACE_A };
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: createChannelPane,
    canvas: desktopCanvas,
  });
  const modalCreateId = ws.modal!.instanceId;
  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: createChannelPane,
    placement: 'sub',
    canvas: desktopCanvas,
  });
  assert.equal(ws.modal, null);
  assert.equal(expectMainSub(ws).sub?.current.instanceId, modalCreateId);

  ws = reduceWorkspaceCommand(ws, {
    type: 'OPEN_PANE',
    pane: { type: 'DELETE_CHANNEL', channelId: channelA.channelId },
    canvas: desktopCanvas,
  });
  assert.equal(ws.modal?.data.type, 'DELETE_CHANNEL');
  ws = reduceWorkspaceCommand(ws, {
    type: 'CLOSE_MATCHING',
    predicate: (p) => 'channelId' in p && p.channelId === channelA.channelId,
  });
  assert.equal(ws.modal, null);
  assert.equal(expectMainSub(ws).main, null);
  assert.equal(expectMainSub(ws).sub?.current.data.type, 'CREATE_CHANNEL');
});

test('dialog-role panes fall back to sub on mobile while alert-role panes stay modal, stay out of URL hash, and clear on URL rehydrate', () => {
  const mobileDialogWs = reduceWorkspaceCommand(createEmptyWorkspace(), {
    type: 'OPEN_PANE',
    pane: { type: 'LOGIN' },
    canvas: mobileCanvas,
  });
  assert.equal(mobileDialogWs.modal, null);
  assert.equal(expectMainSub(mobileDialogWs).sub?.current.data.type, 'LOGIN');

  const store = createStore();
  store.set(routeAtom, { type: 'SPACE', spaceId: SPACE_A });

  assert.equal(store.get(isMobileSidebarOpenAtom), true);
  const initialHash = store.get(locationHashAtom);

  let hashWrites = 0;
  const unsub = store.sub(locationHashAtom, () => {
    hashWrites += 1;
  });
  store.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: { type: 'DELETE_SPACE', spaceId: SPACE_A },
    canvas: mobileCanvas,
  });
  unsub();

  assert.equal(hashWrites, 0);
  assert.equal(store.get(locationHashAtom), initialHash);
  assert.equal(store.get(paneWorkspaceAtom).modal?.data.type, 'DELETE_SPACE');
  assert.equal(store.get(isMobileSidebarOpenAtom), false);

  const rehydrated = rehydrateWorkspaceFromUrl(
    serializeUrlLayout(createEmptyWorkspace().layout),
    store.get(paneWorkspaceAtom),
  );
  assert.equal(rehydrated.modal, null);

  const desktopStore = createStore();
  desktopStore.set(routeAtom, { type: 'SPACE', spaceId: SPACE_A });
  const beforeSettingsHash = desktopStore.get(locationHashAtom);
  desktopStore.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: settingsPane,
    canvas: desktopCanvas,
  });
  const withSettingsHash = desktopStore.get(locationHashAtom);
  assert.notEqual(withSettingsHash, beforeSettingsHash);

  desktopStore.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: { type: 'LOGIN' },
    canvas: desktopCanvas,
  });
  assert.equal(desktopStore.get(paneWorkspaceAtom).modal?.data.type, 'LOGIN');

  desktopStore.set(locationHashAtom, beforeSettingsHash);
  assert.equal(desktopStore.get(paneWorkspaceAtom).modal, null);
  desktopStore.set(locationHashAtom, withSettingsHash);
  assert.equal(desktopStore.get(paneWorkspaceAtom).modal, null);
  assert.equal(
    expectMainSub(desktopStore.get(paneWorkspaceAtom)).sub?.current.data.type,
    'SETTINGS',
  );
});

test('fromAutoFold pills update the saved URL when closed and are dropped on browser Back while keeping user floats', () => {
  const desktopStore = createStore();
  desktopStore.set(routeAtom, { type: 'SPACE', spaceId: SPACE_A });
  desktopStore.set(paneWorkspaceAtom, { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas });
  desktopStore.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: settingsPane,
    placement: 'new-column',
    canvas: desktopCanvas,
  });
  const twoColHash = desktopStore.get(locationHashAtom);

  desktopStore.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: channelB,
    placement: 'new-column',
    canvas: desktopCanvas,
  });
  desktopStore.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: charElara,
    placement: 'new-column',
    canvas: desktopCanvas,
  });
  const fourColHash = desktopStore.get(locationHashAtom);

  const mobileStore = createStore();
  mobileStore.set(locationHashAtom, fourColHash);
  mobileStore.set(paneWorkspaceAtom, {
    type: 'EXIT_TILED',
    canvasSize: mobileCanvas,
    isMobile: true,
  });
  const folded = mobileStore.get(paneWorkspaceAtom);
  assert.equal(folded.floats.length, 2);
  assert.equal(
    folded.floats.every((fp) => fp.fromAutoFold === true),
    true,
  );

  const closedPill = folded.floats[0]!;
  const keptPill = folded.floats[1]!;
  mobileStore.set(paneWorkspaceAtom, {
    type: 'CLOSE_SLOT',
    slot: { kind: 'floating', floatId: closedPill.id },
  });
  const updatedHash = mobileStore.get(locationHashAtom);
  assert.notEqual(updatedHash, fourColHash);

  const reloadedStore = createStore();
  reloadedStore.set(locationHashAtom, updatedHash);
  const reloadedPanes = listOpenPanes(reloadedStore.get(paneWorkspaceAtom));
  assert.equal(
    reloadedPanes.some((p) => JSON.stringify(p) === JSON.stringify(closedPill.node.data)),
    false,
  );
  assert.equal(
    reloadedPanes.some((p) => JSON.stringify(p) === JSON.stringify(keptPill.node.data)),
    true,
  );

  mobileStore.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: { type: 'HELP' },
    placement: 'floating',
    canvas: mobileCanvas,
  });
  assert.equal(mobileStore.get(paneWorkspaceAtom).floats.length, 2);

  mobileStore.set(locationHashAtom, twoColHash);
  const afterBack = mobileStore.get(paneWorkspaceAtom);
  assert.equal(afterBack.floats.length, 1);
  assert.equal(afterBack.floats[0]!.node.data.type, 'HELP');
  assert.equal(afterBack.floats[0]!.fromAutoFold, undefined);

  // Replacing a fromAutoFold pill updates the saved URL with the replacement and removes it on close.
  const replaceStore = createStore();
  replaceStore.set(locationHashAtom, fourColHash);
  replaceStore.set(paneWorkspaceAtom, {
    type: 'EXIT_TILED',
    canvasSize: mobileCanvas,
    isMobile: true,
  });
  const targetPill = replaceStore.get(paneWorkspaceAtom).floats[0]!;
  replaceStore.set(paneWorkspaceAtom, {
    type: 'REPLACE_SLOT',
    slot: { kind: 'floating', floatId: targetPill.id },
    pane: { type: 'HELP' },
  });
  const replacedReload = createStore();
  replacedReload.set(locationHashAtom, replaceStore.get(locationHashAtom));
  const replacedPanes = listOpenPanes(replacedReload.get(paneWorkspaceAtom));
  assert.equal(
    replacedPanes.some((p) => p.type === 'HELP'),
    true,
  );
  assert.equal(
    replacedPanes.some((p) => JSON.stringify(p) === JSON.stringify(targetPill.node.data)),
    false,
  );

  replaceStore.set(paneWorkspaceAtom, {
    type: 'CLOSE_SLOT',
    slot: { kind: 'floating', floatId: targetPill.id },
  });
  const closedAfterReplace = createStore();
  closedAfterReplace.set(locationHashAtom, replaceStore.get(locationHashAtom));
  assert.equal(
    listOpenPanes(closedAfterReplace.get(paneWorkspaceAtom)).some((p) => p.type === 'HELP'),
    false,
  );
});

test('compact URL codec round-trips every pane type, omits route spaceId, avoids percent-encoding, and supports legacy #panes= links', () => {
  const allPanes: PaneData[] = [
    { type: 'SPACE', spaceId: SPACE_A },
    { type: 'CHANNEL', channelId: 'ch-1' },
    { type: 'CHARACTER', spaceId: SPACE_A, characterId: 'char-1' },
    { type: 'CHARACTERS', spaceId: SPACE_A },
    { type: 'NOTES', spaceId: SPACE_A },
    { type: 'NOTE_SANDBOX', spaceId: SPACE_A },
    { type: 'NOTE', spaceId: SPACE_A, documentId: 'document-1' },
    { type: 'GRID_MAPS', spaceId: SPACE_A },
    { type: 'DICE_PRESETS', spaceId: SPACE_A },
    { type: 'GRID_MAP_SANDBOX', spaceId: SPACE_A },
    { type: 'GRID_MAP', spaceId: SPACE_A, documentId: 'map-1' },
    { type: 'SPACE_MEMBERS', spaceId: SPACE_A },
    { type: 'SPACE_SETTINGS', spaceId: SPACE_A },
    { type: 'CREATE_CHANNEL', spaceId: SPACE_A },
    { type: 'CHANNEL_SETTINGS', channelId: 'ch-1' },
    { type: 'CHANNEL_TOPIC', channelId: 'ch-1' },
    { type: 'CHANNEL_EXPORT', channelId: 'ch-1' },
    { type: 'DELETE_CHANNEL', channelId: 'ch-1' },
    { type: 'DELETE_SPACE', spaceId: SPACE_A },
    { type: 'PROFILE', userId: 'user-1' },
    { type: 'SETTINGS' },
    { type: 'HELP' },
    { type: 'CREATE_SPACE' },
    { type: 'LOGIN' },
    { type: 'SIGN_UP' },
    { type: 'RESET_PASSWORD' },
  ];

  const seenCodes = new Set<string>();
  for (const pane of allPanes) {
    const tokenSameSpace = encodePaneToken(pane, SPACE_A);
    seenCodes.add(tokenSameSpace.split('.')[0]!);
    assert.deepEqual(decodePaneToken(tokenSameSpace, SPACE_A), pane);
    if ('spaceId' in pane) {
      assert.equal(tokenSameSpace.includes(SPACE_A), false);
      const tokenCrossSpace = encodePaneToken(pane, SPACE_B);
      assert.equal(tokenCrossSpace.includes(SPACE_A), true);
      assert.deepEqual(decodePaneToken(tokenCrossSpace, SPACE_B), pane);
    }
  }
  assert.equal(seenCodes.size, allPanes.length);

  assert.deepEqual(decodePaneToken('gm.scope-1.entry-1', SPACE_A), {
    type: 'GRID_MAP',
    spaceId: SPACE_A,
    documentId: 'entry-1',
  });
  assert.deepEqual(decodePaneToken(`gm.scope-1.entry-1.${SPACE_A}`, SPACE_B), {
    type: 'GRID_MAP',
    spaceId: SPACE_A,
    documentId: 'entry-1',
  });
  assert.equal(decodePaneToken('gm.scope-1.entry-1'), null);

  assert.equal(paneHref({ type: 'SIGN_UP' }), '#s=signup');
  assert.equal(
    paneHrefWithRoute(SPACE_A, { type: 'CHARACTER', spaceId: SPACE_A, characterId: 'char-1' }),
    `#route=${SPACE_A}&s=ch.char-1`,
  );

  const store = createStore();
  store.set(routeAtom, { type: 'SPACE', spaceId: SPACE_A });
  store.set(paneWorkspaceAtom, { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas });
  store.set(paneWorkspaceAtom, { type: 'OPEN_PANE', pane: charElara, canvas: desktopCanvas });
  const compactHash = store.get(locationHashAtom);
  assert.equal(
    compactHash,
    `route=${SPACE_A}&m=c.${channelA.channelId}&s=ch.${charElara.characterId}`,
  );
  assert.equal(compactHash.includes('%'), false);

  const legacySingle = createStore();
  const legacySpaceParam = encodeURIComponent(
    JSON.stringify([{ type: 'SPACE', spaceId: SPACE_A, key: 0 }]),
  );
  const legacySpaceHash = `route=${SPACE_A}&panes=${legacySpaceParam}`;
  legacySingle.set(locationHashAtom, legacySpaceHash);
  const singleMainSub = expectMainSub(legacySingle.get(paneWorkspaceAtom));
  assert.deepEqual(getSplitTop(singleMainSub.main)?.data, { type: 'SPACE', spaceId: SPACE_A });
  assert.equal(singleMainSub.sub, null);

  legacySingle.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: { type: 'LOGIN' },
    canvas: desktopCanvas,
  });
  assert.equal(legacySingle.get(locationHashAtom), legacySpaceHash);

  legacySingle.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: settingsPane,
    canvas: desktopCanvas,
  });
  assert.equal(legacySingle.get(locationHashAtom), `route=${SPACE_A}&m=sp&s=set`);

  const legacyPair = createStore();
  const legacyPairParam = encodeURIComponent(
    JSON.stringify([
      { ...settingsPane, key: 0 },
      { ...channelA, key: 1 },
      { type: 'UNKNOWN_OLD_PANE', key: 2 },
    ]),
  );
  legacyPair.set(locationHashAtom, `route=${SPACE_A}&panes=${legacyPairParam}`);
  const pairMainSub = expectMainSub(legacyPair.get(paneWorkspaceAtom));
  assert.deepEqual(getSplitTop(pairMainSub.main)?.data, channelA);
  assert.deepEqual(pairMainSub.sub?.current.data, settingsPane);

  const legacyThree = createStore();
  const legacyThreeParam = encodeURIComponent(
    JSON.stringify([
      { ...channelA, key: 0 },
      { ...channelB, key: 1 },
      { ...settingsPane, key: 2 },
    ]),
  );
  legacyThree.set(locationHashAtom, `route=${SPACE_A}&panes=${legacyThreeParam}`);
  const threeTiled = expectTiled(legacyThree.get(paneWorkspaceAtom));
  assert.equal(threeTiled.columns.length, 3);
  assert.deepEqual(getColumnTopNode(threeTiled.columns[0]).data, channelA);
  assert.deepEqual(getColumnTopNode(threeTiled.columns[1]!).data, channelB);
  assert.deepEqual(getColumnTopNode(threeTiled.columns[2]!).data, settingsPane);
});

test('desktopVisibleChannelIdsAtom filters tiled columns to viewport-visible columns when measured', () => {
  const store = createStore();
  store.set(routeAtom, { type: 'SPACE', spaceId: SPACE_A });
  store.set(paneWorkspaceAtom, { type: 'OPEN_PANE', pane: channelA, canvas: desktopCanvas });
  store.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: channelB,
    placement: 'new-column',
    canvas: desktopCanvas,
  });
  store.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: channelC,
    placement: 'floating',
    canvas: desktopCanvas,
  });

  const tiled = expectTiled(store.get(paneWorkspaceAtom));
  assert.deepEqual(store.get(desktopVisibleChannelIdsAtom), ['ch-a', 'ch-b', 'ch-c']);

  // Only the second tiled column is in the horizontal scroll viewport; channelA is scrolled off-screen.
  store.set(tiledVisibleColumnIdsAtom, new Set([tiled.columns[1]!.id]));
  const visibleRef = store.get(desktopVisibleChannelIdsAtom);
  assert.deepEqual(visibleRef, ['ch-b', 'ch-c']);
  assert.deepEqual(store.get(openChannelIdsAtom), ['ch-a', 'ch-b', 'ch-c']);

  // Reference stays stable when a non-channel column enters/leaves the viewport.
  store.set(paneWorkspaceAtom, {
    type: 'OPEN_PANE',
    pane: settingsPane,
    placement: 'new-column',
    canvas: desktopCanvas,
  });
  const updatedTiled = expectTiled(store.get(paneWorkspaceAtom));
  store.set(
    tiledVisibleColumnIdsAtom,
    new Set([updatedTiled.columns[1]!.id, updatedTiled.columns[2]!.id]),
  );
  assert.equal(store.get(desktopVisibleChannelIdsAtom), visibleRef);
});
