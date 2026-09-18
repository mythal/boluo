import { useSetAtom } from 'jotai';
import { use, useCallback } from 'react';
import {
  planClosePaneByTarget,
  planClosePanesByTargets,
  planFocusNextPaneByTarget,
  planOpenPane,
  planTogglePane,
  type PaneOpenIntent,
  type PaneToggleIntent,
} from '../state/pane-workspace-actions';
import type { PaneTarget } from '../state/pane-target';
import type { PaneId } from '../state/pane-workspace.types';
import { paneWorkspaceCommandsAtom } from '../state/view.atoms';
import { PaneContext } from '../state/view.context';
import { useColumnLimit } from './useColumnLimit';

const replaceIntent: PaneOpenIntent = { type: 'REPLACE' };
const newColumnIntent: PaneToggleIntent = { type: 'NEW_COLUMN' };

export const usePaneActions = () => {
  const dispatch = useSetAtom(paneWorkspaceCommandsAtom);
  const canOpenNewColumn = useColumnLimit() > 1;
  const { paneId: sourcePaneId } = use(PaneContext);

  const openPane = useCallback(
    (target: PaneTarget, intent: PaneOpenIntent = replaceIntent) => {
      dispatch((workspace) =>
        planOpenPane(workspace, target, intent, { sourcePaneId, canOpenNewColumn }),
      );
    },
    [canOpenNewColumn, dispatch, sourcePaneId],
  );

  const togglePane = useCallback(
    (target: PaneTarget, intent: PaneToggleIntent = newColumnIntent) => {
      dispatch((workspace) =>
        planTogglePane(workspace, target, intent, { sourcePaneId, canOpenNewColumn }),
      );
    },
    [canOpenNewColumn, dispatch, sourcePaneId],
  );

  const duplicatePane = useCallback(() => {
    if (sourcePaneId == null || !canOpenNewColumn) return;
    dispatch((workspace) => {
      const pane = workspace.panes[sourcePaneId];
      if (pane == null) return null;
      return planOpenPane(
        workspace,
        pane.target,
        {
          type: 'NEW_COLUMN',
          placement: { paneId: sourcePaneId, side: 'RIGHT' },
        },
        { sourcePaneId, canOpenNewColumn },
      );
    });
  }, [canOpenNewColumn, dispatch, sourcePaneId]);

  const closePane = useCallback(() => {
    if (sourcePaneId == null) return;
    dispatch((workspace) =>
      workspace.panes[sourcePaneId] ? [{ type: 'CLOSE_PANE', paneId: sourcePaneId }] : null,
    );
  }, [dispatch, sourcePaneId]);

  const closePaneByTarget = useCallback(
    (target: PaneTarget) => {
      dispatch((workspace) => planClosePaneByTarget(workspace, target));
    },
    [dispatch],
  );

  const closePanesByTargets = useCallback(
    (targets: readonly PaneTarget[]) => {
      dispatch((workspace) => planClosePanesByTargets(workspace, targets));
    },
    [dispatch],
  );

  const focusPane = useCallback(
    (paneId: PaneId) => {
      dispatch((workspace) =>
        workspace.panes[paneId] && workspace.focusedPaneId !== paneId
          ? [{ type: 'FOCUS_PANE', paneId }]
          : null,
      );
    },
    [dispatch],
  );

  const focusNextPaneByTarget = useCallback(
    (target: PaneTarget) => {
      dispatch((workspace) => planFocusNextPaneByTarget(workspace, target));
    },
    [dispatch],
  );

  return {
    openPane,
    togglePane,
    duplicatePane,
    closePane,
    closePaneByTarget,
    closePanesByTargets,
    focusPane,
    focusNextPaneByTarget,
  };
};
