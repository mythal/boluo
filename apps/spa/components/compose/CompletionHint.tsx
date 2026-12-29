import { Kbd } from '@boluo/ui/Kbd';
import clsx from 'clsx';
import { type FC, type ReactNode } from 'react';
import { useIntl } from 'react-intl';
import { splitTyped } from '../../names/match';

export const AbbreviationHint: FC<{ abbreviation: string; query: string }> = ({
  abbreviation,
  query,
}) => {
  const [typed, rest] = splitTyped(abbreviation, query);
  return (
    <span className="text-text-secondary mr-0.5 font-mono text-sm">
      <b className="text-text-primary font-bold">{typed}</b>
      {rest}
    </span>
  );
};

export const ConfirmingKey: FC<{ isOnlyKeyLeft: boolean; children: ReactNode }> = ({
  isOnlyKeyLeft,
  children,
}) => (
  <span
    className={clsx(
      'inline-flex shrink-0 whitespace-nowrap',
      isOnlyKeyLeft && 'animate-confirming-key',
    )}
  >
    {children}
  </span>
);

export const AlternatingConfirmingKeys: FC<{ first: ReactNode; second: ReactNode }> = ({
  first,
  second,
}) => (
  <span className="grid shrink-0 items-center justify-items-center *:col-start-1 *:row-start-1 motion-reduce:flex">
    <span className="animate-first-key-turn inline-flex">
      <ConfirmingKey isOnlyKeyLeft>{first}</ConfirmingKey>
    </span>
    <span className="animate-second-key-turn inline-flex">
      <ConfirmingKey isOnlyKeyLeft>{second}</ConfirmingKey>
    </span>
  </span>
);

export const AbbreviationWithKey: FC<{
  abbreviation: string;
  query: string;
  confirmingKey: string;
  isOnlyKeyLeft: boolean;
}> = ({ abbreviation, query, confirmingKey, isOnlyKeyLeft }) => (
  <>
    <AbbreviationHint abbreviation={abbreviation} query={query} />
    <ConfirmingKey isOnlyKeyLeft={isOnlyKeyLeft}>
      <Kbd variant="small" bold>
        {confirmingKey}
      </Kbd>
    </ConfirmingKey>
  </>
);

export const SpaceKey: FC = () => {
  const intl = useIntl();
  return (
    <Kbd variant="small">
      {intl.formatMessage({ defaultMessage: 'Space', description: 'The space bar key' })}
    </Kbd>
  );
};
