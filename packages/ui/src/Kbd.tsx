import type { FC } from 'react';
import clsx from 'clsx';

interface Props {
  children: string;
  variant?: 'small' | 'normal';
  bold?: boolean;
}

export const Kbd: FC<Props> = ({ children, variant = 'normal', bold = false }) => (
  <kbd
    className={clsx(
      'Kbd text-kbd-text shadow-kbd-shadow mx-0.5 inline-block min-w-4 rounded-xs bg-(image:--gradient-kbd-bg) text-center font-sans shadow-[0_1px_0_1px]',
      bold ? 'font-bold' : 'font-normal',
      variant === 'small' && 'px-0.5 py-px text-xs',
      variant === 'normal' && 'px-1 py-0.5 text-sm/4',
    )}
  >
    {children}
  </kbd>
);
