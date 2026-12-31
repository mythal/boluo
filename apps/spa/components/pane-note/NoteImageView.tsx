import type { NoteImage } from '@boluo/note';
import { type FC, memo, type ReactNode, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { displayWidth, knownImageSizes } from '../../notes/image-size';
import { useImagePreview } from '../pane-channel/ImagePreviewOverlay';
import { useImageSourceFallback, useNoteImage } from '../notes/useNoteImage';
import { RetryButton } from '../RetryButton';

const MissingImage: FC<{ description: string; children: ReactNode }> = ({
  description,
  children,
}) => (
  <div className="border-border-strong text-text-secondary min-w-48 rounded border border-dashed px-3 py-2 pr-12 text-sm">
    {children}
    {description !== '' && <div className="text-text-primary wrap-anywhere">{description}</div>}
  </div>
);

const LoadFailed: FC<{ description: string; isRetrying: boolean; onRetry: () => void }> = ({
  description,
  ...retry
}) => (
  <MissingImage description={description}>
    <FormattedMessage defaultMessage="The image could not be loaded." /> <RetryButton {...retry} />
  </MissingImage>
);

const ImagePlaceholder: FC<{ width: number | null }> = ({ width }) => (
  <div
    className="bg-surface-muted h-48 w-64 max-w-full rounded"
    style={{ width: width ?? undefined }}
  />
);

interface MediaImageProps {
  mediaId: string;
  thumbnailUrl: string;
  originalUrl: string;
  image: NoteImage;
}

const MediaImage: FC<MediaImageProps> = ({ mediaId, thumbnailUrl, originalUrl, image }) => {
  const intl = useIntl();
  const { open } = useImagePreview();
  const [size, setSize] = useState(() => knownImageSizes.get(mediaId) ?? null);
  const { source, tryNextSource, retryOriginal } = useImageSourceFallback(
    thumbnailUrl,
    originalUrl,
  );
  if (source === undefined) {
    return (
      <LoadFailed description={image.description} isRetrying={false} onRetry={retryOriginal} />
    );
  }
  const alt = image.description || intl.formatMessage({ defaultMessage: 'Image' });
  return (
    <button
      type="button"
      title={image.description}
      className="focus-visible:ring-border-focus relative block max-w-full cursor-zoom-in rounded focus-visible:ring-2 focus-visible:outline-none"
      onClick={() => open({ type: 'URL', url: originalUrl })}
    >
      {size === null && <ImagePlaceholder width={image.width} />}
      <img
        src={source}
        alt={alt}
        className={size === null ? 'absolute opacity-0' : 'block h-auto max-w-full rounded'}
        style={
          size === null
            ? undefined
            : {
                width: displayWidth(size, image.width),
                aspectRatio: `${size.width} / ${size.height}`,
              }
        }
        onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
          const loaded = { width: naturalWidth, height: naturalHeight };
          knownImageSizes.set(mediaId, loaded);
          setSize(loaded);
        }}
        onError={tryNextSource}
      />
    </button>
  );
};

interface Props {
  spaceId: string;
  image: NoteImage;
}

export const NoteImageView: FC<Props> = memo(({ spaceId, image }) => {
  const state = useNoteImage(spaceId, image, 'large');
  switch (state.type) {
    case 'Loading':
      return <ImagePlaceholder width={image.width} />;
    case 'Deleted':
      return (
        <MissingImage description={image.description}>
          <FormattedMessage defaultMessage="Image deleted" />
        </MissingImage>
      );
    case 'Failed':
      return (
        <LoadFailed
          description={image.description}
          isRetrying={state.isRetrying}
          onRetry={state.retry}
        />
      );
    case 'Ready':
      return (
        <MediaImage
          key={state.mediaId}
          mediaId={state.mediaId}
          thumbnailUrl={state.thumbnailUrl}
          originalUrl={state.originalUrl}
          image={image}
        />
      );
  }
});
NoteImageView.displayName = 'NoteImageView';
