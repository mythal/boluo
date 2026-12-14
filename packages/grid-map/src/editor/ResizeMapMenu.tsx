import {
  FloatingFocusManager,
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from '@floating-ui/react';
import { Button } from '@boluo/ui/Button';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { TextInput } from '@boluo/ui/TextInput';
import clsx from 'clsx';
import { type FC, type FormEvent, useId, useMemo, useState } from 'react';
import { useIntl } from 'react-intl';
import { type GridMap, MAX_MAP_SIZE, isValidMapDimension } from '../model';
import {
  DEFAULT_RESIZE_ANCHOR,
  type ResizeAnchor,
  type ResizeAnchorX,
  type ResizeAnchorY,
  countCroppedCells,
} from '../operations';
import { resizeMessages } from './messages';
import { Tooltip } from './Tooltip';

const ANCHORS: readonly {
  readonly x: ResizeAnchorX;
  readonly y: ResizeAnchorY;
  readonly label: keyof typeof resizeMessages;
}[] = [
  { x: 'left', y: 'top', label: 'anchorTopLeft' },
  { x: 'center', y: 'top', label: 'anchorTop' },
  { x: 'right', y: 'top', label: 'anchorTopRight' },
  { x: 'left', y: 'center', label: 'anchorLeft' },
  { x: 'center', y: 'center', label: 'anchorCenter' },
  { x: 'right', y: 'center', label: 'anchorRight' },
  { x: 'left', y: 'bottom', label: 'anchorBottomLeft' },
  { x: 'center', y: 'bottom', label: 'anchorBottom' },
  { x: 'right', y: 'bottom', label: 'anchorBottomRight' },
];

const ANCHOR_INDEX_X: Record<ResizeAnchorX, number> = { left: 0, center: 1, right: 2 };
const ANCHOR_INDEX_Y: Record<ResizeAnchorY, number> = { top: 0, center: 1, bottom: 2 };

const DIRECTION_ARROWS: Readonly<Record<string, string>> = {
  '0,-1': '↑',
  '0,1': '↓',
  '-1,0': '←',
  '1,0': '→',
  '1,-1': '↗',
  '1,1': '↘',
  '-1,1': '↙',
  '-1,-1': '↖',
};

const anchorCellArrow = (
  cell: ResizeAnchor,
  selected: ResizeAnchor,
  dw: number,
  dh: number,
): string | null => {
  const rx = ANCHOR_INDEX_X[cell.x] - ANCHOR_INDEX_X[selected.x];
  const ry = ANCHOR_INDEX_Y[cell.y] - ANCHOR_INDEX_Y[selected.y];
  if (Math.abs(rx) > 1 || Math.abs(ry) > 1) return null;
  if (rx !== 0 && dw === 0) return null;
  if (ry !== 0 && dh === 0) return null;
  const dirX = rx === 0 ? 0 : dw > 0 ? rx : -rx;
  const dirY = ry === 0 ? 0 : dh > 0 ? ry : -ry;
  return DIRECTION_ARROWS[`${dirX},${dirY}`] ?? null;
};

const parseDimension = (text: string): number | null => {
  if (!/^\d+$/.test(text.trim())) return null;
  const value = Number(text.trim());
  return isValidMapDimension(value) ? value : null;
};

interface Props {
  readonly map: GridMap;
  readonly onResize: (width: number, height: number, anchor: ResizeAnchor) => void;
  readonly onClose: () => void;
}

export const ResizeMapMenu: FC<Props> = ({ map, onResize, onClose }) => {
  const intl = useIntl();
  const widthId = useId();
  const heightId = useId();
  const [open, setOpen] = useState(false);
  const [widthText, setWidthText] = useState(() => String(map.width));
  const [heightText, setHeightText] = useState(() => String(map.height));
  const [anchor, setAnchor] = useState<ResizeAnchor>(DEFAULT_RESIZE_ANCHOR);

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (next) {
      setWidthText(String(map.width));
      setHeightText(String(map.height));
      setAnchor(DEFAULT_RESIZE_ANCHOR);
    } else {
      onClose();
    }
  };

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: changeOpen,
    placement: 'top-end',
    middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context),
    useDismiss(context),
    useRole(context, { role: 'dialog' }),
  ]);

  const parsedWidth = parseDimension(widthText);
  const parsedHeight = parseDimension(heightText);
  const changed =
    parsedWidth != null &&
    parsedHeight != null &&
    (parsedWidth !== map.width || parsedHeight !== map.height);

  const croppedCount = useMemo(() => {
    if (!open || parsedWidth == null || parsedHeight == null) return 0;
    return countCroppedCells(map, parsedWidth, parsedHeight, anchor);
  }, [open, map, parsedWidth, parsedHeight, anchor]);

  const title = intl.formatMessage(resizeMessages.title);
  const buttonLabel = `${title} (${map.width}×${map.height})`;
  const selectedAnchor = ANCHORS.find((item) => item.x === anchor.x && item.y === anchor.y)!;
  const dw = (parsedWidth ?? map.width) - map.width;
  const dh = (parsedHeight ?? map.height) - map.height;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!changed) return;
    onResize(parsedWidth, parsedHeight, anchor);
    changeOpen(false);
  };

  return (
    <>
      <Tooltip label={buttonLabel} placement="top-end" disabled={open}>
        <PaneHeaderButton
          ref={setReference}
          active={open}
          aria-label={buttonLabel}
          className="px-2 text-xs whitespace-nowrap tabular-nums"
          {...getReferenceProps()}
        >
          {map.width}×{map.height}
        </PaneHeaderButton>
      </Tooltip>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} returnFocus={false}>
            <FloatingBox
              ref={setFloating}
              style={floatingStyles}
              aria-label={title}
              className="w-56 max-w-[calc(100vw-16px)] p-3 text-sm"
              {...getFloatingProps()}
            >
              <form onSubmit={handleSubmit} className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-text-secondary text-xs font-semibold">{title}</h3>
                  <span className="text-text-muted text-xs tabular-nums">
                    {map.width}×{map.height}
                  </span>
                </div>
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-x-1.5 gap-y-1">
                  <label htmlFor={widthId} className="text-text-secondary text-xs">
                    {intl.formatMessage(resizeMessages.width)}
                  </label>
                  <span aria-hidden />
                  <label htmlFor={heightId} className="text-text-secondary text-xs">
                    {intl.formatMessage(resizeMessages.height)}
                  </label>
                  <TextInput
                    id={widthId}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={MAX_MAP_SIZE}
                    step={1}
                    value={widthText}
                    onFocus={(event) => event.currentTarget.select()}
                    onChange={(event) => setWidthText(event.currentTarget.value)}
                    className="w-full py-1! text-right text-sm tabular-nums"
                  />
                  <span className="text-text-muted text-xs select-none" aria-hidden>
                    ×
                  </span>
                  <TextInput
                    id={heightId}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={MAX_MAP_SIZE}
                    step={1}
                    value={heightText}
                    onFocus={(event) => event.currentTarget.select()}
                    onChange={(event) => setHeightText(event.currentTarget.value)}
                    className="w-full py-1! text-right text-sm tabular-nums"
                  />
                </div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-col gap-0.5 pt-0.5">
                    <span className="text-text-secondary text-xs">
                      {intl.formatMessage(resizeMessages.anchor)}
                    </span>
                    <span className="text-text-muted text-xs">
                      {intl.formatMessage(resizeMessages[selectedAnchor.label])}
                    </span>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label={intl.formatMessage(resizeMessages.anchor)}
                    className="grid grid-cols-3 gap-1"
                  >
                    {ANCHORS.map((item) => {
                      const selected = item.x === anchor.x && item.y === anchor.y;
                      const itemLabel = intl.formatMessage(resizeMessages[item.label]);
                      const arrow = selected ? null : anchorCellArrow(item, anchor, dw, dh);
                      return (
                        <button
                          key={`${item.x}-${item.y}`}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          aria-label={itemLabel}
                          title={itemLabel}
                          onClick={() => setAnchor({ x: item.x, y: item.y })}
                          className={clsx(
                            'focus-visible:ring-border-focus flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm border focus-visible:ring-2',
                            selected
                              ? 'bg-surface-selectable-selected border-border-strong'
                              : 'border-border-default hover:bg-surface-selectable-hover',
                          )}
                        >
                          {selected ? (
                            <span className="bg-text-primary h-2 w-2 rounded-full" />
                          ) : arrow != null ? (
                            <span className="text-text-secondary text-xs leading-none" aria-hidden>
                              {arrow}
                            </span>
                          ) : (
                            <span className="bg-text-muted/40 h-1 w-1 rounded-full" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {croppedCount > 0 && (
                  <p
                    role="status"
                    className="bg-state-warning-bg text-state-warning-text border-state-warning-border rounded-sm border px-2 py-1 text-xs"
                  >
                    {intl.formatMessage(
                      {
                        defaultMessage:
                          'Will crop {count, plural, one {# cell} other {# cells}} with content.',
                      },
                      { count: croppedCount },
                    )}
                  </p>
                )}
                <div className="flex justify-end">
                  <Button type="submit" small variant="primary" disabled={!changed}>
                    {intl.formatMessage(resizeMessages.apply)}
                  </Button>
                </div>
              </form>
            </FloatingBox>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
};
