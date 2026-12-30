import { useMapDisplay } from './display';
import { parseHexColor } from '@boluo/color';
import Plus from '@boluo/icons/Plus';
import Icon from '@boluo/ui/Icon';
import clsx from 'clsx';
import { type FC, memo, useCallback, useEffect, useEffectEvent, useRef } from 'react';
import { useIntl } from 'react-intl';
import { type Color } from '../model';
import { COLOR_PAIRS, PALETTE, findPresetColor } from '../presets';
import { readableOn } from './halo';
import { colorNameMessages, colorUseMessages, uiMessages } from './messages';
import { Tooltip } from './Tooltip';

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
  const known = findPresetColor(current) != null || recent.includes(current);
  const choose = useCallback(
    (color: Color, other: boolean) => {
      onColor(color, other);
      onChosen?.();
    },
    [onChosen, onColor],
  );
  const commit = (color: Color) => {
    onCustomColor(color);
    onChosen?.();
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div
        className={clsx('grid', SWATCH_GRID_CLASSES[swatchSize])}
        style={{ gridTemplateColumns: `repeat(${COLOR_PAIRS.length}, minmax(0, 1fr))` }}
      >
        {PALETTE.map(({ color, keys }) => (
          <Swatch
            key={color}
            color={color}
            keys={keys}
            current={current === color}
            onColor={choose}
          />
        ))}
        <CustomColor current={current} custom={!known} onColor={onColor} onCommit={commit} />
        {recent.map((color) => (
          <Swatch key={color} color={color} current={current === color} onColor={choose} />
        ))}
      </div>
      {swatchSize === 'touch' && <ColorCaption color={current} />}
    </div>
  );
};

const useColorText = (color: Color): { name: string; use?: string } => {
  const intl = useIntl();
  const preset = findPresetColor(color);
  if (preset == null) return { name: color };
  return {
    name: intl.formatMessage(colorNameMessages[preset.name]),
    use: intl.formatMessage(colorUseMessages[preset.name]),
  };
};

/** Stands in for the tooltips, which do not open on touch. */
const ColorCaption: FC<{ color: Color }> = ({ color }) => {
  const { name, use } = useColorText(color);
  return (
    <p className="truncate text-xs">
      <span className="font-medium">{name}</span>
      {use != null && <span className="text-text-secondary ml-2">{use}</span>}
    </p>
  );
};

const swatchClassName = (current: boolean) =>
  clsx(
    'border-border-strong relative rounded-sm border',
    current && 'ring-border-focus ring-2 ring-offset-1',
  );

interface SwatchProps {
  color: Color;
  keys?: string;
  current: boolean;
  onColor: (color: Color, other: boolean) => void;
}

const Swatch = memo<SwatchProps>(function Swatch({ color, keys, current, onColor }) {
  const shown = useMapDisplay().color(color);
  const { name, use } = useColorText(color);
  return (
    <Tooltip label={name} description={use} shortcut={keys} placement="top" className="w-full">
      <button
        type="button"
        aria-label={name}
        aria-description={use}
        aria-pressed={current}
        onClick={(event) => onColor(color, event.shiftKey)}
        className={clsx(swatchClassName(current), 'flex-1')}
        style={{ backgroundColor: shown }}
      >
        {keys != null && (
          <span
            className="absolute right-0.5 bottom-0 text-[9px] leading-none"
            style={{ color: readableOn(shown) }}
          >
            {keys}
          </span>
        )}
      </button>
    </Tooltip>
  );
});

const RAINBOW =
  'conic-gradient(#ef4444, #eab308, #22c55e, #06b6d4, #3b82f6, #a855f7, #ec4899, #ef4444)';

const CustomColor: FC<{
  current: Color;
  custom: boolean;
  onColor: (color: Color, other: boolean) => void;
  onCommit: (color: Color) => void;
}> = ({ current, custom, onColor, onCommit }) => {
  const intl = useIntl();
  const shown = useMapDisplay().color(current);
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
    <Tooltip label={label} placement="top" className="w-full">
      <label
        className={clsx(
          swatchClassName(custom),
          'flex flex-1 cursor-pointer items-center justify-center',
        )}
        style={{ background: custom ? shown : RAINBOW }}
      >
        <span className="text-xs" style={{ color: custom ? readableOn(shown) : '#ffffff' }}>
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
    </Tooltip>
  );
};
