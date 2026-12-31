import type { FC } from 'react';
import { FormattedMessage } from 'react-intl';
import type { ShownStatus } from '../../notes/status';

/** Why it stopped and what to do is in `NoteStoppedNotice`. */
export const NoteSaveStatus: FC<{ status: ShownStatus }> = ({ status }) => {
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
