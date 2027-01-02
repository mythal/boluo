import { safeFileName } from '@boluo/utils/files';
import {
  GRID_MAP_SCHEMA_VERSION,
  GridMapDecodeError,
  type GridMapRepair,
  decodeGridMapLeniently,
  encodeGridMap,
} from './codec';
import { type GridMap } from './model';

const GRID_MAP_FILE_EXTENSION = '.boluo.map.json';

const FORMAT = 'boluo.grid-map';
const VERSION = 1;
const HINT =
  'TTRPG grid map; layers stack bottom to top. runs: row-major RLE [count, index, ...], 0 is ' +
  'empty, i is dict[i-1], trailing empties omitted. To write by hand, a layer may list ' +
  '"cells": [{x, y, text, ...}] instead. hex/flat-hex use odd-r/odd-q offset ' +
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

export interface ReadGridMapFile extends GridMapFile {
  /** What was wrong with the file and has been fixed, most important first. */
  readonly repairs: readonly GridMapRepair[];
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

/** A bare map, as someone might write by hand, rather than an exported file. */
const isBareMap = (value: Record<string, unknown>) =>
  value.format == null && Array.isArray(value.layers);

export const readGridMapFile = async (blob: Blob): Promise<ReadGridMapFile> => {
  if (blob.size > MAX_BYTES) fail({ kind: 'too-large' });
  let value: unknown;
  try {
    value = JSON.parse(await blob.text());
  } catch {
    return fail({ kind: 'not-a-map' });
  }
  if (!isRecord(value)) return fail({ kind: 'not-a-map' });
  const file = isBareMap(value) ? { format: FORMAT, version: VERSION, map: value } : value;
  if (file.format !== FORMAT) return fail({ kind: 'not-a-map' });
  const { version } = file;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return fail({ kind: 'not-a-map' });
  }
  if (version > VERSION) fail({ kind: 'newer-version' });
  const map = isRecord(file.map)
    ? { schemaVersion: GRID_MAP_SCHEMA_VERSION, ...file.map }
    : file.map;
  try {
    const name = typeof file.name === 'string' ? file.name : '';
    return { name, ...decodeGridMapLeniently(map) };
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

const FALLBACK_NAME = 'map';

const localIsoDate = (date: Date): string =>
  [
    date.getFullYear().toString().padStart(4, '0'),
    (date.getMonth() + 1).toString().padStart(2, '0'),
    date.getDate().toString().padStart(2, '0'),
  ].join('-');

const localTimeToMinute = (date: Date): string =>
  [date.getHours(), date.getMinutes()].map((part) => part.toString().padStart(2, '0')).join('-');

export const gridMapFileName = (name: string, exportedOn: Date): string =>
  `${safeFileName(name, FALLBACK_NAME)} ${localIsoDate(exportedOn)}${GRID_MAP_FILE_EXTENSION}`;

export const gridMapImageFileName = (name: string, exportedAt: Date): string =>
  `${safeFileName(name, FALLBACK_NAME)} ${localIsoDate(exportedAt)} ${localTimeToMinute(exportedAt)}.png`;

export const gridMapTranscriptFileName = (name: string, exportedAt: Date): string =>
  `${safeFileName(name, FALLBACK_NAME)} ${localIsoDate(exportedAt)}.steps.txt`;

// Browsers number a repeated download before the last extension: "Lair.boluo.map (1).json".
const EXPORTED_FILE_SUFFIX = /( \d{4}-\d{2}-\d{2})?\.boluo\.map( ?\(\d+\))?\.json$/;

export const mapNameFromFileName = (fileName: string): string =>
  EXPORTED_FILE_SUFFIX.test(fileName)
    ? fileName.replace(EXPORTED_FILE_SUFFIX, '')
    : fileName.replace(/\.[^.]*$/, '');
