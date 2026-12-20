import clsx from 'clsx';
import { type FC } from 'react';
import { type GridKind } from '../geometry';
import { type Cell } from '../model';
import { isSingleEmoji, splitCellText } from '../text';
import { LINE_HEIGHT, cellTextLayout } from './cellText';
import { DEFAULT_TEXT, MAP_BACKGROUND } from './halo';
import { layoutFor } from './layout';
import { twemojiUrl } from './twemoji';

interface CellSwatchProps {
  readonly grid: GridKind;
  readonly cell: Cell;
  readonly twemojiBaseUrl?: string;
  readonly size: number;
  readonly className?: string;
}

const POINTY_HEX_POINTS = '50,3 93,26.5 93,73.5 50,97 7,73.5 7,26.5';
const FLAT_HEX_POINTS = '26.5,7 73.5,7 97,50 73.5,93 26.5,93 3,50';

export const CellSwatch: FC<CellSwatchProps> = ({
  grid,
  cell,
  twemojiBaseUrl,
  size,
  className,
}) => {
  const { inline } = splitCellText(cell.text);
  const bg = cell.bg ?? MAP_BACKGROUND;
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
