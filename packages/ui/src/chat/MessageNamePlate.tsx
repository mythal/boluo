import clsx from 'clsx';
import { type FC, type ReactNode } from 'react';
import { NameColon } from './NameColon';
import { TIME_UNDER_TOOLBAR_STYLE } from './message-control';

interface Props {
  children: ReactNode;
  timestamp?: ReactNode;
  shouldConcealNameOnLeft?: boolean;
  isMaster?: boolean;
}

export const MessageNamePlate: FC<Props> = ({
  children,
  timestamp,
  shouldConcealNameOnLeft = false,
  isMaster = false,
}) => {
  return (
    <div
      className={clsx(
        'irc:block irc:text-right self-start',
        shouldConcealNameOnLeft ? 'hidden' : 'flex min-w-0 items-baseline justify-between gap-2',
      )}
    >
      {!shouldConcealNameOnLeft && (
        <>
          <span className="min-w-0">
            {children}
            <NameColon isMaster={isMaster} />
          </span>
          {timestamp != null && (
            <span className={clsx('irc:hidden shrink-0 select-none', TIME_UNDER_TOOLBAR_STYLE)}>
              {timestamp}
            </span>
          )}
        </>
      )}
    </div>
  );
};
