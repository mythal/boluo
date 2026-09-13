import { makeId } from '@boluo/utils/id';
import { clamp } from '@boluo/utils/number';
import {
  DEFAULT_PANE_TILE_WEIGHT,
  PANE_SPLIT_RATIO_WEIGHTS,
  findPaneIdByTarget,
  findPanePlacement,
  paneTargetsEqual,
} from './pane-workspace';
import type {
  PaneColumnId,
  PaneId,
  PaneSplitRatio,
  PaneTarget,
  PaneWorkspace,
  PaneWorkspaceCommand,
} from './pane-workspace.types';

export type PaneColumnPlacement =
  | 'LEFTMOST'
  | 'RIGHTMOST'
  | { paneId: PaneId; side: 'LEFT' | 'RIGHT' };

export type PaneOpenIntent =
  | { type: 'REPLACE' }
  | {
      type: 'NEW_COLUMN';
      placement?: PaneColumnPlacement;
    }
  | {
      type: 'SPLIT';
      side?: 'ABOVE' | 'BELOW';
      ratio: PaneSplitRatio;
    }
  | {
      /** Opens below the source, replacing the adjacent pane when present. */
      type: 'SHOW_BELOW';
      ratio: PaneSplitRatio;
    }
  | {
      type: 'TRANSIENT';
      anchorPaneId?: PaneId | null;
    };

export interface PaneActionContext {
  sourcePaneId: PaneId | null;
  canOpenNewColumn: boolean;
}

export type PaneToggleIntent = Extract<
  PaneOpenIntent,
  { type: 'NEW_COLUMN' | 'SPLIT' | 'SHOW_BELOW' }
>;

export type PaneDropTarget =
  | { kind: 'column-gap'; index: number }
  | { kind: 'tile-gap'; columnId: PaneColumnId; index: number }
  | { kind: 'none' };

export interface PaneDragSource {
  paneId: PaneId;
  columnId: PaneColumnId;
  kind: 'column' | 'tile';
}

const openPaneInNewColumnCommand = (target: PaneTarget, index = 0): PaneWorkspaceCommand => ({
  type: 'OPEN_PANE',
  pane: { id: makeId(), target },
  destination: { type: 'NEW_COLUMN', columnId: makeId(), index },
});

const planShowOnlyPane = (
  workspace: PaneWorkspace,
  target: PaneTarget,
): PaneWorkspaceCommand[] => {
  const existingPaneId = findPaneIdByTarget(workspace, target);
  if (existingPaneId == null) {
    return [
      ...Object.keys(workspace.panes).map((paneId): PaneWorkspaceCommand => ({
        type: 'CLOSE_PANE',
        paneId,
      })),
      openPaneInNewColumnCommand(target),
    ];
  }

  const commands: PaneWorkspaceCommand[] = Object.keys(workspace.panes)
    .filter((paneId) => paneId !== existingPaneId)
    .map((paneId) => ({ type: 'CLOSE_PANE', paneId }));
  if (findPanePlacement(workspace, existingPaneId)?.type === 'TRANSIENT') {
    commands.push({
      type: 'MOVE_PANE',
      paneId: existingPaneId,
      destination: { type: 'NEW_COLUMN', columnId: makeId(), index: 0 },
    });
  }
  commands.push({ type: 'FOCUS_PANE', paneId: existingPaneId });
  return commands;
};

const resolveSourcePaneId = (
  workspace: PaneWorkspace,
  context: PaneActionContext,
): PaneId | null => context.sourcePaneId ?? workspace.focusedPaneId;

const resolveNewColumnIndex = (
  workspace: PaneWorkspace,
  columnPlacement: PaneColumnPlacement = 'LEFTMOST',
) => {
  if (columnPlacement === 'LEFTMOST') return 0;
  if (columnPlacement === 'RIGHTMOST') return workspace.columns.length;
  const placement = findPanePlacement(workspace, columnPlacement.paneId);
  if (placement?.type !== 'COLUMN') return workspace.columns.length;
  return placement.columnIndex + (columnPlacement.side === 'RIGHT' ? 1 : 0);
};

