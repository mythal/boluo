import clsx from 'clsx';
import { type ResolvedTheme } from '@boluo/types';
import { type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { Delay } from '../Delay';
import { FallbackIcon } from '../FallbackIcon';
import { getNameColorPresentation } from './nameColor';

export {
  getNameColorPresentation,
  getInGameColors,
  type NameColorPresentation,
  type NameColorSurface,
} from './nameColor';

export const nameContrastPlateClassName =
  'bg-name-plate-bg text-name-plate-icon [--color-text-muted:var(--color-name-plate-icon-muted)] shadow-[inset_0_0_0_1px_var(--color-name-plate-border)]';

const masterContrastPlateClassName =
  'bg-name-plate-bg text-name-plate-icon [--color-text-muted:var(--color-name-plate-icon-muted)] shadow-[inset_0_0_0_1.5px_var(--color-name-plate-master-border)]';

interface Props extends HTMLAttributes<HTMLSpanElement> {
  color?: string;
  theme?: ResolvedTheme;
  inGame?: boolean;
  isMaster?: boolean;
  icon?: ReactNode;
  /** `plate` is the fixed-width name column; `inline` flows with surrounding text. */
  layout?: 'plate' | 'inline';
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
  isMaster = false,
  icon = null,
  layout = 'plate',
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
      data-master={isMaster || undefined}
      style={style}
      className={clsx(
        'NameBox rounded-sm font-bold',
        layout === 'plate'
          ? [
              'irc:w-message-name relative mr-1 w-32 flex-none wrap-anywhere @xl:w-40',
              interactive && 'cursor-pointer select-text focus:ring',
            ]
          : [
              'msg-large:text-sm inline-flex shrink-0 items-center px-1.5 py-0.5 text-xs',
              interactive &&
                'focus-visible:outline-border-focus cursor-pointer focus-visible:outline-2',
            ],
        presentation.useContrastPlate
          ? [
              isMaster ? masterContrastPlateClassName : nameContrastPlateClassName,
              'aria-pressed:bg-name-plate-bg-hover',
              interactive && 'hover:bg-name-plate-bg-hover',
            ]
          : [
              'bg-name-bg aria-pressed:bg-name-editable-hover',
              isMaster && 'shadow-[inset_0_0_0_1px_var(--color-name-master-border)]',
              interactive && 'hover:bg-name-editable-hover',
            ],
        className,
      )}
    >
      <span
        className={layout === 'plate' ? 'mx-1' : undefined}
        style={presentation.color == null ? undefined : { color: presentation.color }}
      >
        {children}
      </span>
      {icon && <Delay fallback={<FallbackIcon />}>{icon}</Delay>}
    </span>
  );
};
