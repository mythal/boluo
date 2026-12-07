import clsx from 'clsx';
import { type ResolvedTheme } from '@boluo/types';
import { type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { Delay } from '../Delay';
import { FallbackIcon } from '../FallbackIcon';
import { getNameColorPresentation } from './nameColor';

export {
  getNameColorPresentation,
  type NameColorPresentation,
  type NameColorSurface,
} from './nameColor';

export const nameContrastPlateClassName =
  'bg-name-plate-bg text-name-plate-icon [--color-text-muted:var(--color-name-plate-icon-muted)] shadow-[inset_0_0_0_1px_var(--color-name-plate-border)]';

interface Props extends HTMLAttributes<HTMLSpanElement> {
  color?: string;
  theme?: ResolvedTheme;
  inGame?: boolean;
  icon?: ReactNode;
  children: ReactNode;
  interactive?: boolean;
  pressed?: boolean;
  ref?: Ref<HTMLSpanElement>;
}

const inGameNameBoxSurface = { type: 'name-box', inGame: true } as const;
const outOfGameNameBoxSurface = { type: 'name-box', inGame: false } as const;

export const NameBox = ({
  children,
  color,
  theme = 'light',
  inGame = false,
  icon = null,
  interactive = false,
  pressed,
  ref,
  className,
  style,
  ...props
}: Props) => {
  const presentation = getNameColorPresentation(
    color,
    theme,
    inGame ? inGameNameBoxSurface : outOfGameNameBoxSurface,
  );
  return (
    <span
      {...props}
      ref={ref}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-pressed={pressed}
      data-contrast-plate={presentation.useContrastPlate ? 'true' : undefined}
      style={style}
      className={clsx(
        'NameBox',
        'irc:w-48 relative mr-1 w-32 flex-none rounded-sm font-bold wrap-anywhere @xl:w-40',
        interactive && 'cursor-pointer select-text focus:ring',
        presentation.useContrastPlate
          ? [
              nameContrastPlateClassName,
              'aria-pressed:bg-name-plate-bg-hover',
              interactive && 'hover:bg-name-plate-bg-hover',
            ]
          : [
              'bg-name-bg aria-pressed:bg-name-editable-hover',
              interactive && 'hover:bg-name-editable-hover',
            ],
        className,
      )}
    >
      <span
        className="mx-1"
        style={presentation.color == null ? undefined : { color: presentation.color }}
      >
        {children}
      </span>
      {icon && <Delay fallback={<FallbackIcon />}>{icon}</Delay>}
    </span>
  );
};
