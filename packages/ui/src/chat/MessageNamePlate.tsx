import clsx from 'clsx';
import { type FC, type ReactNode } from 'react';
import { NameColon } from './NameColon';
import { NameWithInGameIndicator } from './InGameIndicator';
import { TIME_UNDER_TOOLBAR_STYLE } from './message-control';

interface Props {
  children: ReactNode;
  timestamp?: ReactNode;
  inGameIndicator?: ReactNode;
  shouldConcealNameOnLeft?: boolean;
  isMaster?: boolean;
}

export const MessageNamePlate: FC<Props> = ({
  children,
  timestamp,
  inGameIndicator,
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
          <NameWithInGameIndicator inGameIndicator={inGameIndicator}>
            {children}
            <NameColon isMaster={isMaster} />
          </NameWithInGameIndicator>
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
