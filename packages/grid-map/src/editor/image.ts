import { type GridMap } from '../model';
import { layoutFor } from './layout';
import { drawContent } from './render';
import { TwemojiCache } from './twemoji';

const PREFERRED_CELL_SIZE = 48;
/** Safari refuses larger canvases. */
const MAX_PIXELS = 16_000_000;
const EMOJI_TIMEOUT_MS = 8_000;

export interface GridMapImageOptions {
  /** Must end with `/`. Without it, emoji use the system font. */
  readonly twemojiBaseUrl?: string;
}

export const renderGridMapImage = async (
  map: GridMap,
  { twemojiBaseUrl }: GridMapImageOptions = {},
): Promise<Blob> => {
  const layout = layoutFor(map);
  const unit = layout.mapSize(map, 1);
  const cellSize = Math.min(
    PREFERRED_CELL_SIZE,
    Math.floor(Math.sqrt(MAX_PIXELS / (unit.width * unit.height))),
  );
  const { width, height } = layout.mapSize(map, cellSize);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  const ctx = canvas.getContext('2d');
  if (ctx == null) throw new Error('Canvas is not available');

  const emoji = new TwemojiCache(twemojiBaseUrl);
  const view = { cellSize, x: 0, y: 0 };
  const draw = () =>
    drawContent(ctx, layout, map, view, canvas.width, canvas.height, emoji, map.layers, null);
  // The first pass requests the emoji the map uses.
  draw();
  await emoji.settled(EMOJI_TIMEOUT_MS);
  draw();

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob == null ? reject(new Error('Could not encode the image')) : resolve(blob)),
      'image/png',
    ),
  );
};
