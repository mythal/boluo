import GamepadDirectional from '@boluo/icons/GamepadDirectional';
import X from '@boluo/icons/X';
import Icon from '@boluo/ui/Icon';
import clsx from 'clsx';
import { type FC } from 'react';
import { useIntl } from 'react-intl';
import { FACING_ARROWS, type Facing } from '../facing';
import { type GridKind } from '../geometry';
import { EditorMenu, useEditorMenu } from './EditorMenu';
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
  const menu = useEditorMenu({ placement: 'bottom-end', returnFocusToEditor: onDone, disabled });

  const title = intl.formatMessage(uiMessages.chooseFacing);
  const clearLabel = intl.formatMessage(uiMessages.clearFacing);

  const pick = (facing: Facing | null) => {
    onChange(facing);
    menu.close();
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
      <Tooltip label={title} disabled={menu.open || disabled}>
        <button
          type="button"
          disabled={disabled}
          aria-label={value == null ? title : `${title}: ${FACING_ARROWS[value]}`}
          aria-expanded={menu.open}
          className={clsx(
            'border-border-strong focus-visible:ring-border-focus flex shrink-0 cursor-pointer rounded-sm border p-2 outline-none focus-visible:ring-2 disabled:cursor-default disabled:opacity-40',
            menu.open || value != null
              ? 'bg-surface-selectable-selected text-text-primary'
              : 'text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary',
          )}
          {...menu.triggerProps}
        >
          <span className="flex h-5 w-5 items-center justify-center text-base leading-none font-medium">
            {value != null ? FACING_ARROWS[value] : <Icon icon={GamepadDirectional} />}
          </span>
        </button>
      </Tooltip>
      {menu.open && (
        <EditorMenu menu={menu} label={title} className="p-1.5">
          {compass}
        </EditorMenu>
      )}
    </>
  );
};
