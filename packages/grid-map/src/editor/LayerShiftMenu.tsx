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
import { FloatingBox } from '@boluo/ui/FloatingBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import clsx from 'clsx';
import { type FC, type ReactNode, useId, useState } from 'react';
import { useIntl } from 'react-intl';
import { layerShiftMessages } from './messages';
import { type LayerShiftMode } from './state';
import { Tooltip } from './Tooltip';

const MODES = ['off', 'editing', 'always'] as const satisfies readonly LayerShiftMode[];

const SHEET = { x: 7, y: 7, width: 10, height: 10, rx: 1.5 } as const;
const HATCH_SPACING = 3;
/** Sheet offsets in icon units, matching the map's up-left and down-right drift. */
const OFF_OFFSET = 1.5;
const REST_OFFSET = 3;
const SHIFT_OFFSET = 5.5;
/** Clear space around the active sheet, so the sheets behind it never touch its outline. */
const GAP = 1.5;
const SHEET_TRANSITION = 'transition-transform duration-200 ease-out motion-reduce:transition-none';

const hatchPath = (direction: 'above' | 'below') => {
  const { x, y, width, height } = SHEET;
  const parts: string[] = [];
  for (let k = -height; k < width; k += HATCH_SPACING) {
    parts.push(
      direction === 'above'
        ? `M${x + k} ${y + height}L${x + k + height} ${y}`
        : `M${x + k} ${y}L${x + k + height} ${y + height}`,
    );
  }
  return parts.join('');
};

const ABOVE_HATCH = hatchPath('above');
const BELOW_HATCH = hatchPath('below');

const LayerShiftIcon: FC<{ readonly offset: number; readonly faded?: boolean }> = ({
  offset,
  faded = false,
}) => {
  const id = `layer-shift-${useId().replace(/[^\w-]/g, '')}`;
  const clipId = `${id}-clip`;
  const behindActiveId = `${id}-behind-active`;
  const underAboveId = `${id}-under-above`;
  const move = (direction: 'above' | 'below') => {
    const sign = direction === 'above' ? -1 : 1;
    return { transform: `translate(${sign * offset * 0.75}px, ${sign * offset}px)` };
  };
  const sheet = (direction: 'above' | 'below') => (
    <g className={SHEET_TRANSITION} style={move(direction)}>
      <path
        d={direction === 'above' ? ABOVE_HATCH : BELOW_HATCH}
        clipPath={`url(#${clipId})`}
        strokeWidth={1}
        opacity={0.7}
      />
      <rect {...SHEET} strokeWidth={1.75} />
    </g>
  );
  const coverSheetWithGap = (style?: { transform: string }) => (
    <rect
      x={SHEET.x - GAP}
      y={SHEET.y - GAP}
      width={SHEET.width + GAP * 2}
      height={SHEET.height + GAP * 2}
      rx={SHEET.rx + GAP}
      fill="black"
      className={style == null ? undefined : SHEET_TRANSITION}
      style={style}
    />
  );
  const mask = (maskId: string, hole: ReactNode) => (
    <mask id={maskId} maskUnits="userSpaceOnUse" x={-4} y={-4} width={32} height={32}>
      <rect x={-4} y={-4} width={32} height={32} fill="white" />
      {hole}
    </mask>
  );
  return (
    <span className="inline-flex items-center before:content-['\200b']">
      <svg
        aria-hidden
        width="1em"
        height="1em"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={clsx('overflow-visible', faded && 'opacity-50')}
      >
        <defs>
          <clipPath id={clipId}>
            <rect {...SHEET} />
          </clipPath>
          {mask(behindActiveId, coverSheetWithGap())}
          {mask(underAboveId, coverSheetWithGap(move('above')))}
        </defs>
        <g mask={`url(#${behindActiveId})`}>{sheet('below')}</g>
        <rect {...SHEET} strokeWidth={1.75} mask={`url(#${underAboveId})`} />
        {sheet('above')}
      </svg>
    </span>
  );
};

const modeIcon = (mode: LayerShiftMode) => (
  <LayerShiftIcon
    offset={mode === 'off' ? OFF_OFFSET : mode === 'always' ? SHIFT_OFFSET : REST_OFFSET}
    faded={mode === 'off'}
  />
);

interface Props {
  readonly mode: LayerShiftMode;
  readonly onChange: (mode: LayerShiftMode) => void;
  readonly onClose: () => void;
}

export const LayerShiftMenu: FC<Props> = ({ mode, onChange, onClose }) => {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) onClose();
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
  const title = intl.formatMessage(layerShiftMessages.title);
  const label = `${title}: ${intl.formatMessage(layerShiftMessages[mode])}`;

  return (
    <>
      <Tooltip label={label} placement="top-end" disabled={open}>
        <PaneHeaderButton
          ref={setReference}
          active={open}
          aria-label={label}
          {...getReferenceProps()}
        >
          {modeIcon(mode)}
        </PaneHeaderButton>
      </Tooltip>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} returnFocus={false}>
            <FloatingBox
              ref={setFloating}
              style={floatingStyles}
              aria-label={title}
              className="flex w-72 max-w-[calc(100vw-16px)] flex-col gap-1.5 p-2 text-sm"
              {...getFloatingProps()}
            >
              <h3 className="text-text-secondary px-1 text-xs font-semibold">{title}</h3>
              <div role="radiogroup" aria-label={title} className="flex flex-col gap-0.5">
                {MODES.map((option) => {
                  const selected = option === mode;
                  return (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        onChange(option);
                        changeOpen(false);
                      }}
                      className={clsx(
                        'focus-visible:ring-border-focus flex cursor-pointer items-start gap-2.5 rounded-sm px-2 py-1.5 text-left focus-visible:ring-2',
                        selected
                          ? 'bg-surface-selectable-selected text-text-primary'
                          : 'hover:bg-surface-selectable-hover text-text-secondary',
                      )}
                    >
                      <span className="text-text-primary pt-0.5 text-base">{modeIcon(option)}</span>
                      <span className="flex min-w-0 flex-col">
                        <span className="text-text-primary font-medium">
                          {intl.formatMessage(layerShiftMessages[option])}
                        </span>
                        <span className="text-xs">
                          {intl.formatMessage(layerShiftMessages[`${option}Description`])}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </FloatingBox>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
};
