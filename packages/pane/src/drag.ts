import { makeId } from '@boluo/utils/id';
import { clamp } from '@boluo/utils/number';
import type { PaneColumnId, PaneId, PaneWorkspace, PaneWorkspaceCommand } from './workspace.types';

/** Gap indexes refer to the layout before removing the dragged panes. */
export type PaneDropTarget =
  | { kind: 'column-gap'; index: number }
  | { kind: 'tile-gap'; columnId: PaneColumnId; index: number }
  | { kind: 'none' };

export interface PaneDragSource {
  paneId: PaneId;
  columnId: PaneColumnId;
}

export const planPaneDropCommands = <TTarget>(
  workspace: PaneWorkspace<TTarget>,
  source: PaneDragSource,
  target: PaneDropTarget,
  visibleColumnCount: number,
  createColumnId: () => PaneColumnId = makeId,
): PaneWorkspaceCommand<TTarget>[] | null => {
  if (target.kind === 'none') return null;
  const visibleColumns = workspace.columns.slice(0, visibleColumnCount);
  const sourceColumnIndex = visibleColumns.findIndex((column) => column.id === source.columnId);
  const sourceColumn = visibleColumns[sourceColumnIndex];
  if (sourceColumn == null) return null;
  const sourceTileIndex = sourceColumn.tiles.findIndex((tile) => tile.paneId === source.paneId);
  if (sourceTileIndex === -1) return null;

  const focus: PaneWorkspaceCommand<TTarget> = { type: 'FOCUS_PANE', paneId: source.paneId };
  if (target.kind === 'column-gap') {
    const dropIndex = clamp(target.index, 0, visibleColumns.length);
    if (sourceColumn.tiles.length === 1) {
      const index = sourceColumnIndex < dropIndex ? dropIndex - 1 : dropIndex;
      if (index === sourceColumnIndex) return null;
      return [{ type: 'MOVE_COLUMN', columnId: source.columnId, index }, focus];
    }
    return [
      {
        type: 'MOVE_PANE',
        paneId: source.paneId,
        destination: { type: 'NEW_COLUMN', columnId: createColumnId(), index: dropIndex },
      },
      focus,
    ];
  }

  const targetColumn = visibleColumns.find((column) => column.id === target.columnId);
  if (
    !targetColumn ||
    !Number.isInteger(target.index) ||
    target.index < 0 ||
    target.index > targetColumn.tiles.length
  )
    return null;
  const sameColumn = target.columnId === source.columnId;

  const index = sameColumn && sourceTileIndex < target.index ? target.index - 1 : target.index;
  if (sameColumn && index === sourceTileIndex) return null;
  return [
    {
      type: 'MOVE_PANE',
      paneId: source.paneId,
      destination: { type: 'COLUMN', columnId: target.columnId, index },
    },
    focus,
  ];
};
