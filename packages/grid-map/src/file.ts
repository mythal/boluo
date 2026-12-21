import { GridMapDecodeError, decodeGridMap, encodeGridMap } from './codec';
import { type GridMap } from './model';

export const GRID_MAP_FILE_EXTENSION = '.boluo.map.json';

const FORMAT = 'boluo.grid-map';
const VERSION = 1;
const HINT =
  'TTRPG grid map; layers stack bottom to top. runs: row-major RLE [count, index, ...], 0 is ' +
  'empty, i is dict[i-1], trailing empties omitted. hex/flat-hex use odd-r/odd-q offset ' +
  'coordinates. Players say A1: column letter, row from 1, doubled coordinates on hex. ' +
  'Cell text: up to 4 characters before the first space show on the map (best one symbol), then ' +
  'a full name; later lines describe. A trailing [→]-style arrow on the first line is the ' +
  'facing. Box-drawing text (┌─┐, or ─E,SW on hex) is a wall. Drafts and anything under a mask ' +
  'are GM-only: keep them from players unless asked. Spec: https://boluochat.com/docs/grid-map/v1.md';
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
