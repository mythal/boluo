import { GridMapDecodeError, decodeGridMap, encodeGridMap } from './codec';
import { type GridMap } from './model';

export const GRID_MAP_FILE_EXTENSION = '.boluo.map.json';

const FORMAT = 'boluo.grid-map';
const VERSION = 1;
const HINT =
  'TTRPG grid map. Layers stack bottom to top. Layer runs use row-major RLE from top left ' +
  '[count, index, ...]. Index 0 is empty, positive i means dict[i-1]. Trailing empty cells are omitted. ' +
  'hex uses odd-r, flat-hex uses odd-q. Auto-walls use cell text with box-drawing characters (┌─┐) ' +
  'or a style prefix and connected directions on hex grids (─E,SW). ' +
  'Draft layers and content beneath mask cells are GM-only. When describing or rendering the map ' +
  'for players, omit drafts and keep masked areas obscured unless explicitly requested otherwise.';
/** The server takes request bodies up to 1 MiB, so a larger map could not be created anyway. */
const MAX_BYTES = 1024 * 1024;

export interface GridMapFile {
  readonly name: string;
  readonly map: GridMap;
}

export type GridMapFileProblem =
  | { readonly kind: 'not-a-map' }
  | { readonly kind: 'newer-version' }
  | { readonly kind: 'too-large' }
  | { readonly kind: 'invalid-map' };

export class GridMapFileError extends Error {
  override name = 'GridMapFileError';

  constructor(readonly problem: GridMapFileProblem) {
    super(problem.kind);
  }
}

const fail = (problem: GridMapFileProblem): never => {
  throw new GridMapFileError(problem);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value != null && !Array.isArray(value);

export const readGridMapFile = async (blob: Blob): Promise<GridMapFile> => {
  if (blob.size > MAX_BYTES) fail({ kind: 'too-large' });
  let value: unknown;
  try {
    value = JSON.parse(await blob.text());
  } catch {
    return fail({ kind: 'not-a-map' });
  }
  if (!isRecord(value) || value.format !== FORMAT) return fail({ kind: 'not-a-map' });
  const { version } = value;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return fail({ kind: 'not-a-map' });
  }
  if (version > VERSION) fail({ kind: 'newer-version' });
  try {
    const name = typeof value.name === 'string' ? value.name : '';
    return { name, map: decodeGridMap(value.map) };
  } catch (error) {
    if (error instanceof GridMapDecodeError) fail({ kind: 'invalid-map' });
    throw error;
  }
};

export const writeGridMapFile = ({ name, map }: GridMapFile): Blob => {
  const file = {
    format: FORMAT,
    version: VERSION,
    name,
    exportedAt: new Date().toISOString(),
    hint: HINT,
    map: encodeGridMap({ ...map, log: [] }),
  };
  const options = { type: 'application/json' };
  const blob = new Blob([JSON.stringify(file)], options);
  // Keep maps near the import limit readable even if the hint would push them over.
  if (blob.size > MAX_BYTES)
    return new Blob([JSON.stringify({ ...file, hint: undefined })], options);
  return blob;
};

const isUnsafeInFileName = (char: string) =>
  char.charCodeAt(0) < 0x20 || '\\/:*?"<>|'.includes(char);

export const gridMapFileName = (name: string, extension = GRID_MAP_FILE_EXTENSION): string => {
  const safe = Array.from(name, (char) => (isUnsafeInFileName(char) ? '_' : char)).join('');
  return `${safe.trim() || 'map'}${extension}`;
};
