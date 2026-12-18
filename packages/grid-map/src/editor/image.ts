import { type GridMap, viewableLayers } from '../model';
import { emptySelection } from '../selection';
import { layoutFor } from './layout';
import { drawContent } from './render';
import { computeRulerLayout, drawRulers, rulerHeaderSize } from './rulers';
import { TwemojiCache } from './twemoji';

const PREFERRED_CELL_SIZE = 48;
/** Safari refuses larger canvases. */
const MAX_PIXELS = 16_000_000;
const EMOJI_TIMEOUT_MS = 8_000;

export interface GridMapImageOptions {
  /** Must end with `/`. Without it, emoji use the system font. */
  readonly twemojiBaseUrl?: string;
  /** When false (default), draft layers are hidden and mask layers are opaque. */
  readonly gmMode?: boolean;
}

export const renderGridMapImage = async (
  map: GridMap,
  { twemojiBaseUrl, gmMode = false }: GridMapImageOptions = {},
): Promise<Blob> => {
  const layout = layoutFor(map);
  const unit = layout.mapSize(map, 1);
  const { width: rulerW, height: rulerH } = rulerHeaderSize(map);
  let cellSize = Math.min(
    PREFERRED_CELL_SIZE,
    Math.floor(Math.sqrt(MAX_PIXELS / (unit.width * unit.height))),
  );
  while (
    cellSize > 1 &&
    Math.ceil(rulerW + unit.width * cellSize) * Math.ceil(rulerH + unit.height * cellSize) >
      MAX_PIXELS
  ) {
    cellSize -= 1;
  }
  const { width, height } = layout.mapSize(map, cellSize);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(rulerW + width);
  canvas.height = Math.ceil(rulerH + height);
  const ctx = canvas.getContext('2d');
  if (ctx == null) throw new Error('Canvas is not available');

  const emoji = new TwemojiCache(twemojiBaseUrl);
  const view = { cellSize, x: rulerW, y: rulerH };
  const rulers = computeRulerLayout(map, view, canvas.width, canvas.height);
  const layers = viewableLayers(map, gmMode);
  const draw = () => {
    drawContent(
      ctx,
      layout,
      map,
      view,
      canvas.width,
      canvas.height,
      emoji,
      layers,
      { kind: 'normal' },
      gmMode,
    );
    if (rulers != null) {
      drawRulers(ctx, view, canvas.width, canvas.height, rulers, {
        hover: null,
        selection: emptySelection,
      });
    }
  };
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
