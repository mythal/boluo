import type { PaneDragSource, PaneDropTarget } from './drag';
import type { PaneColumn, PaneColumnId, PaneId } from './workspace.types';

type Rect = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom' | 'width' | 'height'>;

export interface PaneDragRects {
  columns: Map<PaneColumnId, Rect>;
  panes: Map<PaneId, Rect>;
}

export const getPaneDropTarget = (
  x: number,
  y: number,
  columns: PaneColumn[],
  rects: PaneDragRects,
  source: PaneDragSource,
  origin: { x: number; y: number },
): PaneDropTarget => {
  for (const column of columns) {
    const rect = rects.columns.get(column.id);
    if (!rect) continue;
    const verticalWithinSource =
      column.id === source.columnId && Math.abs(y - origin.y) > Math.abs(x - origin.x);
    // A straight vertical drag from the side handle should reorder within its column.
    const inset = verticalWithinSource ? 0 : rect.width * 0.2;
    if (x < rect.left + inset || x > rect.right - inset || y < rect.top || y > rect.bottom)
      continue;
    const index = column.tiles.findIndex((tile) => {
      const paneRect = rects.panes.get(tile.paneId);
      return paneRect != null && y < (paneRect.top + paneRect.bottom) / 2;
    });
    const gapIndex = index === -1 ? column.tiles.length : index;
    if (column.id === source.columnId) {
      const fromIndex = column.tiles.findIndex((tile) => tile.paneId === source.paneId);
      if (gapIndex === fromIndex || gapIndex === fromIndex + 1) return { kind: 'none' };
    }
    return { kind: 'tile-gap', columnId: column.id, index: gapIndex };
  }

  const index = columns.findIndex((column) => {
    const rect = rects.columns.get(column.id);
    return rect != null && x < (rect.left + rect.right) / 2;
  });
  const gapIndex = index === -1 ? columns.length : index;
  const fromIndex = columns.findIndex((column) => column.id === source.columnId);
  if (
    columns[fromIndex]?.tiles.length === 1 &&
    (gapIndex === fromIndex || gapIndex === fromIndex + 1)
  )
    return { kind: 'none' };
  return { kind: 'column-gap', index: gapIndex };
};

export const getPaneDropIndicator = (
  target: PaneDropTarget,
  columns: PaneColumn[],
  rects: PaneDragRects,
) => {
  if (target.kind === 'none') return null;
  if (target.kind === 'column-gap') {
    const before = rects.columns.get(columns[target.index - 1]?.id ?? '');
    const after = rects.columns.get(columns[target.index]?.id ?? '');
    const rect = before ?? after;
    if (!rect) return null;
    const x = before && after ? (before.right + after.left) / 2 : (before?.right ?? after!.left);
    return { left: x - 2, top: rect.top, width: 4, height: rect.height };
  }
  const column = columns.find((column) => column.id === target.columnId);
  const rect = rects.columns.get(target.columnId);
  if (!column || !rect) return null;
  const before = rects.panes.get(column.tiles[target.index - 1]?.paneId ?? '');
  const after = rects.panes.get(column.tiles[target.index]?.paneId ?? '');
  const y = before && after ? (before.bottom + after.top) / 2 : (before?.bottom ?? after?.top);
  return y == null ? null : { left: rect.left, top: y - 2, width: rect.width, height: 4 };
};
