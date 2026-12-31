import type { FC } from 'react';
import { FormattedMessage } from 'react-intl';
import type { ContentStatus } from '../documents/status';

export const DocumentSaveStatus: FC<{ status: ContentStatus }> = ({ status }) => {
  switch (status.kind) {
    case 'saved':
      return <FormattedMessage defaultMessage="Saved" />;
    case 'saving':
      return <FormattedMessage defaultMessage="Saving…" />;
    case 'retrying':
      return (
        <span className="text-state-danger-text">
          <FormattedMessage defaultMessage="Could not save. Retrying…" />
        </span>
      );
    case 'stopped':
      return (
        status.hasUnsavedEdits && (
          <span className="text-state-danger-text">
            <FormattedMessage defaultMessage="Could not save." />
          </span>
        )
      );
  }
};
