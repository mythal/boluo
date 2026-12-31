import type { StopReason } from '@boluo/document-sync';
import Trash from '@boluo/icons/Trash';
import { RefreshButton } from '@boluo/ui/RefreshButton';
import type { FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { noteSessions } from '../../notes/note-sessions';
import type { NoteSession } from '../../notes/NoteSessions';
import type { StoppedStatus } from '../../notes/status';
import { Notice } from '../entries/Notice';
import { ConfirmButton } from './ConfirmButton';
import { CopyTextButton } from './CopyTextButton';

export const StopExplanation: FC<{ reason: StopReason }> = ({ reason }) => {
  switch (reason) {
    case 'no-permission':
      return <FormattedMessage defaultMessage="You no longer have access to this note." />;
    case 'not-found':
      return <FormattedMessage defaultMessage="This note no longer exists." />;
    case 'archived':
      return <FormattedMessage defaultMessage="This note was archived." />;
    case 'too-large':
      return (
        <FormattedMessage defaultMessage="This note is too large to save. Trim it or move part to another note." />
      );
    case 'invalid':
      return <FormattedMessage defaultMessage="Recent changes could not be saved." />;
    case 'unsupported-format':
      return (
        <FormattedMessage defaultMessage="This note was edited in a newer version of Boluo. Refresh the page to continue." />
      );
    case 'broken-content':
      return (
        <FormattedMessage defaultMessage="Could not read this note. Refresh the page to try again." />
      );
  }
};

interface Props {
  noteKey: string;
  session: NoteSession;
  status: StoppedStatus;
}

export const NoteStoppedNotice: FC<Props> = ({
  noteKey,
  session,
  status: { reason, recovery, hasUnsavedEdits },
}) => (
  <div role="alert">
    <Notice>
      <p>
        <StopExplanation reason={reason} />{' '}
        {hasUnsavedEdits && (
          <FormattedMessage defaultMessage="Unsaved changes are only kept here—copy them if needed." />
        )}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {recovery === 'reload' && (
          <RefreshButton small>
            <FormattedMessage defaultMessage="Refresh" />
          </RefreshButton>
        )}
        {hasUnsavedEdits && (
          <>
            <CopyTextButton readText={() => session.content.ytext.toJSON()} />
            <ConfirmButton
              label={
                <>
                  <Trash />
                  <FormattedMessage defaultMessage="Discard changes" />
                </>
              }
              confirmLabel={<FormattedMessage defaultMessage="Discard" />}
              question={
                <FormattedMessage defaultMessage="Discard unsaved changes? This cannot be undone." />
              }
              onConfirm={() => noteSessions.discard(noteKey)}
            />
          </>
        )}
      </div>
    </Notice>
  </div>
);
