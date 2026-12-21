import { parseHexColor } from '@boluo/color';
import Plus from '@boluo/icons/Plus';
import Icon from '@boluo/ui/Icon';
import clsx from 'clsx';
import { type FC, useEffect, useEffectEvent, useRef } from 'react';
import { useIntl } from 'react-intl';
import { type Color } from '../model';
import { PALETTE, PALETTE_DIGITS } from '../presets';
import { readableOn } from './halo';
import { uiMessages } from './messages';

export type SwatchSize = 'regular' | 'touch';

const SWATCH_GRID_CLASSES: Record<SwatchSize, string> = {
  regular: 'auto-rows-[1.25rem] gap-1',
  touch: 'auto-rows-[2rem] gap-1.5',
};

interface Props {
  current: Color;
  recent: readonly Color[];
  onColor: (color: Color, other: boolean) => void;
  onCustomColor: (color: Color) => void;
  /** After a swatch is chosen, or a custom color is settled on. */
  onChosen?: () => void;
  swatchSize?: SwatchSize;
}

export const ColorPalette: FC<Props> = ({
  current,
  recent,
  onColor,
  onCustomColor,
  onChosen,
  swatchSize = 'regular',
}) => {
  const known = PALETTE.includes(current) || recent.includes(current);
  const choose = (color: Color, other: boolean) => {
    onColor(color, other);
    onChosen?.();
  };
  const commit = (color: Color) => {
    onCustomColor(color);
    onChosen?.();
  };
  return (
    <div className={clsx('grid grid-cols-8', SWATCH_GRID_CLASSES[swatchSize])}>
      {PALETTE.map((color, index) => (
        <Swatch
          key={color}
          color={color}
          label={PALETTE_DIGITS[index]}
          current={current === color}
          onColor={choose}
        />
      ))}
      <CustomColor current={current} custom={!known} onColor={onColor} onCommit={commit} />
      {recent.map((color) => (
        <Swatch key={color} color={color} current={current === color} onColor={choose} />
      ))}
    </div>
  );
};

const swatchClassName = (current: boolean) =>
  clsx(
    'border-border-strong relative rounded-sm border',
    current && 'ring-border-focus ring-2 ring-offset-1',
  );

const Swatch: FC<{
  color: Color;
  label?: string;
  current: boolean;
  onColor: (color: Color, other: boolean) => void;
}> = ({ color, label, current, onColor }) => (
  <button
    type="button"
    aria-label={color}
    aria-pressed={current}
    title={label == null ? color : `${color} (${label})`}
    onClick={(event) => onColor(color, event.shiftKey)}
    className={swatchClassName(current)}
    style={{ backgroundColor: color }}
  >
    {label != null && (
      <span
        className="absolute right-0.5 bottom-0 text-[9px] leading-none"
        style={{ color: readableOn(color) }}
      >
        {label}
      </span>
    )}
  </button>
);

const RAINBOW =
  'conic-gradient(#ef4444, #eab308, #22c55e, #06b6d4, #3b82f6, #a855f7, #ec4899, #ef4444)';

const CustomColor: FC<{
  current: Color;
  custom: boolean;
  onColor: (color: Color, other: boolean) => void;
  onCommit: (color: Color) => void;
}> = ({ current, custom, onColor, onCommit }) => {
  const intl = useIntl();
  const label = intl.formatMessage(uiMessages.customColor);
  const inputRef = useRef<HTMLInputElement>(null);
  // React's onChange fires on every input while picking; the native change event fires once.
  const commit = useEffectEvent((color: Color) => onCommit(color));
  useEffect(() => {
    const input = inputRef.current;
    if (input == null) return;
    const listener = () => commit(input.value);
    input.addEventListener('change', listener);
    return () => input.removeEventListener('change', listener);
  }, []);
  return (
    <label
      title={label}
      className={clsx(swatchClassName(custom), 'flex cursor-pointer items-center justify-center')}
      style={{ background: custom ? current : RAINBOW }}
    >
      <span className="text-xs" style={{ color: custom ? readableOn(current) : '#ffffff' }}>
        <Icon icon={Plus} noStrut />
      </span>
      <input
        ref={inputRef}
        type="color"
        aria-label={label}
        value={parseHexColor(current)?.toLowerCase() ?? '#000000'}
        onChange={(event) => onColor(event.target.value, false)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </label>
  );
};
