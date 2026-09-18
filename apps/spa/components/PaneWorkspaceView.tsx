import { useAtomValue, useSetAtom } from 'jotai';
import {
  PaneWorkspaceCanvas,
  type PaneResizeCommand,
  type PaneRenderArgs,
} from '@boluo/pane/react';
import { planPaneDropCommands, type PaneDragSource, type PaneDropTarget } from '@boluo/pane/drag';
import { type FC, type ReactNode, useCallback } from 'react';
import { useSendStatus } from '../hooks/useSendStatus';
import { paneWorkspaceAtom, paneWorkspaceCommandsAtom } from '../state/view.atoms';
import type { PaneTarget } from '../state/pane-target';
import { usePaneActions } from '../hooks/usePaneActions';
import { useColumnLimit } from '../hooks/useColumnLimit';
import { PaneEmpty } from './PaneEmpty';
import { PaneColumnIndicator } from './PaneColumnIndicator';
import { PaneRenderer } from './PaneRenderer';

interface Props {
  defaultPane?: ReactNode;
}

export const PaneWorkspaceView: FC<Props> = ({ defaultPane }) => {
  useSendStatus();
  const workspace = useAtomValue(paneWorkspaceAtom);
  const dispatch = useSetAtom(paneWorkspaceCommandsAtom);
  const columnLimit = useColumnLimit();
  const { focusPane } = usePaneActions();
  const dropPane = useCallback(
    (source: PaneDragSource, target: PaneDropTarget) => {
      dispatch((current) => planPaneDropCommands(current, source, target, columnLimit));
    },
    [columnLimit, dispatch],
  );
  const resizePanes = useCallback(
    (commands: PaneResizeCommand[]) => dispatch(commands),
    [dispatch],
  );
  const renderPane = useCallback(
    ({ pane, columnId, tileIndex, isFocused }: PaneRenderArgs<PaneTarget>) => (
      <PaneRenderer
        target={pane.target}
        paneId={pane.id}
        columnId={columnId}
        tileIndex={tileIndex}
        isFocused={isFocused}
      />
    ),
    [],
  );

  if (workspace.columns.length === 0) {
    return defaultPane || <PaneEmpty />;
  }

  return (
    <>
      <PaneWorkspaceCanvas
        workspace={workspace}
        columnLimit={columnLimit}
        onFocusPane={focusPane}
        onDrop={dropPane}
        onResize={resizePanes}
        renderPane={renderPane}
      />
      <PaneColumnIndicator />
    </>
  );
};
