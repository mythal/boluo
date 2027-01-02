import type { DocumentPreview, GridMapSummary } from '@boluo/api';
import { createGridMap, decodeGridMapBytes, type GridMap } from '@boluo/grid-map';
import { decodeBase64 } from '../documents/base64';

/** Null when there is no map to show. Without a snapshot nothing was drawn yet. */
export const readGridMapPreview = (
  preview: DocumentPreview | undefined,
  { width, height, grid }: GridMapSummary,
): GridMap | null => {
  if (preview?.kind !== 'GRID_MAP') return null;
  if (preview.snapshot == null) return createGridMap(width, height, grid);
  try {
    return decodeGridMapBytes(decodeBase64(preview.snapshot.state));
  } catch {
    return null;
  }
};
