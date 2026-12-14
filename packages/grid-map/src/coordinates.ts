import { type GridKind } from './geometry';
import { type Point } from './model';

const ALPHABET_SIZE = 26;
const CODE_A = 65;

export const columnLabel = (x: number): string => {
  if (!Number.isInteger(x) || x < 0) {
    throw new RangeError(`Invalid column index: ${x}`);
  }
  let n = x;
  let label = '';
  do {
    label = String.fromCharCode(CODE_A + (n % ALPHABET_SIZE)) + label;
    n = Math.floor(n / ALPHABET_SIZE) - 1;
  } while (n >= 0);
  return label;
};

export const rowLabel = (y: number): string => {
  if (!Number.isInteger(y) || y < 0) {
    throw new RangeError(`Invalid row index: ${y}`);
  }
  return String(y + 1);
};

/** Hex maps double the index along the staggered axis. */
export const columnIndexFor = (grid: GridKind, { x, y }: Point): number =>
  grid === 'hex' ? x * 2 + (y & 1) : x;

export const rowIndexFor = (grid: GridKind, { x, y }: Point): number =>
  grid === 'flat-hex' ? y * 2 + (x & 1) : y;

export const formatCoordinate = (grid: GridKind, point: Point): string =>
  `${columnLabel(columnIndexFor(grid, point))}${rowLabel(rowIndexFor(grid, point))}`;
