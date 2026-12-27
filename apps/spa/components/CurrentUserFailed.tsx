import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { useCurrentUserState } from '../hooks/useCurrentUserState';
import { RetryButton } from './RetryButton';

export const CurrentUserFailed: FC = () => {
  const state = useCurrentUserState();
  if (state.status !== 'failed') return null;
  return (
    <span>
      <FormattedMessage defaultMessage="Failed to load user information." />{' '}
      <RetryButton isRetrying={state.isRetrying} onRetry={state.retry} />
    </span>
  );
};
