import { useAtomValue } from 'jotai';
import { type FC, type ReactNode, useMemo } from 'react';
import { useSendStatus } from '../hooks/useSendStatus';
import { paneColumnsAtom, paneInstancesAtom } from '../state/view.atoms';
import { useColumnLimit } from '../hooks/useColumnLimit';
import { PaneEmpty } from './PaneEmpty';
import { PaneDragController } from './PaneDragController';
import { PaneColumnIndicator } from './PaneColumnIndicator';
import { PaneColumn } from './PaneColumn';

interface Props {
  defaultPane?: ReactNode;
}

export const PaneWorkspaceView: FC<Props> = ({ defaultPane }) => {
  useSendStatus();
  const columns = useAtomValue(paneColumnsAtom);
  const panesById = useAtomValue(paneInstancesAtom);
  const columnLimit = useColumnLimit();
  const visibleColumns = useMemo(() => columns.slice(0, columnLimit), [columnLimit, columns]);

  const renderedColumns = useMemo(() => {
    if (visibleColumns.length === 0) {
      return null;
    }
    return visibleColumns.map((column) => (
      <PaneColumn key={column.id} column={column} panesById={panesById} />
    ));
  }, [panesById, visibleColumns]);

  if (columns.length === 0) {
    return defaultPane || <PaneEmpty />;
  }

  return (
    <>
      <PaneDragController visibleColumns={visibleColumns} columnLimit={columnLimit}>
        {renderedColumns}
      </PaneDragController>
      <PaneColumnIndicator />
    </>
  );
};
