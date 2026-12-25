import type { ComponentPayload } from '@boluo/types/bindings';

/** The current script of an Entry. The server checks its Asset. Rolls use the id in `core/roll`. */
export const SCRIPT_COMPONENT_TYPE = 'core/script';
export const SCRIPT_MIME_TYPE = 'text/javascript';
/** The server refuses larger scripts. */
export const MAX_SCRIPT_BYTES = 64 * 1024;

export const scriptPayload = (assetId: string): ComponentPayload => ({
  payloadType: 'ASSET',
  assetId,
});
