import type { ApiError, DocumentKind } from '@boluo/api';
import { explainError } from '@boluo/locale/errors';
import type { FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

interface Props {
  error: ApiError;
  kind: DocumentKind;
}

export const DocumentSaveError: FC<Props> = ({ error, kind }) => {
  const intl = useIntl();
  if (error.code !== 'CONFLICT') return explainError(intl, error);
  return kind === 'GRID_MAP' ? (
    <FormattedMessage defaultMessage="This map was just changed or archived by someone else. Please try again." />
  ) : (
    <FormattedMessage defaultMessage="This note was just changed or archived by someone else. Please try again." />
  );
};