const planReplacePane = (
  workspace: PaneWorkspace,
  target: PaneTarget,
  context: PaneActionContext,
): PaneWorkspaceCommand[] | null => {
  const paneId = resolveSourcePaneId(workspace, context);
  const pane = paneId == null ? undefined : workspace.panes[paneId];
  if (paneId == null || pane == null) {
    return [openPaneInNewColumnCommand(target)];
  }
  if (paneTargetsEqual(pane.target, target)) return null;
  return [
    {
      type: 'REPLACE_PANE',
      paneId,
      pane: { id: makeId(), target },
    },
  ];
};

const planOpenInColumn = (
  workspace: PaneWorkspace,
  target: PaneTarget,
  intent: Extract<PaneOpenIntent, { type: 'SPLIT' | 'SHOW_BELOW' }>,
  context: PaneActionContext,
): PaneWorkspaceCommand[] | null => {
  const paneId = resolveSourcePaneId(workspace, context);
  if (paneId == null) return null;
  const placement = findPanePlacement(workspace, paneId);
  if (placement?.type !== 'COLUMN') return null;
  const column = workspace.columns[placement.columnIndex]!;
  const side = intent.type === 'SPLIT' ? (intent.side ?? 'BELOW') : 'BELOW';
  const [currentWeight, openedWeight] = PANE_SPLIT_RATIO_WEIGHTS[intent.ratio];
  const openedPaneId = makeId();

  if (intent.type === 'SHOW_BELOW' && placement.tileIndex > 0) {
    const columnId = makeId();
    return [
      {
        type: 'MOVE_PANE',
        paneId,
        destination: {
          type: 'NEW_COLUMN',
          columnId,
          index: placement.columnIndex + 1,
          weight: currentWeight,
        },
      },
      {
        type: 'OPEN_PANE',
        pane: { id: openedPaneId, target },
        destination: { type: 'COLUMN', columnId, index: 1, weight: openedWeight },
      },
    ];
  }

  const adjacentIndex = placement.tileIndex + (side === 'BELOW' ? 1 : -1);
  const adjacentPaneId = column.tiles[adjacentIndex]?.paneId;
  const commands: PaneWorkspaceCommand[] = [
    { type: 'SET_TILE_WEIGHT', paneId, weight: currentWeight },
  ];

  if (intent.type === 'SHOW_BELOW' && adjacentPaneId != null) {
    if (paneTargetsEqual(workspace.panes[adjacentPaneId]!.target, target)) return null;
    commands.push(
      {
        type: 'REPLACE_PANE',
        paneId: adjacentPaneId,
        pane: { id: openedPaneId, target },
      },
      { type: 'SET_TILE_WEIGHT', paneId: openedPaneId, weight: openedWeight },
    );
    return commands;
  }

  commands.push({
    type: 'OPEN_PANE',
    pane: { id: openedPaneId, target },
    destination: {
      type: 'COLUMN',
      columnId: column.id,
      index: side === 'BELOW' ? placement.tileIndex + 1 : placement.tileIndex,
      weight: openedWeight,
    },
  });
  return commands;
};

export const planOpenPane = (
  workspace: PaneWorkspace,
  target: PaneTarget,
  intent: PaneOpenIntent,
  context: PaneActionContext,
): PaneWorkspaceCommand[] | null => {
  if (target.type === 'EMPTY') return null;
  if (!context.canOpenNewColumn && (intent.type === 'REPLACE' || intent.type === 'NEW_COLUMN')) {
    return planShowOnlyPane(workspace, target);
  }

  switch (intent.type) {
    case 'REPLACE':
      return planReplacePane(workspace, target, context);
    case 'NEW_COLUMN':
      return [openPaneInNewColumnCommand(target, resolveNewColumnIndex(workspace, intent.placement))];
    case 'SPLIT':
    case 'SHOW_BELOW':
      return planOpenInColumn(workspace, target, intent, context);
    case 'TRANSIENT':
      return [
        {
          type: 'OPEN_PANE',
          pane: { id: makeId(), target },
          destination: {
            type: 'TRANSIENT',
            anchorPaneId:
              intent.anchorPaneId === undefined ? context.sourcePaneId : intent.anchorPaneId,
          },
        },
      ];
  }
};

