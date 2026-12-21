import BrickWall from '@boluo/icons/BrickWall';
import Flag from '@boluo/icons/Flag';
import History from '@boluo/icons/History';
import Mountain from '@boluo/icons/Mountain';
import Package from '@boluo/icons/Package';
import PawPrint from '@boluo/icons/PawPrint';
import Sparkles from '@boluo/icons/Sparkles';
import SmilePlus from '@boluo/icons/SmilePlus';
import Icon from '@boluo/ui/Icon';
import clsx from 'clsx';
import {
  type FC,
  type ReactNode,
  type Ref,
  type RefObject,
  useId,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
import { isSingleEmoji, splitCellText } from '../text';
import { symbolGroupMessages, uiMessages } from './messages';
import { twemojiUrl } from './twemoji';
import { Tooltip } from './Tooltip';

interface ToggleProps {
  grid: GridKind;
  target: SymbolTarget;
  label: string;
  value: string;
  open: boolean;
  controls: string;
  twemojiBaseUrl: string | undefined;
  onToggle: () => void;
  ref?: Ref<HTMLButtonElement>;
}

export const SymbolToggle: FC<ToggleProps> = ({
  grid,
  target,
  label,
  value,
  open,
  controls,
  twemojiBaseUrl,
  onToggle,
  ref,
}) => {
  const preview = target === 'text' ? splitCellText(value, grid).inline : value;
  return (
    <Tooltip label={label} disabled={open}>
      <button
        ref={ref}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={controls}
        onClick={onToggle}
        className={clsx(
          'border-border-strong flex shrink-0 rounded-sm border p-2',
          open ? 'bg-surface-selectable-selected' : 'hover:bg-surface-selectable-hover',
        )}
      >
        <span className="flex h-5 w-5 items-center justify-center">
          {isSymbol(preview, target) ? (
            <SymbolImage symbol={preview} baseUrl={twemojiBaseUrl} />
          ) : (
            <Icon icon={SmilePlus} />
          )}
        </span>
      </button>
    </Tooltip>
  );
};

type Category = 'recent' | SymbolGroupId;

const categoryIcons = {
  recent: <Icon icon={History} />,
  line: <Icon icon={BrickWall} />,
  terrain: <Icon icon={Mountain} />,
  object: <Icon icon={Package} />,
  effect: <Icon icon={Sparkles} />,
  creature: <Icon icon={PawPrint} />,
  marker: <Icon icon={Flag} />,
} satisfies Record<Category, ReactNode>;

// Anchor to a section so adding a row of recent symbols keeps the same symbols in view.
export type SymbolPositions = Partial<Record<SymbolTarget, { category: Category; offset: number }>>;

interface GridProps {
  id: string;
  grid: GridKind;
  target: SymbolTarget;
  current: string;
  recent: readonly string[];
  positionsRef: RefObject<SymbolPositions>;
  twemojiBaseUrl: string | undefined;
  onPick: (symbol: string) => void;
  className?: string;
}

export const SymbolGrid: FC<GridProps> = ({
  id,
  grid,
  target,
  current,
  recent,
  positionsRef,
  twemojiBaseUrl,
  onPick,
  className,
}) => {
  const intl = useIntl();
  const currentSymbol = target === 'text' ? splitCellText(current, grid).inline : current;
  const list = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLDivElement>(null);
  const sections = useRef(new Map<Category, HTMLElement>());
  const [active, setActive] = useState<Category | null>(null);
  const groups = useMemo(() => {
    const symbols = allowsLines(grid, target) ? recent : recent.filter((s) => boxGlyph(s) == null);
    return [{ id: 'recent' as const, symbols }, ...symbolGroupsFor(grid, target)];
  }, [grid, target, recent]);
  const title = (category: Category) =>
    intl.formatMessage(
      category === 'recent' ? uiMessages.recentSymbols : symbolGroupMessages[category],
    );

  const trackScroll = useCallback(() => {
    const node = list.current;
    if (!node) return;
    for (let i = groups.length - 1; i >= 0; i--) {
      const category = groups[i]!.id;
      const section = sections.current.get(category);
      if (!section || section.offsetTop > node.scrollTop + 1) continue;
      positionsRef.current[target] = { category, offset: node.scrollTop - section.offsetTop };
      setActive(category);
      break;
    }
  }, [groups, positionsRef, target]);

  useLayoutEffect(() => {
    const node = list.current;
    if (!node) return;
    const saved = positionsRef.current[target];
    const section = saved && sections.current.get(saved.category);
    node.scrollTop = saved && section ? section.offsetTop + saved.offset : 0;
    trackScroll();
    const observer = new ResizeObserver(trackScroll);
    observer.observe(node);
    return () => observer.disconnect();
  }, [target, positionsRef, trackScroll]);

  useLayoutEffect(() => {
    list.current?.parentElement?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [target]);

  useLayoutEffect(() => {
    const strip = nav.current;
    const button = strip?.querySelector<HTMLElement>('[aria-current]');
    if (!strip || !button) return;
    const right = button.offsetLeft + button.offsetWidth;
    if (button.offsetLeft < strip.scrollLeft) strip.scrollLeft = button.offsetLeft;
    else if (right > strip.scrollLeft + strip.clientWidth)
      strip.scrollLeft = right - strip.clientWidth;
  }, [active]);

  return (
    <div id={id} className={clsx('flex min-w-0 flex-col gap-1', className)}>
      <div
        ref={nav}
        className="border-border-subtle relative flex shrink-0 [scrollbar-width:none] overflow-x-auto border-b"
      >
        {groups.map(({ id: category, symbols }) => (
          <button
            type="button"
            key={category}
            title={title(category)}
            aria-label={title(category)}
            aria-current={active === category ? 'location' : undefined}
            disabled={symbols.length === 0}
            className={clsx(
              'flex h-8 min-w-7 flex-1 cursor-pointer items-center justify-center border-b-2 text-base disabled:cursor-default disabled:opacity-35',
              active === category
                ? 'border-action-primary-bg text-text-primary'
                : 'text-text-secondary enabled:hover:bg-surface-selectable-hover border-transparent',
            )}
            onClick={() => {
              const section = sections.current.get(category);
              if (section)
                list.current?.scrollTo({
                  top: section.offsetTop,
                  behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                    ? 'instant'
                    : 'smooth',
                });
            }}
          >
            {categoryIcons[category]}
          </button>
        ))}
      </div>
      <div
        ref={list}
        onScroll={trackScroll}
        className="relative h-60 max-h-[35dvh] scroll-pt-6 [scrollbar-width:thin] overflow-y-auto overscroll-contain [overflow-anchor:none]"
      >
        {groups.map(
          ({ id: category, symbols }) =>
            symbols.length > 0 && (
              <section
                key={category}
                ref={(node) => {
                  if (!node) return;
                  sections.current.set(category, node);
                  return () => {
                    sections.current.delete(category);
                  };
                }}
                className="pb-2 last:min-h-full last:pb-0"
              >
                <h4 className="bg-surface-unit text-text-secondary sticky top-0 z-10 flex h-6 items-center text-xs font-medium">
                  {title(category)}
                </h4>
                <div
                  className="grid gap-0.5"
                  style={{ gridTemplateColumns: `repeat(${SYMBOL_COLUMNS}, minmax(0, 1fr))` }}
                >
                  {symbols.map((symbol) => (
                    <SymbolOption
                      key={symbol}
                      symbol={symbol}
                      current={currentSymbol === symbol}
                      baseUrl={twemojiBaseUrl}
                      onPick={onPick}
                      startRow={category === 'line' && symbol === '┏'}
                    />
                  ))}
                </div>
              </section>
            ),
        )}
      </div>
    </div>
  );
};

interface OptionProps {
  startRow: boolean;
  symbol: string;
  current: boolean;
  baseUrl: string | undefined;
  onPick: (symbol: string) => void;
}

const SymbolOption: FC<OptionProps> = ({ symbol, current, baseUrl, onPick, startRow }) => (
  <button
    type="button"
    aria-label={symbol}
    aria-pressed={current}
    onClick={() => onPick(symbol)}
    className={clsx(
      'flex h-7 items-center justify-center rounded-sm',
      startRow && 'col-start-1',
      current ? 'bg-surface-selectable-selected' : 'hover:bg-surface-selectable-hover',
    )}
  >
    <SymbolImage symbol={symbol} baseUrl={baseUrl} />
  </button>
);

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
