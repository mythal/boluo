'use client';
import {
  cropToImgStyle,
  getCachedPortraitFocalCrop,
  type NormalizedSquareCrop,
  resolvePortraitFocalCrop,
} from '@boluo/utils/portrait-focal-crop';
import clsx from 'clsx';
import { type FC, type SyntheticEvent, useState } from 'react';

export type PortraitBlurLevel = 'none' | 'light' | 'strong';

interface PortraitCropImageProps {
  src: string;
  alt: string;
  blurLevel?: PortraitBlurLevel;
  className: string;
  onReady?: () => void;
  onError: () => void;
}

export const PortraitCropImage: FC<PortraitCropImageProps> = ({
  src,
  alt,
  blurLevel = 'none',
  className,
  onReady,
  onError,
}) => {
  const [resolved, setResolved] = useState<{ src: string; crop: NormalizedSquareCrop } | null>(
    null,
  );

  const handleLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const crop = resolvePortraitFocalCrop(src, event.currentTarget);
    if (crop != null) setResolved({ src, crop });
    onReady?.();
  };

  const crop = resolved?.src === src ? resolved.crop : getCachedPortraitFocalCrop(src);

  return (
    <span
      className={clsx(
        'bg-surface-default border-border-default relative inline-block shrink-0 overflow-hidden border align-middle',
        className,
      )}
    >
      <img
        crossOrigin="anonymous"
        src={src}
        alt={alt}
        onLoad={handleLoad}
        onError={onError}
        className={clsx(
          'pointer-events-none select-none',
          crop != null ? 'absolute max-w-none' : 'h-full w-full object-cover object-[50%_20%]',
          blurLevel === 'strong' && 'scale-115 blur-[1.5px]',
          blurLevel === 'light' && 'scale-105 blur-[0.75px]',
        )}
        style={crop != null ? cropToImgStyle(crop) : undefined}
      />
    </span>
  );
};
