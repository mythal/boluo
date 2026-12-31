import type { FC, ReactNode } from 'react';
import { useIntl } from 'react-intl';
import { hasContent } from '../../documents/status';
import { useExistingNoteSession } from '../../notes/useNoteSession';
import { Notice } from '../entries/Notice';
import { CopyTextButton } from './CopyTextButton';
import { DocumentSaveStatus } from '../DocumentSaveStatus';
import { NoteStoppedNotice } from './NoteStoppedNotice';

interface Props {
  noteKey: string;
  /** Once nothing is left to save. */
  children: ReactNode;
}

/** Edits that were not saved before the user lost access to the note or went offline. */
export const UnsavedNote: FC<Props> = ({ noteKey, children }) => {
  const intl = useIntl();
  const held = useExistingNoteSession(noteKey);
  if (held == null) return children;
  const { session, status } = held;
  if (!hasContent(status) || !session.hasUnsavedEdits) return children;
  const text = session.content.ytext.toJSON();
  return (
    <div className="space-y-3">
      {status.kind === 'stopped' ? (
        <NoteStoppedNotice noteKey={noteKey} session={session} status={status} />
      ) : (
        <div role="alert">
          <Notice>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <DocumentSaveStatus status={status} />
              <CopyTextButton readText={() => text} />
            </div>
          </Notice>
        </div>
      )}
      <section
        aria-label={intl.formatMessage({ defaultMessage: 'Content of the note' })}
        className="wrap-anywhere whitespace-pre-wrap"
      >
        {text}
      </section>
    </div>
  );
};
