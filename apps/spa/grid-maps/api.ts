import type { Entry } from '@boluo/api';
import { patch, post } from '@boluo/api-browser';
import { type GridMap, type SaveRequest } from '@boluo/grid-map';
import { v7 as uuidv7 } from 'uuid';
import { GRID_MAP_COMPONENT_TYPE, gridMapPayload } from './payload';
import { type GridMapRef } from './ref';

export const createGridMapEntry = (spaceId: string, scopeId: string, name: string, map: GridMap) =>
  post('/entries/create', null, {
    spaceId,
    scopeId,
    key: `map-${uuidv7()}`,
    displayName: name,
    referenceNoteId: null,
    components: { [GRID_MAP_COMPONENT_TYPE]: gridMapPayload(map) },
    messageId: null,
  });

export const ensureSharedScope = (spaceId: string) =>
  post('/spaces/ensure_scope', null, { spaceId, purpose: 'shared' });

export const saveGridMap = ({ spaceId, scopeId, entryId }: GridMapRef, request: SaveRequest) =>
  patch('/entries/components', null, {
    spaceId,
    scopeId,
    entryId,
    messageId: null,
    skipRecordHistory: true,
    onEmpty: 'Keep',
    changes: [
      {
        action: 'SET',
        componentType: GRID_MAP_COMPONENT_TYPE,
        expectedVersion: request.expectedVersion,
        ...gridMapPayload(request.map),
      },
    ],
  });

export const gridMapVersion = (entry: Entry | null): string | null =>
  entry?.components[GRID_MAP_COMPONENT_TYPE]?.version ?? null;
