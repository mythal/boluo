export interface MediaUrls {
  mediaUrl?: string | null;
  thumbnailUrl?: string | null;
}

/** `small` is 256px high and `large` is 640px high; see `apps/thumbs`. */
export type ThumbnailSize = 'small' | 'large';

export function getMediaUrl(mediaPublicUrl: string, mediaId: string): string {
  return `${mediaPublicUrl}/${mediaId}`;
}

/** Falls back to the original where thumbnails are not configured. */
export function getThumbnailUrl(
  urls: MediaUrls | null | undefined,
  mediaId: string,
  size: ThumbnailSize,
): string | null {
  if (urls?.thumbnailUrl) return `${urls.thumbnailUrl}/${size}/${mediaId}`;
  if (urls?.mediaUrl) return getMediaUrl(urls.mediaUrl, mediaId);
  return null;
}
