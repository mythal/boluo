import clsx from 'clsx';
import { type FC, type Ref } from 'react';

interface Props {
  ref?: Ref<HTMLDivElement>;
  timestamp?: React.ReactNode;
  children?: React.ReactNode;
}

export const MessageToolbarBox: FC<Props> = ({ ref, timestamp, children }) => {
  return (
    <div
      ref={ref}
      className={clsx(
        'MessageToolbar',
        'font-ui',
        'bg-surface-raised border-border-default hover:border-border-strong absolute -top-3 right-2 z-10 flex flex-row items-center rounded border p-0.5 shadow-sm transition-colors select-none',
      )}
    >
      {timestamp != null && (
        <span
          aria-hidden="true"
          className="border-border-subtle irc:hidden mr-0.5 flex items-center border-r px-1.5"
        >
          {timestamp}
        </span>
      )}
      {children}
    </div>
  );
};
