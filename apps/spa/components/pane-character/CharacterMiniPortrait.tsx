import type { Character } from '@boluo/api';
import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';
import { useQueryAsset } from '@boluo/hooks/useQueryAsset';
import { useQueryEntriesByComponent } from '@boluo/hooks/useQueryEntriesByComponent';
import { PortraitCropImage } from '@boluo/ui/chat/PortraitCropImage';
import { getThumbnailUrl } from '@boluo/utils/media';
import clsx from 'clsx';
import { type FC, type ReactNode, useState } from 'react';
import { useHasBeenOnScreen } from '../../hooks/useHasBeenOnScreen';
import { IMMUTABLE_QUERY_CONFIG } from '../pane/queryConfig';
import { parsePortraitComponent, PORTRAIT_COMPONENT_TYPE, sortPortraitEntries } from './portrait';

interface Props {
  character: Pick<Character, 'spaceId' | 'scopeId'>;
  fallback: ReactNode;
  sizeClassName?: string;
}

// Changes are pushed by the server, so asking again only catches the ones that were missed.
const RARELY_REFRESHED_QUERY_CONFIG = {
  dedupingInterval: 10 * 60_000,
  revalidateOnFocus: false,
  refreshInterval: 0,
};

export const CharacterMiniPortrait: FC<Props> = ({
  character: { spaceId, scopeId },
  fallback,
  sizeClassName = 'h-6 w-6',
}) => {
  const [ref, hasBeenOnScreen] = useHasBeenOnScreen();
  const { data: entries } = useQueryEntriesByComponent(
    hasBeenOnScreen ? spaceId : undefined,
    scopeId,
    PORTRAIT_COMPONENT_TYPE,
    RARELY_REFRESHED_QUERY_CONFIG,
  );
  const assetId = parsePortraitComponent(sortPortraitEntries(entries)[0]?.component)?.assetId;
  const { data: appSettings } = useQueryAppSettings();
  const { data: asset, error } = useQueryAsset(spaceId, assetId, IMMUTABLE_QUERY_CONFIG);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const src = asset == null ? null : getThumbnailUrl(appSettings, asset.mediaId, 'small');
  const isShown = src != null && error == null && src !== failedSrc;
  return (
    <span ref={ref} className="flex">
      {isShown ? (
        <PortraitCropImage
          src={src}
          alt=""
          className={clsx('rounded-full', sizeClassName)}
          onError={() => setFailedSrc(src)}
        />
      ) : (
        fallback
      )}
    </span>
  );
};
