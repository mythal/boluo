import type { DocumentVersion } from '@boluo/api';
import type { DocumentSnapshot } from '@boluo/document-sync';
import RotateCcw from '@boluo/icons/RotateCcw';
import type { NoteImage } from '@boluo/note';
import { canReadNote, readNoteText } from '@boluo/note/content';
import { NoteText } from '@boluo/note/editor';
import { Failed } from '@boluo/ui/Failed';
import { Loading } from '@boluo/ui/Loading';
import type { FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { formatIntlDateTime } from '../../date';
import type { DocumentRef } from '../../documents/transport';
import { useDocumentVersion } from '../../documents/useDocumentVersions';
import { blockingError } from '../../scopes/queryError';
import { ConfirmButton } from '../documents/ConfirmButton';
import { CopyTextButton } from './CopyTextButton';
import { NoteImageView } from './NoteImageView';
import { StopExplanation } from './NoteStoppedNotice';

/** Null for a format that only a newer version of the app knows. */
const readNote = ({ format, state }: DocumentSnapshot): string | null =>
  canReadNote(format) ? readNoteText(state) : null;

interface Props {
  note: DocumentRef;
  version: DocumentVersion;
  /** Null if the note cannot be edited. */
  onRestore: ((text: string) => void) | null;
}

export const NoteVersionPreview: FC<Props> = ({ note, version, onRestore }) => {
  const intl = useIntl();
  const { spaceId } = note;
  const query = useDocumentVersion(note, version.seq, readNote);
  const error = blockingError(query);
  const text = query.data;
  const renderImage = (image: NoteImage) => <NoteImageView spaceId={spaceId} image={image} />;
  const title = version.name ?? formatIntlDateTime(intl, version.created);

  if (error != null) {
    return (
      <Failed
        code={error.code}
        title={<FormattedMessage defaultMessage="The version could not be loaded." />}
      />
    );
  }
  if (text === undefined) return <Loading />;
  if (text === null) return <StopExplanation reason="unsupported-format" />;
  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <h3 className="mr-auto font-bold wrap-anywhere">{title}</h3>
        <CopyTextButton readText={() => text} />
        {onRestore && (
          <ConfirmButton
            label={
              <>
                <RotateCcw />
                <FormattedMessage defaultMessage="Restore" />
              </>
            }
            confirmLabel={<FormattedMessage defaultMessage="Restore" />}
            question={
              <FormattedMessage defaultMessage="Replace the current text with this version? You can undo it as long as this note stays open." />
            }
            onConfirm={() => onRestore(text)}
          />
        )}
      </div>
      <NoteText
        text={text}
        label={title}
        renderImage={renderImage}
        className="border-border-default rounded border"
      />
    </>
  );
};
