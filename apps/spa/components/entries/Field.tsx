import clsx from 'clsx';
import { type FC, type ReactNode } from 'react';

interface Props {
  small?: boolean;
  children?: ReactNode;
}

export const FieldLabel: FC<Props & { htmlFor?: string }> = ({ htmlFor, small, children }) => (
  <label
    htmlFor={htmlFor}
    className={clsx('block', small && 'text-text-secondary text-sm font-medium')}
  >
    {children}
  </label>
);

export const FieldError: FC<Props> = ({ small, children }) => (
  <span className={clsx('text-state-danger-text block', small ? 'text-xs' : 'text-sm')}>
    {children}
  </span>
);

export const FieldHint: FC<Props> = ({ small, children }) => (
  <p className={small ? 'text-text-muted text-xs leading-relaxed' : 'text-text-secondary text-sm'}>
    {children}
  </p>
);

/** A line under a field that is always there, so that messages do not move what is below. */
export const FieldStatus: FC<{ children?: ReactNode }> = ({ children }) => (
  <div className="text-text-secondary flex min-h-11 flex-wrap content-start items-center gap-x-1.5 gap-y-1 text-sm">
    {children}
  </div>
);