export const planTogglePane = (
  workspace: PaneWorkspace,
  target: PaneTarget,
  intent: PaneToggleIntent,
  context: PaneActionContext,
): PaneWorkspaceCommand[] | null => {
  if (target.type === 'EMPTY') return null;
  if (!context.canOpenNewColumn && intent.type === 'NEW_COLUMN') {
    return planShowOnlyPane(workspace, target);
  }
  if (intent.type === 'NEW_COLUMN') {
    const existingPaneId = findPaneIdByTarget(workspace, target);
    return existingPaneId == null
      ? planOpenPane(workspace, target, intent, context)
      : [{ type: 'CLOSE_PANE', paneId: existingPaneId }];
  }

  const paneId = resolveSourcePaneId(workspace, context);
  if (paneId == null) return null;
  const placement = findPanePlacement(workspace, paneId);
  if (placement?.type !== 'COLUMN') return null;
  const column = workspace.columns[placement.columnIndex]!;
  if (intent.type === 'SHOW_BELOW') {
    if (placement.tileIndex > 0) return planOpenPane(workspace, target, intent, context);
    const adjacentPaneId = column.tiles[placement.tileIndex + 1]?.paneId;
    return adjacentPaneId != null &&
      paneTargetsEqual(workspace.panes[adjacentPaneId]!.target, target)
      ? [{ type: 'CLOSE_PANE', paneId: adjacentPaneId }]
      : planOpenPane(workspace, target, intent, context);
  }
  const existingPaneId = column.tiles
    .map((tile) => tile.paneId)
    .find(
      (candidatePaneId) =>
        candidatePaneId !== paneId &&
        paneTargetsEqual(workspace.panes[candidatePaneId]!.target, target),
    );
  return existingPaneId == null
    ? planOpenPane(workspace, target, intent, context)
    : [{ type: 'CLOSE_PANE', paneId: existingPaneId }];
};

const paneIdsByTarget = (workspace: PaneWorkspace, target: PaneTarget): PaneId[] => [
  ...workspace.columns.flatMap((column) => column.tiles.map((tile) => tile.paneId)),
  ...workspace.transient.map((pane) => pane.paneId),
].filter((paneId) => paneTargetsEqual(workspace.panes[paneId]!.target, target));

export const planClosePaneByTarget = (
  workspace: PaneWorkspace,
  target: PaneTarget,
): PaneWorkspaceCommand[] | null => {
  const paneIds = paneIdsByTarget(workspace, target);
  const paneId =
    workspace.focusedPaneId != null && paneIds.includes(workspace.focusedPaneId)
      ? workspace.focusedPaneId
      : paneIds[0];
  return paneId == null ? null : [{ type: 'CLOSE_PANE', paneId }];
};

export const planClosePanesByTargets = (
  workspace: PaneWorkspace,
  targets: readonly PaneTarget[],
): PaneWorkspaceCommand[] | null => {
  const paneIds = Object.values(workspace.panes)
    .filter((pane) => targets.some((target) => paneTargetsEqual(pane.target, target)))
    .map((pane) => pane.id);
  return paneIds.length === 0
    ? null
    : paneIds.map((paneId) => ({ type: 'CLOSE_PANE', paneId }));
};

export const planFocusNextPaneByTarget = (
  workspace: PaneWorkspace,
  target: PaneTarget,
): PaneWorkspaceCommand[] | null => {
  const paneIds = paneIdsByTarget(workspace, target);
  if (paneIds.length === 0) return null;
  const currentIndex =
    workspace.focusedPaneId == null ? -1 : paneIds.indexOf(workspace.focusedPaneId);
  if (currentIndex !== -1 && paneIds.length === 1) return null;
  const paneId = currentIndex === -1 ? paneIds[0]! : paneIds[(currentIndex + 1) % paneIds.length]!;
  return [{ type: 'FOCUS_PANE', paneId }];
};

