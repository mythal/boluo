import type { ApiErrorCode } from '@boluo/api';
import { get } from '@boluo/api-browser';
import { type SaveMap, type SaveOutcome } from '@boluo/grid-map';
import { entryQueryKeys } from '@boluo/hooks/entryQueryKeys';
import { type ScopedMutator } from 'swr';
import { gridMapVersion, saveGridMap } from './api';
import { GRID_MAP_COMPONENT_TYPE, readGridMap } from './payload';
import { type GridMapRef } from './ref';

/** `unknown` errors may come after the server saved the map; `rejected` ones mean it did not. */
type SaveErrorHandling = 'conflict' | 'unknown' | 'rejected' | 'too-large';

export const SAVE_ERROR_HANDLING = {
  CONFLICT: 'conflict',
  FETCH_FAIL: 'unknown',
  REQUEST_TIMEOUT: 'unknown',
  SERVICE_UNAVAILABLE: 'unknown',
  LIMIT_EXCEEDED: 'unknown',
  UNEXPECTED: 'unknown',
  // Also what a server failing without a proper response gives.
  NOT_JSON: 'unknown',
  UNAUTHENTICATED: 'rejected',
  NO_PERMISSION: 'rejected',
  NOT_FOUND: 'rejected',
  BAD_REQUEST: 'rejected',
  VALIDATION_FAIL: 'rejected',
  METHOD_NOT_ALLOWED: 'rejected',
  PAYLOAD_TOO_LARGE: 'too-large',
} as const satisfies Record<ApiErrorCode, SaveErrorHandling>;

/** Saves through the API and keeps the cached Entry up to date. */
export const gridMapSaver =
  (ref: GridMapRef, mutate: ScopedMutator): SaveMap =>
  async (request): Promise<SaveOutcome> => {
    const key = entryQueryKeys.entry(ref.spaceId, ref.scopeId, ref.entryId);
    const result = await saveGridMap(ref, request);
    if (result.isOk) {
      const version = gridMapVersion(result.some);
      // The response always has the component just set, unless the server misbehaves.
      if (version == null) return { kind: 'unknown' };
      void mutate(key, result.some, { revalidate: false });
      return { kind: 'saved', version };
    }
    const handling: SaveErrorHandling = SAVE_ERROR_HANDLING[result.err.code];
    if (handling !== 'conflict') return { kind: handling };
    const latest = await get('/entries/query', ref);
    if (!latest.isOk) return { kind: 'conflict', latest: null };
    const read = readGridMap(latest.some.components[GRID_MAP_COMPONENT_TYPE]);
    return { kind: 'conflict', latest: read.isOk ? read.some : null };
  };
