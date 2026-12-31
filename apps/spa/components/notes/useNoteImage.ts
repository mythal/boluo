import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';
import { useQueryAsset } from '@boluo/hooks/useQueryAsset';
import type { NoteImage } from '@boluo/note';
import { getMediaUrl, getThumbnailUrl } from '@boluo/utils/media';
import { useState } from 'react';
import { PERMANENT_QUERY_CONFIG } from '../pane/queryConfig';

type NoteImageState =
  | { type: 'Loading' }
  | { type: 'Deleted' }
  | { type: 'Failed'; isRetrying: boolean; retry: () => void }
  | { type: 'Ready'; mediaId: string; thumbnailUrl: string; originalUrl: string };

export const useNoteImage = (
  spaceId: string,
  { assetId }: NoteImage,
  thumbnailSize: 'small' | 'large',
): NoteImageState => {
  const {
    data: asset,
    error,
    isValidating,
    mutate,
  } = useQueryAsset(spaceId, assetId, PERMANENT_QUERY_CONFIG);
  const { data: settings, mutate: reloadSettings } = useQueryAppSettings();

  if (asset == null && error?.code === 'NOT_FOUND') return { type: 'Deleted' };
  if (asset == null && error != null) {
    return { type: 'Failed', isRetrying: isValidating, retry: () => void mutate() };
  }
  if (asset == null || settings == null) return { type: 'Loading' };
  if (settings.mediaUrl == null) {
    return { type: 'Failed', isRetrying: false, retry: () => void reloadSettings() };
  }
  const { mediaId } = asset;
  const originalUrl = getMediaUrl(settings.mediaUrl, mediaId);
  return {
    type: 'Ready',
    mediaId,
    thumbnailUrl: getThumbnailUrl(settings, mediaId, thumbnailSize) ?? originalUrl,
    originalUrl,
  };
};

export const useImageSourceFallback = (thumbnailUrl: string, originalUrl: string) => {
  const [sources, setSources] = useState<readonly string[]>(
    thumbnailUrl === originalUrl ? [originalUrl] : [thumbnailUrl, originalUrl],
  );
  const [source, ...others] = sources;
  return {
    source,
    tryNextSource: () => setSources(others),
    retryOriginal: () => setSources([originalUrl]),
  };
};
