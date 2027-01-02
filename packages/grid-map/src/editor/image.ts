import { type MapNote, collectMapNotes, formatNoteMeta, splitNoteDetail } from '../notes';
import { type GridMap, viewableLayers } from '../model';
import { emptySelection } from '../selection';
import { graphemes } from '../text';
import { canvasToPng } from './canvas';
import { MAP_BACKGROUND } from './halo';
import { FONT_FAMILY, layoutFor } from './layout';
import { drawContent, drawNoteSwatch } from './render';
import { computeRulerLayout, drawRulers, rulerHeaderSize } from './rulers';
import { TwemojiCache } from './twemoji';

const PREFERRED_CELL_SIZE = 48;
/** Safari refuses larger canvases. */
const MAX_PIXELS = 16_000_000;
const EMOJI_TIMEOUT_MS = 8_000;

const NOTES_MIN_WIDTH = 420;
const NOTES_PADDING = 16;
const NOTES_COL_GAP = 16;
const NOTES_ROW_GAP = 10;
const NOTES_SWATCH_SIZE = 28;
const NOTES_SWATCH_GAP = 10;
const NOTES_FONT_SIZE = 14;
const NOTES_LINE_HEIGHT = 20;
const NOTES_META_FONT_SIZE = 12;
const NOTES_META_GAP = 8;

export interface GridMapImageOptions {
  /** Must end with `/`. Without it, emoji use the system font. */
  readonly twemojiBaseUrl?: string;
  /** When false (default), draft layers are hidden and mask layers are opaque. */
  readonly gmMode?: boolean;
  /** When false, map notes are omitted and do not widen small maps. Defaults to true. */
  readonly includeNotes?: boolean;
}

interface WrappedNoteLine {
  readonly text: string;
  readonly kind: 'title' | 'body' | 'plain';
}

interface WrappedNoteItem {
  readonly note: MapNote;
  readonly meta: string;
  readonly lines: readonly WrappedNoteLine[];
  readonly height: number;
}

interface NoteRow {
  readonly items: readonly WrappedNoteItem[];
  readonly height: number;
}

const wrapParagraph = (
  ctx: CanvasRenderingContext2D,
  paragraph: string,
  firstMaxWidth: number,
  restMaxWidth: number,
): string[] => {
  if (paragraph === '') return [''];
  const chars = graphemes(paragraph);
  const lines: string[] = [];
  let line = '';
  let maxWidth = firstMaxWidth;
  for (const ch of chars) {
    const next = line + ch;
    if (line !== '' && ctx.measureText(next).width > maxWidth) {
      // Break at the last ASCII space inside the current line when available.
      const lastSpace = line.lastIndexOf(' ');
      if (lastSpace > 0 && ch !== ' ') {
        lines.push(line.slice(0, lastSpace));
        line = line.slice(lastSpace + 1) + ch;
      } else {
        lines.push(line);
        line = ch === ' ' ? '' : ch;
      }
      maxWidth = restMaxWidth;
    } else {
      line = next;
    }
  }
  if (line !== '' || lines.length === 0) lines.push(line);
  return lines;
};

const layoutNotesFooter = (
  ctx: CanvasRenderingContext2D,
  grid: GridMap['grid'],
  notes: readonly MapNote[],
  canvasWidth: number,
) => {
  if (notes.length === 0) return { colWidth: 0, rows: [] as NoteRow[], height: 0 };
  const preferredCols = canvasWidth >= 960 ? 3 : canvasWidth >= 560 ? 2 : 1;
  const cols = Math.min(preferredCols, notes.length);
  const innerWidth = canvasWidth - NOTES_PADDING * 2;
  const colWidth = (innerWidth - NOTES_COL_GAP * (cols - 1)) / cols;
  const textWidth = Math.max(80, colWidth - NOTES_SWATCH_SIZE - NOTES_SWATCH_GAP);

  const items: WrappedNoteItem[] = notes.map((note) => {
    const meta = formatNoteMeta(grid, note);
    ctx.font = `500 ${NOTES_META_FONT_SIZE}px ${FONT_FAMILY}`;
    const metaWidth = ctx.measureText(meta).width + NOTES_META_GAP;
    const firstLineWidth = Math.max(48, textWidth - metaWidth);
    const { title, body } = splitNoteDetail(note.text.detail);
    const lines: WrappedNoteLine[] = [];
    const pushParagraph = (paragraph: string, kind: WrappedNoteLine['kind']) => {
      ctx.font = `${kind === 'title' ? '600' : '400'} ${NOTES_FONT_SIZE}px ${FONT_FAMILY}`;
      const firstWidth = lines.length === 0 ? firstLineWidth : textWidth;
      for (const text of wrapParagraph(ctx, paragraph, firstWidth, textWidth)) {
        lines.push({ text, kind });
      }
    };
    if (body == null) {
      pushParagraph(title, 'plain');
    } else {
      if (title !== '') pushParagraph(title, 'title');
      if (body !== '') {
        for (const paragraph of body.split('\n')) {
          pushParagraph(paragraph, 'body');
        }
      }
    }
    const height = Math.max(NOTES_SWATCH_SIZE, lines.length * NOTES_LINE_HEIGHT);
    return { note, meta, lines, height };
  });

  const rows: NoteRow[] = [];
  let totalHeight = NOTES_PADDING * 2 + 1;
  for (let i = 0; i < items.length; i += cols) {
    const rowItems = items.slice(i, i + cols);
    const height = Math.max(...rowItems.map((item) => item.height));
    rows.push({ items: rowItems, height });
    totalHeight += height + (i > 0 ? NOTES_ROW_GAP : 0);
  }
  return { colWidth, rows, height: Math.ceil(totalHeight) };
};

