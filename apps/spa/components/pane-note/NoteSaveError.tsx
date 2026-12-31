import type { ApiError } from '@boluo/api';
import { explainError } from '@boluo/locale/errors';
import type { FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

export const NoteSaveError: FC<{ error: ApiError }> = ({ error }) => {
  const intl = useIntl();
  return error.code === 'CONFLICT' ? (
    <FormattedMessage defaultMessage="This note was just changed or archived by someone else. Please try again." />
  ) : (
    explainError(intl, error)
  );
};
