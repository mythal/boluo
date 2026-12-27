import Refresh from '@boluo/icons/Refresh';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import Icon from '@boluo/ui/Icon';
import { Spinner } from '@boluo/ui/Spinner';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';

interface Props {
  isRetrying: boolean;
  onRetry: () => void;
}

export const RetryButton: FC<Props> = ({ isRetrying, onRetry }) => (
  <ButtonInline className="gap-1" onClick={onRetry}>
    {isRetrying ? <Spinner /> : <Icon icon={Refresh} />} <FormattedMessage defaultMessage="Retry" />
  </ButtonInline>
);
