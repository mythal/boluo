import type { PaneColumn, PaneWorkspaceCommand } from './workspace.types';

export const MIN_PANE_HEIGHT = 160;
export const MIN_COLUMN_WIDTH = 320;
export const columnWidthUnit = (viewportWidth: number) => Math.min(480, viewportWidth || 480);
export const SEPARATOR_SIZE = 8;
// Subpixel precision is enough for restoration and keeps serialized sizes compact.
export const sizeToWeight = (pixels: number, unit: number) => Number((pixels / unit).toFixed(3));
export type PaneResizeCommand = Extract<
  PaneWorkspaceCommand<never>,
  { type: 'SET_COLUMN_WIDTH' | 'SET_TILE_WEIGHT' }
>;

export const distributeSizes = (
  weights: readonly number[],
  available: number,
  minimum: number,
): number[] => {
  const sizes = weights.map(() => 0);
  let remaining = Math.max(available, weights.length * minimum);
  let pending = weights.map((_, index) => index);
  while (pending.length) {
    const sum = pending.reduce((total, index) => total + weights[index]!, 0);
    const clamped = pending.filter((index) => (remaining * weights[index]!) / sum < minimum);
    if (!clamped.length) {
      for (const index of pending) sizes[index] = (remaining * weights[index]!) / sum;
      break;
    }
    for (const index of clamped) sizes[index] = minimum;
    remaining -= clamped.length * minimum;
    const fixed = new Set(clamped);
    pending = pending.filter((index) => !fixed.has(index));
  }
  return sizes;
};

export const resizePair = (
  sizes: readonly number[],
  index: number,
  delta: number,
  minimum: number,
): number[] => {
  const result = [...sizes];
  const total = sizes[index]! + sizes[index + 1]!;
  result[index] = Math.min(Math.max(sizes[index]! + delta, minimum), total - minimum);
  result[index + 1] = total - result[index];
  return result;
};

export interface PaneLayoutSizes {
  widths: number[];
  heights: number[][];
}

export const measureLayoutSizes = (
  columns: readonly PaneColumn[],
  width: number,
  height: number,
): PaneLayoutSizes => {
  const available = Math.max(0, width - Math.max(0, columns.length - 1) * SEPARATOR_SIZE);
  const preferred = columns.reduce((sum, column) => sum + column.width * columnWidthUnit(width), 0);
  return {
    widths: distributeSizes(
      columns.map((column) => column.width),
      columns.length === 1 ? available : Math.max(available, preferred),
      Math.min(MIN_COLUMN_WIDTH, width || MIN_COLUMN_WIDTH),
    ),
    heights: columns.map((column) =>
      distributeSizes(
        column.tiles.map((tile) => tile.weight),
        height - (column.tiles.length - 1) * SEPARATOR_SIZE,
        MIN_PANE_HEIGHT,
      ),
    ),
  };
};
