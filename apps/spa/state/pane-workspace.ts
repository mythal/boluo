import { findPanePlacement } from '@boluo/pane/workspace';
import { paneTargetsEqual, type PaneTarget } from './pane-target';
import type { PaneId, PaneInstance, PaneWorkspace } from './pane-workspace.types';

export const hasPaneWithTarget = (
  panes: Readonly<Record<PaneId, PaneInstance>>,
  target: PaneTarget,
): boolean => Object.values(panes).some((pane) => paneTargetsEqual(pane.target, target));

export const findPaneIdByTarget = (workspace: PaneWorkspace, target: PaneTarget): PaneId | null => {
  for (const column of workspace.columns) {
    for (const tile of column.tiles) {
      if (paneTargetsEqual(workspace.panes[tile.paneId]!.target, target)) return tile.paneId;
    }
  }
  for (const pane of workspace.transient) {
    if (paneTargetsEqual(workspace.panes[pane.paneId]!.target, target)) return pane.paneId;
  }
  return null;
};

export const paneBelowHasTarget = (
  workspace: PaneWorkspace,
  sourcePaneId: PaneId,
  target: PaneTarget,
): boolean => {
  const placement = findPanePlacement(workspace, sourcePaneId);
  if (placement?.type !== 'COLUMN') return false;
  const belowPaneId =
    workspace.columns[placement.columnIndex]!.tiles[placement.tileIndex + 1]?.paneId;
  return belowPaneId != null && paneTargetsEqual(workspace.panes[belowPaneId]!.target, target);
};
