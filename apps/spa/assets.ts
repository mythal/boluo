import { truncateUnicode } from './entries/metadata';

// Keep this aligned with the server's Asset validators.
const ASSET_NAME_MAX_LENGTH = 100;

export const assetNameOf = (fileName: string, fallback: string): string =>
  truncateUnicode(fileName.trim() || fallback, ASSET_NAME_MAX_LENGTH);
