import type { CSSProperties, FC } from 'react';
import { useEffect, useMemo, useRef } from 'react';
import clsx from 'clsx';
import { useAtomValue } from 'jotai';
import { usePaneDrag } from '../hooks/usePaneDrag';
import type { PaneColumn as PaneColumnState, PaneId, PaneInstance } from '../state/pane-workspace.types';
import { isSingleColumnLayoutAtom } from '../state/view.atoms';
import { PaneRenderer } from './PaneRenderer';

interface Props {
  column: PaneColumnState;
  panesById: Readonly<Record<PaneId, PaneInstance>>;
}

export const PaneColumn: FC<Props> = ({ column, panesById }) => {
  const columnRef = useRef<HTMLDivElement | null>(null);
  const isSingleColumnLayout = useAtomValue(isSingleColumnLayoutAtom);
  const { registerColumnRef, dragSource } = usePaneDrag();
  const isDraggingColumn = dragSource?.kind === 'column' && dragSource.columnId === column.id;

  useEffect(() => {
    registerColumnRef?.(column.id, columnRef.current);
    return () => registerColumnRef?.(column.id, null);
  }, [column.id, registerColumnRef]);

  const columnStyle = useMemo<CSSProperties>(
    () => ({
      ['--pane-column-grow' as string]: column.width,
      ['--pane-min-delta' as string]: `${Math.max(0, column.width - 1) * 16}vw`,
    }),
    [column.width],
  );
  const tileGridStyle = useMemo<CSSProperties>(
    () => ({
      gridTemplateRows: column.tiles.map((tile) => `minmax(0, ${tile.weight}fr)`).join(' '),
    }),
    [column.tiles],
  );

  return (
    <div
      ref={columnRef}
      style={columnStyle}
      className={clsx(
        'PaneColumn min-w-pane-min flex h-full flex-[0_0_0] flex-col max-md:flex-[1_1_100%]',
        isDraggingColumn && 'opacity-50',
        isSingleColumnLayout
          ? 'md:flex-[1_1_100%]'
          : [
              'md:min-w-[max(calc(40%+var(--pane-min-delta,0)),375px)] md:flex-[var(--pane-column-grow,1)_1]',
              'lg:min-w-[max(calc(38%+var(--pane-min-delta,0)),375px)]',
              'xl:min-w-[max(calc(32%+var(--pane-min-delta,0)),375px)]',
              '2xl:min-w-[max(calc(30%+var(--pane-min-delta,0)),375px)]',
              'min-[1890px]:min-w-[max(calc(20%+var(--pane-min-delta,0)),375px)]',
              'min-[2220px]:min-w-[max(calc(16%+var(--pane-min-delta,0)),375px)]',
            ],
      )}
    >
      <div className="grid h-full min-h-0 grid-cols-1" style={tileGridStyle}>
        {column.tiles.map((tile, index) => {
          const pane = panesById[tile.paneId]!;
          return (
            <div key={pane.id} className="flex h-full min-h-0 flex-col overflow-hidden">
              <PaneRenderer
                target={pane.target}
                paneId={pane.id}
                columnId={column.id}
                tileIndex={index}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};
