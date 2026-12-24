import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';
import { useQueryAsset } from '@boluo/hooks/useQueryAsset';
import { PortraitCornerPreview } from '@boluo/ui/chat/PortraitCornerPreview';
import { useIsTouch } from '@boluo/ui/hooks/useIsTouch';
import { usePortraitPreviewTrigger } from '@boluo/ui/hooks/usePortraitPreviewTrigger';
import { getThumbnailUrl } from '@boluo/utils/media';
import { type ComponentProps, type FC, useEffect } from 'react';
import { useIntl } from 'react-intl';
import { useIsScrolling } from '../../hooks/useIsScrolling';

interface Props {
  spaceId: string;
  assetId: string;
  characterName: string;
  nameElement: Element | null;
  cardOpen: boolean;
  onOpenCard: () => void;
}

const IMMUTABLE_MEDIA_QUERY_CONFIG = {
  revalidateIfStale: false,
  revalidateOnFocus: false,
  refreshInterval: 0,
};

/** Rendered only while needed, so that idle names do not re-render when scrolling. */
const DismissOnScroll: FC<{ onDismiss: () => void }> = ({ onDismiss }) => {
  const isScrolling = useIsScrolling();
  useEffect(() => {
    if (isScrolling) onDismiss();
  }, [isScrolling, onDismiss]);
  return null;
};

const AssetPortraitPreview: FC<
  Pick<Props, 'spaceId' | 'assetId' | 'characterName'> &
    Omit<ComponentProps<typeof PortraitCornerPreview>, 'src' | 'alt' | 'buttonLabel'>
> = ({ spaceId, assetId, characterName, ...previewProps }) => {
  const intl = useIntl();
  const { data: appSettings } = useQueryAppSettings();
  const { data: asset } = useQueryAsset(spaceId, assetId, IMMUTABLE_MEDIA_QUERY_CONFIG);
  const src = asset == null ? null : getThumbnailUrl(appSettings, asset.mediaId, 'small');
  if (src == null) return null;

  return (
    <PortraitCornerPreview
      {...previewProps}
      src={src}
      alt={intl.formatMessage({ defaultMessage: 'Portrait of {characterName}' }, { characterName })}
      buttonLabel={intl.formatMessage(
        { defaultMessage: 'View character card for {characterName}' },
        { characterName },
      )}
    />
  );
};

export const NamePortraitPreview: FC<Props> = ({
  spaceId,
  assetId,
  characterName,
  nameElement,
  cardOpen,
  onOpenCard,
}) => {
  const isTouch = useIsTouch();
  const { show, expanded, setPreviewHovered, touchActive, dismissTouch } =
    usePortraitPreviewTrigger({ nameElement, isTouch, cardOpen });

  return (
    <>
      {touchActive && <DismissOnScroll onDismiss={dismissTouch} />}
      {show && (
        <AssetPortraitPreview
          spaceId={spaceId}
          assetId={assetId}
          characterName={characterName}
          anchorElement={nameElement}
          mode={isTouch ? 'touch' : 'desktop'}
          expanded={expanded}
          onActivate={onOpenCard}
          onHoverChange={setPreviewHovered}
        />
      )}
    </>
  );
};
