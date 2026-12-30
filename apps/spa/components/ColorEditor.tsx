import { useNameColorMapper } from '../state/colorVision';
import {
  PALETTE_PREFIX,
  RANDOM_PREFIX,
  type ByTheme,
  type PaletteKey,
  isGameColor,
  palette,
  paletteKeys,
  parseHexColor,
} from '@boluo/color';
import Dice from '@boluo/icons/Dice';
import Moon from '@boluo/icons/Moon';
import Sun from '@boluo/icons/Sun';
import { classifyLightOrDark } from '@boluo/theme';
import { Button } from '@boluo/ui/Button';
import { ColorCell } from '@boluo/ui/ColorCell';
import { getInGameColors } from '@boluo/ui/chat/NameBox';
import { ColorPickerInput } from '@boluo/ui/ColorPickerInput';
import clsx from 'clsx';
import { type FC, type ReactNode, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useResolvedTheme } from '../hooks/useResolvedTheme';
import { NamePreview } from './NamePreview';

const themePreviews = {
  light: { Icon: Sun, className: 'light mode-light text-slate-900' },
  dark: { Icon: Moon, className: 'dark mode-dark text-white' },
};

const ThemePreview: FC<{
  lightOrDark: 'light' | 'dark';
  label: string;
  name: string;
  colors: ByTheme<string>;
}> = ({ lightOrDark, label, name, colors }) => {
  const { Icon, className } = themePreviews[lightOrDark];
  const currentTheme = useResolvedTheme();
  const isCurrent = classifyLightOrDark(currentTheme) === lightOrDark;
  const theme = isCurrent ? currentTheme : lightOrDark;
  return (
    <div
      className={clsx('flex min-w-0 items-center gap-2 px-3 py-2', className)}
      style={{ backgroundColor: getInGameColors(theme).message }}
    >
      <Icon className="shrink-0 opacity-60" aria-label={label} />
      <NamePreview name={name} color={colors[lightOrDark]} theme={theme} hasBox />
    </div>
  );
};

interface Props {
  id: string;
  name: string;
  color: string;
  colors: ByTheme<string>;
  onTextChange: (color: string) => void;
  onSelectColor: (color: string) => void;
  canInherit?: boolean;
  hint?: ReactNode;
  disabled?: boolean;
}

export const ColorEditor: FC<Props> = ({
  id,
  name,
  color,
  colors,
  onTextChange,
  onSelectColor,
  canInherit = false,
  hint,
  disabled = false,
}) => {
  const intl = useIntl();
  const mapNameColor = useNameColorMapper();
  const lightOrDark = classifyLightOrDark(useResolvedTheme());
  // An invalid color is shown as it was typed, also after the editor was closed.
  const [draft, setDraft] = useState(isGameColor(color.trim()) ? null : color);
  const text = draft ?? colors[lightOrDark];
  const isValid = isGameColor(text.trim());
  const selectColor = (color: string) => {
    setDraft(null);
    onSelectColor(color);
  };
  const paletteLabels: Record<PaletteKey, string> = {
    basic: intl.formatMessage({ defaultMessage: 'Black or white' }),
    grey: intl.formatMessage({ defaultMessage: 'Grey' }),
    red: intl.formatMessage({ defaultMessage: 'Red' }),
    orange: intl.formatMessage({ defaultMessage: 'Orange' }),
    yellow: intl.formatMessage({ defaultMessage: 'Yellow' }),
    green: intl.formatMessage({ defaultMessage: 'Green' }),
    teal: intl.formatMessage({ defaultMessage: 'Teal' }),
    blue: intl.formatMessage({ defaultMessage: 'Blue' }),
    purple: intl.formatMessage({ defaultMessage: 'Purple' }),
    pink: intl.formatMessage({ defaultMessage: 'Pink' }),
  };
  const randomLabel = intl.formatMessage({ defaultMessage: 'Shuffle Random Color' });

  return (
    <div id={id} className="border-border-subtle flex flex-col gap-3 rounded-sm border p-3">
      <div className="border-border-subtle grid grid-cols-2 overflow-hidden rounded-sm border">
        <ThemePreview
          lightOrDark="light"
          label={intl.formatMessage({ defaultMessage: 'In Light Mode' })}
          name={name}
          colors={colors}
        />
        <ThemePreview
          lightOrDark="dark"
          label={intl.formatMessage({ defaultMessage: 'In Dark Mode' })}
          name={name}
          colors={colors}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {paletteKeys.map((key) => (
          <ColorCell
            key={key}
            color={mapNameColor(palette[key][lightOrDark])}
            label={paletteLabels[key]}
            selected={color === `${PALETTE_PREFIX}${key}`}
            onClick={() => selectColor(`${PALETTE_PREFIX}${key}`)}
            disabled={disabled}
          />
        ))}
        <Button
          small
          className="h-8 w-8 px-0!"
          aria-label={randomLabel}
          title={randomLabel}
          disabled={disabled}
          onClick={() => selectColor(RANDOM_PREFIX + Math.random().toString())}
        >
          <Dice />
        </Button>
      </div>
      <div
        className="flex flex-wrap items-center gap-2"
        onBlur={() => {
          if (isValid) setDraft(null);
        }}
      >
        <ColorPickerInput
          label={intl.formatMessage({ defaultMessage: 'Custom color' })}
          colorValue={parseHexColor(text.trim())?.toUpperCase() ?? colors[lightOrDark]}
          textValue={text}
          onChange={(text) => {
            setDraft(text);
            onTextChange(text);
          }}
          disabled={disabled}
          textInputClassName={isValid ? undefined : 'border-state-danger-border'}
        />
        {canInherit && (
          <Button small disabled={disabled || color === ''} onClick={() => selectColor('')}>
            <FormattedMessage defaultMessage="Use your default color" />
          </Button>
        )}
      </div>
      {hint}
    </div>
  );
};
