import type { FC } from 'react';
import clsx from 'clsx';

interface Props {
  children: string;
  variant?: 'small' | 'normal';
}

export const Kbd: FC<Props> = ({ children, variant = 'normal' }) => (
  <kbd
    className={clsx(
      'Kbd text-kbd-text shadow-kbd-shadow mx-0.5 inline-block min-w-4 rounded-xs bg-(image:--gradient-kbd-bg) text-center font-sans font-normal shadow-[0_1px_0_1px]',
      variant === 'small' && 'px-0.5 py-px text-xs',
      variant === 'normal' && 'px-1 py-0.5 text-sm/4',
    )}
  >
    {children}
  </kbd>
);
