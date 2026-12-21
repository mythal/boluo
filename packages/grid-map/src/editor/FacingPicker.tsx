import GamepadDirectional from '@boluo/icons/GamepadDirectional';
import X from '@boluo/icons/X';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import Icon from '@boluo/ui/Icon';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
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
import clsx from 'clsx';
import { type FC, useState } from 'react';
import { useIntl } from 'react-intl';
import { FACING_ARROWS, type Facing } from '../facing';
import { type GridKind } from '../geometry';
import { uiMessages } from './messages';
import { Tooltip } from './Tooltip';

interface FacingPickerProps {
  readonly grid: GridKind;
  readonly value: Facing | null;
  readonly disabled?: boolean;
  readonly onChange: (facing: Facing | null) => void;
  readonly onDone: () => void;
}

export const FacingPicker: FC<FacingPickerProps> = ({
  grid,
  value,
  disabled = false,
  onChange,
  onDone,
}) => {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const effectiveOpen = open && !disabled;
  const { refs, floatingStyles, context } = useFloating({
    open: effectiveOpen,
    onOpenChange: (next) => {
      setOpen(next);
      if (!next) onDone();
    },
    placement: 'bottom-end',
    middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context, { enabled: !disabled }),
    useDismiss(context),
    useRole(context, { role: 'dialog' }),
  ]);

  const title = intl.formatMessage(uiMessages.chooseFacing);
  const clearLabel = intl.formatMessage(uiMessages.clearFacing);

  const pick = (facing: Facing | null) => {
    onChange(facing);
    setOpen(false);
    onDone();
  };

  const dirButton = (facing: Facing) => {
    const active = value === facing;
    const arrow = FACING_ARROWS[facing];
    return (
      <button
        key={facing}
        type="button"
        aria-label={`${title}: ${arrow}`}
        aria-pressed={active}
        onClick={() => pick(active ? null : facing)}
        className={clsx(
          'focus-visible:ring-border-focus flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm text-base leading-none outline-none focus-visible:ring-2',
          active
            ? 'bg-surface-selectable-selected text-text-primary font-semibold'
            : 'text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary',
        )}
      >
        {arrow}
      </button>
    );
  };

  const clearButton = (
    <button
      key="clear"
      type="button"
      aria-label={clearLabel}
      title={clearLabel}
      disabled={value == null}
      onClick={() => pick(null)}
      className="text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary focus-visible:ring-border-focus flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm outline-none focus-visible:ring-2 disabled:cursor-default disabled:opacity-35"
    >
      <Icon icon={X} className="h-3.5 w-3.5" />
    </button>
  );

  const compass = (() => {
    switch (grid) {
      case 'square':
        return (
          <div className="grid grid-cols-3 gap-0.5">
            {dirButton('NW')}
            {dirButton('N')}
            {dirButton('NE')}
            {dirButton('W')}
            {clearButton}
            {dirButton('E')}
            {dirButton('SW')}
            {dirButton('S')}
            {dirButton('SE')}
          </div>
        );
      case 'hex':
        return (
          <div className="flex flex-col items-center gap-0.5">
            <div className="flex items-center gap-0.5">
              {dirButton('NW')}
              {dirButton('NE')}
            </div>
            <div className="flex items-center gap-0.5">
              {dirButton('W')}
              {clearButton}
              {dirButton('E')}
            </div>
            <div className="flex items-center gap-0.5">
              {dirButton('SW')}
              {dirButton('SE')}
            </div>
          </div>
        );
      case 'flat-hex':
        return (
          <div className="flex items-center gap-0.5">
            <div className="flex flex-col gap-0.5">
              {dirButton('NW')}
              {dirButton('SW')}
            </div>
            <div className="flex flex-col gap-0.5">
              {dirButton('N')}
              {clearButton}
              {dirButton('S')}
            </div>
            <div className="flex flex-col gap-0.5">
              {dirButton('NE')}
              {dirButton('SE')}
            </div>
          </div>
        );
    }
  })();

  return (
    <>
      <Tooltip label={title} disabled={effectiveOpen || disabled}>
        <button
          ref={setReference}
          type="button"
          disabled={disabled}
          aria-label={value == null ? title : `${title}: ${FACING_ARROWS[value]}`}
          aria-expanded={effectiveOpen}
          className={clsx(
            'border-border-strong focus-visible:ring-border-focus flex shrink-0 cursor-pointer rounded-sm border p-2 outline-none focus-visible:ring-2 disabled:cursor-default disabled:opacity-40',
            effectiveOpen || value != null
              ? 'bg-surface-selectable-selected text-text-primary'
              : 'text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary',
          )}
          {...getReferenceProps()}
        >
          <span className="flex h-5 w-5 items-center justify-center text-base leading-none font-medium">
            {value != null ? FACING_ARROWS[value] : <Icon icon={GamepadDirectional} />}
          </span>
        </button>
      </Tooltip>
      {effectiveOpen && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} returnFocus={false}>
            <FloatingBox
              ref={setFloating}
              style={floatingStyles}
              aria-label={title}
              className="p-1.5"
              {...getFloatingProps()}
            >
              {compass}
            </FloatingBox>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
};
