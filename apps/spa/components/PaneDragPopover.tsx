import { use, useMemo } from 'react';
import { FormattedMessage } from 'react-intl';
import { useAtomValue, useSetAtom } from 'jotai';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import ChevronDown from '@boluo/icons/ChevronDown';
import ChevronUp from '@boluo/icons/ChevronUp';
import { selectAtom } from 'jotai/utils';
import { paneWorkspaceAtom, paneWorkspaceCommandsAtom } from '../state/view.atoms';
import { PaneContext } from '../state/view.context';
import {
  DEFAULT_PANE_COLUMN_WIDTH,
  nearestPaneSplitRatio,
  PANE_SPLIT_RATIOS,
  PANE_SPLIT_RATIO_WEIGHTS,
} from '../state/pane-workspace';

interface Props {
  dragKind: 'column' | 'tile';
}

export const PaneDragPopover = ({ dragKind }: Props) => {
  const { columnId, tileIndex } = use(PaneContext);
  const dispatch = useSetAtom(paneWorkspaceCommandsAtom);
  const columnWidthAtom = useMemo(
    () =>
      selectAtom(paneWorkspaceAtom, (workspace) => {
        if (columnId == null) return null;
        return workspace.columns.find((column) => column.id === columnId)?.width ?? null;
      }),
    [columnId],
  );
  const columnWidth = useAtomValue(columnWidthAtom);
  const splitRatioAtom = useMemo(
    () =>
      selectAtom(paneWorkspaceAtom, (workspace) => {
        if (columnId == null || tileIndex == null || tileIndex === 0) return null;
        const column = workspace.columns.find((item) => item.id === columnId);
        const above = column?.tiles[tileIndex - 1];
        const current = column?.tiles[tileIndex];
        return above && current ? nearestPaneSplitRatio(above.weight, current.weight) : null;
      }),
    [columnId, tileIndex],
  );
  const splitRatio = useAtomValue(splitRatioAtom);

  const updateSplitRatio = (direction: -1 | 1) => {
    dispatch(
      (workspace) => {
        if (columnId == null || tileIndex == null || tileIndex === 0) return null;
        const column = workspace.columns.find((item) => item.id === columnId);
        const abovePaneId = column?.tiles[tileIndex - 1]?.paneId;
        const currentPaneId = column?.tiles[tileIndex]?.paneId;
        if (abovePaneId == null || currentPaneId == null || splitRatio == null) return null;
        const currentIndex = PANE_SPLIT_RATIOS.indexOf(splitRatio);
        if (currentIndex === -1) return null;
        const nextIndex = Math.min(
          Math.max(currentIndex + direction, 0),
          PANE_SPLIT_RATIOS.length - 1,
        );
        if (nextIndex === currentIndex) return null;
        const [aboveWeight, currentWeight] =
          PANE_SPLIT_RATIO_WEIGHTS[PANE_SPLIT_RATIOS[nextIndex]!];
        return [
          { type: 'SET_TILE_WEIGHT', paneId: abovePaneId, weight: aboveWeight },
          { type: 'SET_TILE_WEIGHT', paneId: currentPaneId, weight: currentWeight },
        ];
      },
      { history: 'replace' },
    );
  };
  const updateColumnWidth = (width: number) => {
    dispatch(
      (workspace) => {
        if (columnId == null) return null;
        const column = workspace.columns.find((item) => item.id === columnId);
        if (column == null || column.width === width) return null;
        return [{ type: 'SET_COLUMN_WIDTH', columnId, width }];
      },
      { history: 'replace' },
    );
  };
  return (
    <div>
      <div className="font-bold">
        {dragKind === 'tile' ? (
          <FormattedMessage defaultMessage="Drag to Move Pane" />
        ) : (
          <FormattedMessage defaultMessage="Drag to Move Column" />
        )}
      </div>
      <div>
        <div className="pt-4 pb-2">
          <FormattedMessage defaultMessage="Adjust Size" />
        </div>
        {dragKind === 'tile' ? (
          <div className="flex gap-1">
            <span className="grow">{splitRatio ?? '-'}</span>
            <ButtonInline className="w-6" onClick={() => updateSplitRatio(1)}>
              <ChevronUp />
            </ButtonInline>
            <ButtonInline className="w-6" onClick={() => updateSplitRatio(-1)}>
              <ChevronDown />
            </ButtonInline>
          </div>
        ) : (
          <div className="flex gap-1">
            <span className="grow">{columnWidth ?? '-'}</span>
            <ButtonInline
              className="w-6"
              onClick={() => updateColumnWidth(DEFAULT_PANE_COLUMN_WIDTH)}
            >
              1
            </ButtonInline>
            <ButtonInline
              className="w-6"
              onClick={() => updateColumnWidth(Math.max(0.25, (columnWidth ?? 1) - 0.25))}
            >
              -
            </ButtonInline>
            <ButtonInline
              className="w-6"
              onClick={() => updateColumnWidth((columnWidth ?? 1) + 0.25)}
            >
              +
            </ButtonInline>
          </div>
        )}
      </div>
    </div>
  );
};
