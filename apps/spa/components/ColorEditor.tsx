import {
  PALETTE_PREFIX,
  RANDOM_PREFIX,
  computeColors,
  isGameColor,
  palette,
  paletteKeys,
  parseGameColor,
  parseHexColor,
} from '@boluo/color';
import clsx from 'clsx';
import { Button } from '@boluo/ui/Button';
import { ColorCell } from '@boluo/ui/ColorCell';
import { ColorPickerInput } from '@boluo/ui/ColorPickerInput';
import { getNameColorPresentation, nameContrastPlateClassName } from '@boluo/ui/chat/NameBox';
import { classifyLightOrDark } from '@boluo/theme';
import { type FC, useMemo } from 'react';
import { FormattedMessage } from 'react-intl';
import { useResolvedTheme } from '../hooks/useResolvedTheme';

interface Props {
  color: string;
  colorSeed: string;
  fallbackColor?: string;
  fallbackColorSeed?: string;
  textValue: string;
  onTextChange: (color: string) => void;
  onSelectColor: (color: string) => void;
  disabled?: boolean;
}

export const ColorEditor: FC<Props> = ({
  color,
  colorSeed,
  fallbackColor,
  fallbackColorSeed,
  textValue,
  onTextChange,
  onSelectColor,
  disabled = false,
}) => {
  const resolvedTheme = useResolvedTheme();
  const lightOrDark = classifyLightOrDark(resolvedTheme);
  const effectiveColor = color === '' && fallbackColor != null ? fallbackColor : color;
  const effectiveSeed = color === '' && fallbackColorSeed != null ? fallbackColorSeed : colorSeed;
  const parsedColors = useMemo(() => parseGameColor(effectiveColor), [effectiveColor]);
  const computedColors = useMemo(
    () => computeColors(effectiveSeed, parsedColors),
    [effectiveSeed, parsedColors],
  );
  const computedColor = computedColors[lightOrDark];
  const isInvalid = !isGameColor(textValue.trim());
  const colorPickerValue = parseHexColor(textValue.trim())?.toUpperCase() ?? computedColor;
  const lightPresentation = getNameColorPresentation(computedColors.light, 'light', {
    type: 'solid',
    color: '#FFFFFF',
  });
  const darkPresentation = getNameColorPresentation(computedColors.dark, 'dark', {
    type: 'solid',
    color: '#0F172A',
  });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex w-full gap-2">
        <div className="light mode-light">
          <div className="border-border-strong rounded-sm border bg-white px-3 py-2">
            <span
              className={clsx(
                'font-bold',
                lightPresentation.useContrastPlate && [
                  nameContrastPlateClassName,
                  'inline-block rounded-sm px-1.5 py-0.5',
                ],
              )}
              style={{ color: lightPresentation.color }}
            >
              <FormattedMessage defaultMessage="In Light Mode" />
            </span>
          </div>
        </div>
        <div className="dark mode-dark">
          <div className="border-border-strong rounded-sm border bg-slate-900 px-3 py-2">
            <span
              className={clsx(
                'font-bold',
                darkPresentation.useContrastPlate && [
                  nameContrastPlateClassName,
                  'inline-block rounded-sm px-1.5 py-0.5',
                ],
              )}
              style={{ color: darkPresentation.color }}
            >
              <FormattedMessage defaultMessage="In Dark Mode" />
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <ColorPickerInput
          colorValue={colorPickerValue}
          textValue={textValue}
          onChange={onTextChange}
          disabled={disabled}
          colorInputClassName={`border ${parsedColors[lightOrDark].type === 'hex' ? 'border-border-strong' : 'border-border-subtle'}`}
          textInputClassName={isInvalid ? 'border-state-danger-border' : undefined}
        />
        <Button
          type="button"
          disabled={disabled}
          onClick={() => onSelectColor(RANDOM_PREFIX + Math.random().toString())}
        >
          <FormattedMessage defaultMessage="Shuffle Random Color" />
        </Button>
      </div>

      <div className="flex gap-1">
        {paletteKeys.map((colorKey) => {
          const selected = color === `${PALETTE_PREFIX}${colorKey}`;
          return (
            <ColorCell
              key={colorKey}
              color={palette[colorKey][lightOrDark]}
              selected={selected}
              onClick={() => onSelectColor(`${PALETTE_PREFIX}${colorKey}`)}
              isLoading={disabled}
            />
          );
        })}
      </div>
    </div>
  );
};
