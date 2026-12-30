import { useMapDisplay } from './display';
import clsx from 'clsx';
import { type FC, useId } from 'react';
import { type GridKind } from '../geometry';
import { type Cell } from '../model';
import { isSingleEmoji, splitCellText } from '../text';
import { LINE_HEIGHT, cellTextLayout } from './cellText';
import { computeFacingBands } from './facingBands';
import { DEFAULT_TEXT, MAP_BACKGROUND, facingColor } from './halo';
import { type Pixel, layoutFor } from './layout';
import { twemojiUrl } from './twemoji';

interface CellSwatchProps {
  readonly hasMappedColors?: boolean;
  readonly grid: GridKind;
  readonly cell: Cell;
  readonly twemojiBaseUrl?: string;
  readonly size: number;
  readonly className?: string;
}

const SQUARE_CORNERS: readonly Pixel[] = [
  { x: 2, y: 2 },
  { x: 98, y: 2 },
  { x: 98, y: 98 },
  { x: 2, y: 98 },
];
const POINTY_HEX_CORNERS: readonly Pixel[] = [
  { x: 50, y: 3 },
  { x: 93, y: 26.5 },
  { x: 93, y: 73.5 },
  { x: 50, y: 97 },
  { x: 7, y: 73.5 },
  { x: 7, y: 26.5 },
];
const FLAT_HEX_CORNERS: readonly Pixel[] = [
  { x: 26.5, y: 7 },
  { x: 73.5, y: 7 },
  { x: 97, y: 50 },
  { x: 73.5, y: 93 },
  { x: 26.5, y: 93 },
  { x: 3, y: 50 },
];
const SWATCH_VIEWBOX = 100;
const MIN_SWATCH_FACING_SIZE = 16;
const SWATCH_CENTER: Pixel = { x: SWATCH_VIEWBOX / 2, y: SWATCH_VIEWBOX / 2 };

const svgPoints = (points: readonly Pixel[]): string =>
  points.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

const POINTY_HEX_POINTS = svgPoints(POINTY_HEX_CORNERS);
const FLAT_HEX_POINTS = svgPoints(FLAT_HEX_CORNERS);

const swatchCornersFor = (grid: GridKind): readonly Pixel[] => {
  switch (grid) {
    case 'square':
      return SQUARE_CORNERS;
    case 'hex':
      return POINTY_HEX_CORNERS;
    case 'flat-hex':
      return FLAT_HEX_CORNERS;
  }
};

export const CellSwatch: FC<CellSwatchProps> = ({
  grid,
  cell: source,
  hasMappedColors,
  twemojiBaseUrl,
  size,
  className,
}) => {
  const display = useMapDisplay();
  const cell = hasMappedColors ? source : display.cell(source);
  const clipId = useId();
  const { inline, facing } = splitCellText(cell.text, grid);
  const bg = cell.bg ?? MAP_BACKGROUND;
  const facingSizePx = Math.max(size, MIN_SWATCH_FACING_SIZE);
  const facingBands =
    facing == null
      ? null
      : computeFacingBands(
          grid,
          facing,
          swatchCornersFor(grid),
          SWATCH_CENTER,
          facingSizePx,
          SWATCH_VIEWBOX / facingSizePx,
        );
  const hasBadge = cell.badge !== '';
  const emojiImage =
    twemojiBaseUrl != null && isSingleEmoji(inline) ? twemojiUrl(twemojiBaseUrl, inline) : null;
  const text =
    inline === '' || emojiImage != null
      ? null
      : cellTextLayout(inline, layoutFor({ grid }).textArea(size), hasBadge);
  const emojiSize = Math.round(size * (grid === 'square' ? 0.64 : 0.56));
  const badgeEmoji = hasBadge && isSingleEmoji(cell.badge);

  return (
    <span
      aria-hidden
      className={clsx(
        'relative inline-flex shrink-0 items-center justify-center select-none',
        className,
      )}
      style={{ width: size, height: size }}
    >
      {grid === 'square' ? (
        <span
          className="absolute inset-0 rounded-[4px] border border-black/15"
          style={{ backgroundColor: bg }}
        />
      ) : (
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
          <polygon
            points={grid === 'flat-hex' ? FLAT_HEX_POINTS : POINTY_HEX_POINTS}
            fill={bg}
            stroke="rgba(15, 23, 42, 0.22)"
            strokeWidth="4"
          />
        </svg>
      )}
      {facingBands != null && (
        <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full">
          <defs>
            <clipPath id={clipId}>
              {grid === 'square' ? (
                <rect x="2" y="2" width="96" height="96" rx="12" />
              ) : (
                <polygon points={grid === 'flat-hex' ? FLAT_HEX_POINTS : POINTY_HEX_POINTS} />
              )}
            </clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`} fill="none" stroke={facingColor(cell.fg, bg)}>
            {[facingBands.edge, ...facingBands.bands].map((stroke) => (
              <polyline
                key={stroke.alpha}
                points={svgPoints(stroke.points)}
                strokeWidth={stroke.width}
                strokeOpacity={stroke.alpha}
                strokeLinecap={stroke.cap}
                strokeLinejoin={stroke.join}
              />
            ))}
          </g>
        </svg>
      )}
      {emojiImage != null && (
        <img
          src={emojiImage}
          alt=""
          draggable={false}
          className="relative"
          style={{ width: emojiSize, height: emojiSize }}
        />
      )}
      {text != null && (
        <span
          className="relative text-center font-medium whitespace-pre"
          style={{
            color: cell.fg ?? DEFAULT_TEXT,
            fontSize: text.fontSize,
            lineHeight: LINE_HEIGHT,
            bottom: text.rise,
          }}
        >
          {text.lines.join('\n')}
        </span>
      )}
      {hasBadge && (
        <span
          className={clsx(
            'absolute right-0 bottom-0 flex translate-x-0.5 translate-y-0.5 items-center justify-center rounded-full border leading-none font-semibold',
            badgeEmoji
              ? 'border-[#111827]/85 bg-white p-[1px]'
              : 'border-white/90 bg-[#111827]/90 px-1 text-white',
          )}
          style={{
            minWidth: 12,
            height: 12,
            fontSize: 8,
          }}
        >
          {badgeEmoji && twemojiBaseUrl != null ? (
            <img
              src={twemojiUrl(twemojiBaseUrl, cell.badge)}
              alt=""
              draggable={false}
              className="h-2 w-2"
            />
          ) : (
            cell.badge
          )}
        </span>
      )}
    </span>
  );
};
