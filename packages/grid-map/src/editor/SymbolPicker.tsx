import ChevronUp from '@boluo/icons/ChevronUp';
import Ellipsis from '@boluo/icons/Ellipsis';
import SmilePlus from '@boluo/icons/SmilePlus';
import Icon from '@boluo/ui/Icon';
import clsx from 'clsx';
import { type CSSProperties, type FC, type ReactNode, useId } from 'react';
import { useIntl } from 'react-intl';
import { type BoxGlyph, type Rect, boxGlyph, boxShapes } from '../boxDrawing';
import { type GridKind } from '../geometry';
import {
  SYMBOL_COLUMNS,
  type SymbolGroupId,
  type SymbolTarget,
  allowsLines,
  isSymbol,
  symbolGroupsFor,
} from '../presets';
import { isSingleEmoji } from '../text';
import { symbolGroupMessages, uiMessages } from './messages';
import { twemojiUrl } from './twemoji';

interface ToggleProps {
  label: string;
  value: string;
  open: boolean;
  controls: string;
  twemojiBaseUrl: string | undefined;
  onToggle: () => void;
}

export const SymbolToggle: FC<ToggleProps> = ({
  label,
  value,
  open,
  controls,
  twemojiBaseUrl,
  onToggle,
}) => {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className={clsx(
        'border-border-strong flex shrink-0 rounded-sm border p-2',
        open ? 'bg-surface-selectable-selected' : 'hover:bg-surface-selectable-hover',
      )}
    >
      <span className="flex h-5 w-5 items-center justify-center">
        {isSymbol(value) ? (
          <SymbolImage symbol={value} baseUrl={twemojiBaseUrl} />
        ) : (
          <Icon icon={SmilePlus} />
        )}
      </span>
    </button>
  );
};

interface GridProps {
  id: string;
  grid: GridKind;
  target: SymbolTarget;
  current: string;
  recent: readonly string[];
  expanded: ReadonlySet<SymbolGroupId>;
  twemojiBaseUrl: string | undefined;
  onPick: (symbol: string) => void;
  onToggleGroup: (group: SymbolGroupId) => void;
  className?: string;
}

export const SymbolGrid: FC<GridProps> = ({
  id,
  grid,
  target,
  expanded,
  current,
  recent,
  twemojiBaseUrl,
  onPick,
  onToggleGroup,
  className,
}) => {
  const intl = useIntl();
  const option = (symbol: string) => (
    <SymbolOption
      key={symbol}
      symbol={symbol}
      current={current === symbol}
      baseUrl={twemojiBaseUrl}
      onPick={onPick}
    />
  );
  const lines = allowsLines(grid, target);
  const shownRecent = lines ? recent : recent.filter((symbol) => boxGlyph(symbol) == null);
  return (
    <div id={id} className={clsx('flex flex-col gap-3', className)}>
      {shownRecent.length > 0 && (
        <SymbolGroupSection title={intl.formatMessage(uiMessages.recentSymbols)}>
          <SymbolRows>{shownRecent.map(option)}</SymbolRows>
        </SymbolGroupSection>
      )}
      {symbolGroupsFor(grid, target).map((group) => {
        const title = intl.formatMessage(symbolGroupMessages[group.id]);
        const open = expanded.has(group.id);
        const rows = Math.ceil((group.symbols.length + 1) / SYMBOL_COLUMNS);
        return (
          <SymbolGroupSection key={group.id} title={title}>
            <SymbolRows>
              {group.symbols.map(option)}
              <ExpandToggle
                group={title}
                open={open}
                style={{ gridRow: rows, gridColumn: SYMBOL_COLUMNS }}
                onToggle={() => onToggleGroup(group.id)}
              />
            </SymbolRows>
            {open && <SymbolRows>{group.more.map(option)}</SymbolRows>}
          </SymbolGroupSection>
        );
      })}
    </div>
  );
};

const SymbolGroupSection: FC<{ title: string; children: ReactNode }> = ({ title, children }) => (
  <section className="flex flex-col gap-0.5">
    <h4 className="text-text-secondary mb-0.5 text-xs">{title}</h4>
    {children}
  </section>
);

const SymbolRows: FC<{ children: ReactNode }> = ({ children }) => (
  <div
    className="grid gap-0.5"
    style={{ gridTemplateColumns: `repeat(${SYMBOL_COLUMNS}, minmax(0, 1fr))` }}
  >
    {children}
  </div>
);

interface OptionProps {
  symbol: string;
  current: boolean;
  baseUrl: string | undefined;
  onPick: (symbol: string) => void;
}

const SymbolOption: FC<OptionProps> = ({ symbol, current, baseUrl, onPick }) => (
  <button
    type="button"
    aria-label={symbol}
    aria-pressed={current}
    onClick={() => onPick(symbol)}
    className={clsx(
      'flex h-7 items-center justify-center rounded-sm',
      current ? 'bg-surface-selectable-selected' : 'hover:bg-surface-selectable-hover',
    )}
  >
    <SymbolImage symbol={symbol} baseUrl={baseUrl} />
  </button>
);

const ExpandToggle: FC<{
  group: string;
  open: boolean;
  style: CSSProperties;
  onToggle: () => void;
}> = ({ group, open, style, onToggle }) => {
  const intl = useIntl();
  const label = open
    ? intl.formatMessage({ defaultMessage: 'Show fewer {group}' }, { group })
    : intl.formatMessage({ defaultMessage: 'Show all {group}' }, { group });
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={open}
      onClick={onToggle}
      style={style}
      className="text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary flex h-7 items-center justify-center rounded-sm"
    >
      <Icon icon={open ? ChevronUp : Ellipsis} />
    </button>
  );
};

const SymbolImage: FC<{ symbol: string; baseUrl: string | undefined }> = ({ symbol, baseUrl }) => {
  const glyph = boxGlyph(symbol);
  if (glyph != null) return <LinePreview glyph={glyph} />;
  if (baseUrl == null || !isSingleEmoji(symbol)) {
    return <span className="text-lg leading-none">{symbol}</span>;
  }
  return (
    <img
      src={twemojiUrl(baseUrl, symbol)}
      alt={symbol}
      draggable={false}
      className="h-5 w-5"
      loading="lazy"
    />
  );
};

const PREVIEW_SIZE = 20;

const rectKey = ({ x, y, width, height }: Rect) => `${x},${y},${width},${height}`;

const LinePreview: FC<{ glyph: BoxGlyph }> = ({ glyph }) => {
  const maskId = useId();
  const { fill, cut, arc, segments, lineWidth } = boxShapes(glyph, PREVIEW_SIZE);
  return (
    <svg
      viewBox={`0 0 ${PREVIEW_SIZE} ${PREVIEW_SIZE}`}
      aria-hidden
      className="border-border-strong h-5 w-5 border border-dashed"
    >
      {cut.length > 0 && (
        <mask id={maskId}>
          <rect width={PREVIEW_SIZE} height={PREVIEW_SIZE} fill="white" />
          {cut.map((rect) => (
            <rect key={rectKey(rect)} {...rect} fill="black" />
          ))}
        </mask>
      )}
      <g fill="currentColor" mask={cut.length > 0 ? `url(#${maskId})` : undefined}>
        {fill.map((rect) => (
          <rect key={rectKey(rect)} {...rect} />
        ))}
      </g>
      {segments.map((segment) => (
        <line
          key={`${segment.x1},${segment.y1}`}
          {...segment}
          stroke="currentColor"
          strokeWidth={lineWidth}
        />
      ))}
      {arc != null && <circle {...arc} fill="none" stroke="currentColor" strokeWidth={lineWidth} />}
    </svg>
  );
};
