import { formatTotal } from '@boluo/interpreter/script';
import clsx from 'clsx';
import { type FC, type ReactNode } from 'react';

export const Result: FC<{ children: ReactNode; final?: boolean; noEqual?: boolean }> = ({
  children,
  final = false,
  noEqual = false,
}) => {
  return (
    <span>
      {!noEqual && <span>=</span>}
      <span
        className={clsx(
          'Result',
          final ? 'text-state-success-text font-bold' : 'decoration-border-strong underline',
        )}
      >
        {typeof children === 'number' ? formatTotal(children) : children}
      </span>
    </span>
  );
};
