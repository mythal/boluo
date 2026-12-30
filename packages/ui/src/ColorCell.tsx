import clsx from 'clsx';
import { type FC } from 'react';

export interface ColorCellProps {
  color: string;
  label: string;
  selected: boolean;
  onClick: () => void;
  disabled?: boolean;
}

export const ColorCell: FC<ColorCellProps> = ({
  color,
  label,
  selected,
  onClick,
  disabled = false,
}) => {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      title={label}
      disabled={disabled}
      className={clsx(
        'border-border-subtle h-8 w-8 rounded-sm border enabled:cursor-pointer disabled:grayscale',
        'focus-visible:outline-border-focus outline-offset-2 focus-visible:outline-2',
        selected && 'outline-border-strong outline-2',
      )}
      style={{ backgroundColor: color }}
      onClick={onClick}
    />
  );
};
