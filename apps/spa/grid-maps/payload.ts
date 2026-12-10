import type { EntryComponent, EntryComponentPayloadInput, JsonValue } from '@boluo/api';
import {
  GRID_MAP_SCHEMA_VERSION,
  type GridMap,
  GridMapDecodeError,
  type Saved,
  decodeGridMap,
  decodeGridMapSize,
  encodeGridMap,
} from '@boluo/grid-map';
import { Err, Ok, type Result } from '@boluo/utils/result';

export const GRID_MAP_COMPONENT_TYPE = 'experimental/grid-map';

/** The error is a message for diagnosis. */
export const readGridMap = (component: EntryComponent | undefined): Result<Saved, string> => {
  if (component?.payloadType !== 'JSON') return new Err('Missing map data');
  try {
    return new Ok({ version: component.version, map: decodeGridMap(component.data) });
  } catch (error) {
    if (error instanceof GridMapDecodeError) return new Err(error.message);
    throw error;
  }
};

export const readGridMapSize = (component: EntryComponent) =>
  component.payloadType === 'JSON' ? decodeGridMapSize(component.data) : null;

export const gridMapPayload = (map: GridMap): EntryComponentPayloadInput => ({
  payloadType: 'JSON',
  // The Component requires a version, but only the one inside the encoded map is read, so the
  // codec works without an Entry. Both come from the same constant.
  schemaVersion: GRID_MAP_SCHEMA_VERSION,
  data: encodeGridMap(map) satisfies JsonValue,
});