export const planPaneDropCommands = (
  workspace: PaneWorkspace,
  source: PaneDragSource,
  target: PaneDropTarget,
  visibleColumnCount: number,
  createColumnId: () => PaneColumnId = makeId,
): PaneWorkspaceCommand[] | null => {
  if (target.kind === 'none') return null;
  const visibleColumns = workspace.columns.slice(0, visibleColumnCount);
  const sourceColumnIndex = visibleColumns.findIndex((column) => column.id === source.columnId);
  const sourceColumn = visibleColumns[sourceColumnIndex];
  if (sourceColumn == null) return null;
  const sourceTileIndex = sourceColumn.tiles.findIndex((tile) => tile.paneId === source.paneId);
  if (sourceTileIndex === -1) return null;

  if (source.kind === 'tile') {
    if (sourceTileIndex === 0) return null;
    if (target.kind === 'tile-gap') {
      if (target.columnId === source.columnId) return null;
      const targetColumn = visibleColumns.find((column) => column.id === target.columnId);
      const targetPaneId = targetColumn?.tiles[0]?.paneId;
      if (
        !targetColumn ||
        targetColumn.tiles.length !== 1 ||
        targetPaneId == null ||
        target.index !== 1
      ) {
        return null;
      }
      const precedingTileWeight = sourceColumn.tiles[sourceTileIndex - 1]!.weight;
      const sourceTileWeight = sourceColumn.tiles[sourceTileIndex]!.weight;
      return [
        { type: 'SET_TILE_WEIGHT', paneId: targetPaneId, weight: precedingTileWeight },
        {
          type: 'MOVE_PANE',
          paneId: source.paneId,
          destination: {
            type: 'COLUMN',
            columnId: targetColumn.id,
            index: target.index,
            weight: sourceTileWeight,
          },
        },
        { type: 'FOCUS_PANE', paneId: source.paneId },
      ];
    }
    const index = clamp(target.index, 0, visibleColumns.length);
    return [
      {
        type: 'MOVE_PANE',
        paneId: source.paneId,
        destination: { type: 'NEW_COLUMN', columnId: createColumnId(), index },
      },
      { type: 'FOCUS_PANE', paneId: source.paneId },
    ];
  }

  if (sourceTileIndex !== 0) return null;
  if (target.kind === 'column-gap') {
    const dropIndex = clamp(target.index, 0, visibleColumns.length);
    const index = sourceColumnIndex < dropIndex ? dropIndex - 1 : dropIndex;
    if (index === sourceColumnIndex) return null;
    return [
      { type: 'MOVE_COLUMN', columnId: source.columnId, index },
      { type: 'FOCUS_PANE', paneId: source.paneId },
    ];
  }
  if (target.columnId === source.columnId) return null;
  const targetColumn = visibleColumns.find((column) => column.id === target.columnId);
  const targetPaneId = targetColumn?.tiles[0]?.paneId;
  if (
    !targetColumn ||
    targetColumn.tiles.length !== 1 ||
    targetPaneId == null ||
    target.index !== 1
  ) {
    return null;
  }
  return [
    {
      type: 'SET_TILE_WEIGHT',
      paneId: targetPaneId,
      weight: DEFAULT_PANE_TILE_WEIGHT,
    },
    ...sourceColumn.tiles.map(
      (tile, index): PaneWorkspaceCommand => ({
        type: 'MOVE_PANE',
        paneId: tile.paneId,
        destination: {
          type: 'COLUMN',
          columnId: targetColumn.id,
          index: target.index + index,
          weight: tile.weight,
        },
      }),
    ),
    { type: 'FOCUS_PANE', paneId: source.paneId },
  ];
};
