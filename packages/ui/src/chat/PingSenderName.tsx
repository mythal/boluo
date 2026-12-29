import Gamemaster from '@boluo/icons/Gamemaster';
import { type FC } from 'react';
import { useIntl } from 'react-intl';
import Icon from '../Icon';

interface Props {
  name: string;
  isMaster: boolean;
}

export const PingSenderName: FC<Props> = ({ name, isMaster }) => {
  const intl = useIntl();
  if (!isMaster) return name;
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-0.5 align-bottom">
      <span className="truncate">{name}</span>
      <Icon
        icon={Gamemaster}
        noStrut
        className="shrink-0"
        label={intl.formatMessage({ defaultMessage: 'Game Master' })}
      />
    </span>
  );
};
