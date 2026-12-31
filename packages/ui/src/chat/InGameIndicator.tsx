import Mask from '@boluo/icons/Mask';
import MaskOff from '@boluo/icons/MaskOff';
import clsx from 'clsx';
import { type FC, type ReactNode } from 'react';
import { useIntl } from 'react-intl';
import { Delay } from '../Delay';
import Icon from '../Icon';

interface Props {
  inGame: boolean;
  className?: string;
}

export const InGameIndicator: FC<Props> = ({ inGame, className }) => {
  const intl = useIntl();
  const label = inGame
    ? intl.formatMessage({ defaultMessage: 'In Game' })
    : intl.formatMessage({ defaultMessage: 'Out of Game' });
  return (
    <span
      title={label}
      className={clsx(
        'InGameIndicator inline-flex shrink-0 items-center select-none',
        inGame ? 'text-brand-strong' : 'text-text-muted',
        className,
      )}
    >
      <Delay fallback={null}>
        <Icon icon={inGame ? Mask : MaskOff} label={label} noStrut />
      </Delay>
    </span>
  );
};

interface NameWithInGameIndicatorProps {
  inGameIndicator?: ReactNode;
  children: ReactNode;
}

export const NameWithInGameIndicator: FC<NameWithInGameIndicatorProps> = ({
  inGameIndicator,
  children,
}) => {
  if (inGameIndicator == null) {
    return <span className="min-w-0">{children}</span>;
  }
  return (
    <span className="irc:inline inline-flex min-w-0 items-center gap-1">
      <span className="irc:inline-flex irc:mr-1 irc:align-[-0.15em] order-2 inline-flex shrink-0">
        {inGameIndicator}
      </span>
      <span className="order-1 min-w-0">{children}</span>
    </span>
  );
};
