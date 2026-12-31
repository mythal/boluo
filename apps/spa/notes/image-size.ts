interface ImageSize {
  readonly width: number;
  readonly height: number;
}

/** Keeps text in view next to large images. A chosen width goes beyond it. */
const MAX_DEFAULT_HEIGHT = 400;

/** In CSS pixels, if there is room. */
export const displayWidth = ({ width, height }: ImageSize, chosen: number | null): number =>
  chosen ?? Math.round(width * Math.min(1, MAX_DEFAULT_HEIGHT / height));

/**
 * The sizes of images that loaded before, by media. The editor removes images that are scrolled
 * away and adds them again, and then the text must not jump.
 */
export const knownImageSizes = new Map<string, ImageSize>();
