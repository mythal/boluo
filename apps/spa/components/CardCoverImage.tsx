/* eslint-disable @next/next/no-img-element */
import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';
import { getMediaUrl, getThumbnailUrl } from '@boluo/utils/media';
import {
  cropToCoverObjectPosition,
  resolvePortraitFocalCrop,
} from '@boluo/utils/portrait-focal-crop';
import clsx from 'clsx';
import { type FC, type SyntheticEvent, useMemo, useState } from 'react';

const COVER_FADE_MASK = {
  maskImage:
    'linear-gradient(to left, black 0%, black 28%, rgb(0 0 0 / 0.55) 62%, transparent 100%)',
} as const;

interface CoverCandidate {
  readonly src: string;
  readonly anonymous: boolean;
}

const CoverImage: FC<{ candidates: readonly CoverCandidate[]; muted: boolean }> = ({
  candidates,
  muted,
}) => {
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [objectPosition, setObjectPosition] = useState<string | undefined>(undefined);
  const candidate = candidates[index];
  if (candidate === undefined) return null;

  const handleLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const img = event.currentTarget;
    const crop = candidate.anonymous ? resolvePortraitFocalCrop(candidate.src, img) : null;
    setObjectPosition(
      crop == null
        ? undefined
        : cropToCoverObjectPosition(
            crop,
            img.naturalWidth,
            img.naturalHeight,
            img.clientWidth,
            img.clientHeight,
          ),
    );
    setLoaded(true);
  };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 right-0 w-1/2 max-w-52 select-none"
      style={COVER_FADE_MASK}
    >
      <img
        key={`${candidate.src}\0${candidate.anonymous ? 'cors' : 'plain'}`}
        crossOrigin={candidate.anonymous ? 'anonymous' : undefined}
        src={candidate.src}
        alt=""
        loading="lazy"
        decoding="async"
        className={clsx(
          'h-full w-full object-cover object-[50%_20%] transition-opacity duration-200',
          loaded
            ? muted
              ? 'opacity-35 group-hover:opacity-50'
              : 'opacity-55 group-hover:opacity-70'
            : 'opacity-0',
        )}
        style={objectPosition == null ? undefined : { objectPosition }}
        onLoad={handleLoad}
        onError={() => {
          setLoaded(false);
          setObjectPosition(undefined);
          setIndex((current) => current + 1);
        }}
      />
    </div>
  );
};

export const CardCoverImage: FC<{ mediaId: string; muted?: boolean }> = ({
  mediaId,
  muted = false,
}) => {
  const { data: settings } = useQueryAppSettings();
  const originalUrl = settings?.mediaUrl ? getMediaUrl(settings.mediaUrl, mediaId) : null;
  const thumbnailUrl = getThumbnailUrl(settings, mediaId, 'small') ?? originalUrl;
  const candidates = useMemo<readonly CoverCandidate[]>(() => {
    if (thumbnailUrl == null) return [];
    const list: CoverCandidate[] = [{ src: thumbnailUrl, anonymous: true }];
    if (originalUrl != null && thumbnailUrl !== originalUrl) {
      list.push({ src: originalUrl, anonymous: true });
    }
    list.push({ src: originalUrl ?? thumbnailUrl, anonymous: false });
    return list;
  }, [thumbnailUrl, originalUrl]);

  if (candidates.length === 0) return null;
  return (
    <CoverImage
      key={`${thumbnailUrl}\0${originalUrl ?? ''}`}
      candidates={candidates}
      muted={muted}
    />
  );
};
