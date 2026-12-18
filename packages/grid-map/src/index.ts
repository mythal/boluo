export { GridMapAutosave, type AutosaveStatus, type SaveMap, type SaveOutcome } from './autosave';
export {
  GRID_MAP_SCHEMA_VERSION,
  GridMapDecodeError,
  decodeGridMap,
  decodeGridMapSize,
  encodeGridMap,
} from './codec';
export { ChangeSet, applyCommand, type Command } from './command';
export { GRID_KINDS, line, type GridKind } from './geometry';
export {
  MAX_MAP_SIZE,
  createGridMap,
  isValidMapDimension,
  type GridMap,
  type LayerId,
  type Point,
} from './model';
export { type MapLogEntry, mergeLogs } from './log';
export {
  DEFAULT_RESIZE_ANCHOR,
  countCroppedCells,
  resizeGridMap,
  type ResizeAnchor,
  type ResizeAnchorX,
  type ResizeAnchorY,
} from './operations';
export type { SaveRequest, Saved } from './sync';
export {
  GRID_MAP_FILE_EXTENSION,
  GridMapFileError,
  type GridMapFile,
  type GridMapFileProblem,
  gridMapFileName,
  readGridMapFile,
  writeGridMapFile,
} from './file';
export {
  type LaserState,
  type LaserStroke,
  type PeerLaser,
  decodeLaser,
  encodeLaser,
} from './editor/laser';
