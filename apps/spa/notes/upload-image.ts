import { post } from '@boluo/api-browser';
import { unwrap } from '@boluo/utils/result';
import { assetNameOf } from '../assets';
import { STALLED_AFTER_MS, upload } from '../media';
import type { UploadRequest } from './image-uploads';

/** Resolves to the id of the new asset, or rejects with what `explainUploadError` explains. */
export const uploadImage = async (
  spaceId: string,
  { file, signal, onProgress }: UploadRequest,
): Promise<string> => {
  const { mediaId } = (await upload(file, 'message', { signal, onProgress })).unwrap();
  signal.throwIfAborted();
  const asset = {
    spaceId,
    mediaId,
    name: assetNameOf(file.name, 'image'),
    policy: 'UNLISTED',
  } as const;
  const { id } = await post('/assets/create', null, asset, {
    stalledAfterMs: STALLED_AFTER_MS,
  }).then(unwrap);
  if (signal.aborted) void post('/assets/delete', null, { assetId: id });
  return id;
};