const drawNotesFooter = (
  ctx: CanvasRenderingContext2D,
  grid: GridMap['grid'],
  top: number,
  canvasWidth: number,
  layoutInfo: ReturnType<typeof layoutNotesFooter>,
  emoji: TwemojiCache,
) => {
  if (layoutInfo.rows.length === 0) return;
  ctx.save();
  ctx.fillStyle = '#f9fafb';
  ctx.fillRect(0, top, canvasWidth, layoutInfo.height);
  ctx.strokeStyle = '#e5e7eb';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, top + 0.5);
  ctx.lineTo(canvasWidth, top + 0.5);
  ctx.stroke();

  let y = top + NOTES_PADDING + 1;
  for (const row of layoutInfo.rows) {
    row.items.forEach((item, colIndex) => {
      const x = NOTES_PADDING + colIndex * (layoutInfo.colWidth + NOTES_COL_GAP);
      drawNoteSwatch(ctx, grid, item.note.cell, x, y, NOTES_SWATCH_SIZE, emoji);
      const textX = x + NOTES_SWATCH_SIZE + NOTES_SWATCH_GAP;
      const rightX = x + layoutInfo.colWidth;
      ctx.textBaseline = 'top';
      ctx.textAlign = 'right';
      ctx.font = `500 ${NOTES_META_FONT_SIZE}px ${FONT_FAMILY}`;
      ctx.fillStyle = '#6b7280';
      ctx.fillText(item.meta, rightX, y + 2);

      ctx.textAlign = 'left';
      item.lines.forEach((line, lineIndex) => {
        ctx.font = `${line.kind === 'title' ? '600' : '400'} ${NOTES_FONT_SIZE}px ${FONT_FAMILY}`;
        ctx.fillStyle = line.kind === 'body' ? '#4b5563' : '#111827';
        ctx.fillText(line.text, textX, y + lineIndex * NOTES_LINE_HEIGHT + 1);
      });
    });
    y += row.height + NOTES_ROW_GAP;
  }
  ctx.restore();
};

export const renderGridMapImage = async (
  map: GridMap,
  { twemojiBaseUrl, gmMode = false, includeNotes = true }: GridMapImageOptions = {},
): Promise<Blob> => {
  const layout = layoutFor(map);
  const unit = layout.mapSize(map, 1);
  const { width: rulerW, height: rulerH } = rulerHeaderSize(map);
  const layers = viewableLayers(map, gmMode);
  const notes = includeNotes ? collectMapNotes(layers, gmMode, map.grid) : [];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (ctx == null) throw new Error('Canvas is not available');

  let cellSize = Math.min(
    PREFERRED_CELL_SIZE,
    Math.floor(Math.sqrt(MAX_PIXELS / (unit.width * unit.height))),
  );
  const gridDimensions = (size: number) => {
    const mapPx = layout.mapSize(map, size);
    const gridWidth = Math.ceil(rulerW + mapPx.width);
    const gridHeight = Math.ceil(rulerH + mapPx.height);
    const canvasWidth = notes.length > 0 ? Math.max(gridWidth, NOTES_MIN_WIDTH) : gridWidth;
    return { gridWidth, gridHeight, canvasWidth };
  };
  const computeDimensions = (size: number) => {
    const grid = gridDimensions(size);
    const footer = layoutNotesFooter(ctx, map.grid, notes, grid.canvasWidth);
    return { ...grid, canvasHeight: grid.gridHeight + footer.height, footer };
  };
  // Wrapping the notes is slow, so first rule out sizes where the grid alone is too large.
  for (; cellSize > 1; cellSize -= 1) {
    const { canvasWidth, gridHeight } = gridDimensions(cellSize);
    if (canvasWidth * gridHeight <= MAX_PIXELS) break;
  }
  let dims = computeDimensions(cellSize);
  while (cellSize > 1 && dims.canvasWidth * dims.canvasHeight > MAX_PIXELS) {
    cellSize -= 1;
    dims = computeDimensions(cellSize);
  }
  canvas.width = dims.canvasWidth;
  canvas.height = dims.canvasHeight;

  const emoji = new TwemojiCache(twemojiBaseUrl);
  const view = { cellSize, x: rulerW, y: rulerH };
  const rulers = computeRulerLayout(map, view, dims.gridWidth, dims.gridHeight);
  const draw = () => {
    ctx.fillStyle = MAP_BACKGROUND;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawContent(ctx, {
      layout,
      map,
      view,
      width: dims.gridWidth,
      height: dims.gridHeight,
      emoji,
      layers,
      presentation: { kind: 'normal' },
      gmMode,
    });
    if (rulers != null) {
      drawRulers(ctx, view, dims.gridWidth, dims.gridHeight, rulers, {
        hover: null,
        selection: emptySelection,
      });
    }
    drawNotesFooter(ctx, map.grid, dims.gridHeight, canvas.width, dims.footer, emoji);
  };
  // The first pass requests the emoji the map and notes use.
  draw();
  await emoji.settlesWithin(EMOJI_TIMEOUT_MS);
  draw();

  return canvasToPng(canvas);
};
