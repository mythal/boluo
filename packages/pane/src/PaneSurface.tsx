import {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import type { PaneRenderArgs } from './react';
import type { PaneColumn, PaneId, PaneWorkspace } from './workspace.types';
import { useRevealPane } from './layout';
import { ResizeSeparator } from './ResizeSeparator';
import {
  columnWidthUnit,
  MIN_COLUMN_WIDTH,
  MIN_PANE_HEIGHT,
  SEPARATOR_SIZE,
  measureLayoutSizes,
  sizeToWeight,
  type PaneResizeCommand,
} from './sizing';

interface Props<TTarget> {
  workspace: PaneWorkspace<TTarget>;
  columns: PaneColumn[];
  registerPaneRef: (id: PaneId, node: HTMLDivElement | null) => void;
  onFocusPane: (id: PaneId) => void;
  onResize: (commands: PaneResizeCommand[]) => void;
  renderPane: (args: PaneRenderArgs<TTarget>) => React.ReactNode;
}

const PaneContent = memo(function PaneContent<TTarget>({
  renderPane,
  ...args
}: PaneRenderArgs<TTarget> & Pick<Props<TTarget>, 'renderPane'>) {
  return renderPane(args);
}) as <TTarget>(
  props: PaneRenderArgs<TTarget> & Pick<Props<TTarget>, 'renderPane'>,
) => React.ReactNode;

function PaneTile<TTarget>({
  style,
  registerPaneRef,
  onFocusPane,
  ...args
}: PaneRenderArgs<TTarget> &
  Pick<Props<TTarget>, 'registerPaneRef' | 'onFocusPane' | 'renderPane'> & {
    style: CSSProperties;
  }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const reveal = useRevealPane();
  const setRef = useCallback(
    (node: HTMLDivElement | null) => {
      ref.current = node;
      registerPaneRef(args.pane.id, node);
    },
    [args.pane.id, registerPaneRef],
  );
  useLayoutEffect(() => {
    if (args.isFocused && ref.current) reveal(ref.current);
  }, [args.isFocused, args.columnId, args.tileIndex, reveal]);
  const focus = () => {
    if (!args.isFocused) onFocusPane(args.pane.id);
    if (ref.current) reveal(ref.current);
  };
  return (
    <div
      ref={setRef}
      style={style}
      data-pane-id={args.pane.id}
      data-column-id={args.columnId}
      onClick={focus}
      onFocus={focus}
      className="absolute flex min-h-0 flex-col overflow-hidden"
    >
      <PaneContent {...args} />
    </div>
  );
}

export function PaneSurface<TTarget>({
  workspace,
  columns,
  registerPaneRef,
  onFocusPane,
  onResize,
  renderPane,
}: Props<TTarget>) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [preview, setPreview] = useState<{
    columns: PaneColumn[];
    columnIndex: number | null;
    sizes: number[];
  } | null>(null);
  useLayoutEffect(() => {
    const node = viewportRef.current;
    if (!node) return;
    const update = () =>
      setViewport((previous) =>
        previous.width === node.clientWidth && previous.height === node.clientHeight
          ? previous
          : { width: node.clientWidth, height: node.clientHeight },
      );
    const observer = new ResizeObserver(update);
    observer.observe(node);
    update();
    return () => observer.disconnect();
  }, []);
  const measured = useMemo(
    () => measureLayoutSizes(columns, viewport.width, viewport.height),
    [columns, viewport],
  );
  const sizes =
    preview?.columns === columns
      ? {
          widths: preview.columnIndex == null ? preview.sizes : measured.widths,
          heights: measured.heights.map((heights, index) =>
            index === preview.columnIndex ? preview.sizes : heights,
          ),
        }
      : measured;
  // All panes share one React parent so cross-column moves preserve their local state.
  const content: React.ReactNode[] = [];
  const separators: React.ReactNode[] = [];
  let left = 0;
  let totalHeight = viewport.height;
  columns.forEach((column, columnIndex) => {
    let top = 0;
    const width = sizes.widths[columnIndex]!;
    column.tiles.forEach((tile, tileIndex) => {
      const height = sizes.heights[columnIndex]![tileIndex]!;
      content.push(
        <PaneTile
          key={tile.paneId}
          pane={workspace.panes[tile.paneId]!}
          columnId={column.id}
          tileIndex={tileIndex}
          isFocused={workspace.focusedPaneId === tile.paneId}
          style={{ left, top, width, height }}
          registerPaneRef={registerPaneRef}
          onFocusPane={onFocusPane}
          renderPane={renderPane}
        />,
      );
      top += height;
      if (tileIndex < column.tiles.length - 1) {
        separators.push(
          <ResizeSeparator
            key={`row-${tile.paneId}`}
            layout={columns}
            orientation="horizontal"
            label={`Resize panes ${tileIndex + 1} and ${tileIndex + 2} in column ${columnIndex + 1}`}
            sizes={sizes.heights[columnIndex]!}
            index={tileIndex}
            minimum={MIN_PANE_HEIGHT}
            style={{ left, top, width, height: SEPARATOR_SIZE }}
            onPreview={(next) => setPreview(next ? { columns, columnIndex, sizes: next } : null)}
            onCommit={(next) =>
              onResize(
                column.tiles.map((tile, index) => ({
                  type: 'SET_TILE_WEIGHT',
                  paneId: tile.paneId,
                  weight: sizeToWeight(next[index]!, MIN_PANE_HEIGHT),
                })),
              )
            }
          />,
        );
        top += SEPARATOR_SIZE;
      }
    });
    totalHeight = Math.max(totalHeight, top);
    left += width;
    if (columnIndex < columns.length - 1) {
      separators.push(
        <ResizeSeparator
          key={`column-${column.id}`}
          layout={columns}
          orientation="vertical"
          label={`Resize columns ${columnIndex + 1} and ${columnIndex + 2}`}
          sizes={sizes.widths}
          index={columnIndex}
          minimum={Math.min(MIN_COLUMN_WIDTH, viewport.width || MIN_COLUMN_WIDTH)}
          style={{ left, top: 0, width: SEPARATOR_SIZE, height: '100%' }}
          onPreview={(next) =>
            setPreview(next ? { columns, columnIndex: null, sizes: next } : null)
          }
          onCommit={(next) =>
            onResize(
              columns.map((column, index) => ({
                type: 'SET_COLUMN_WIDTH',
                columnId: column.id,
                width: sizeToWeight(next[index]!, columnWidthUnit(viewport.width)),
              })),
            )
          }
        />,
      );
      left += SEPARATOR_SIZE;
    }
  });
  return (
    <div ref={viewportRef} className="h-full min-w-0 flex-1 overflow-auto">
      <div className="relative" style={{ width: left, height: totalHeight }}>
        {content}
        {separators}
      </div>
    </div>
  );
}
