import type { NoteImage, NotePosition } from '@boluo/note';
import type { NoteContent as Content } from '@boluo/note/content';
import { NoteEditor, type NoteEditorHandle, UploadPlaceholder } from '@boluo/note/editor';
import { Failed } from '@boluo/ui/Failed';
import { Loading } from '@boluo/ui/Loading';
import clsx from 'clsx';
import { type FC, type RefObject } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useAwarenessPublisher } from '../../awareness/hooks';
import type { HeldSession } from '../../documents/held-session';
import type { DocumentRef } from '../../documents/transport';
import { noteCursor, useRemoteCursors } from '../../notes/cursors';
import { noteSessions } from '../../notes/note-sessions';
import { useNoteUploads } from '../../notes/useNoteSession';
import { explainUploadError } from '../../upload-error';
import { RetryButton } from '../RetryButton';
import { NoteImageView } from './NoteImageView';
import { StopExplanation } from './NoteStoppedNotice';

interface EditorProps extends DocumentRef {
  noteKey: string;
  content: Content;
  readOnly: boolean;
  editorRef: RefObject<NoteEditorHandle | null>;
  onInsertFiles: (files: readonly File[], position: NotePosition) => void;
}

const NoteTextEditor: FC<EditorProps> = ({
  spaceId,
  documentId,
  noteKey,
  content,
  readOnly,
  editorRef,
  onInsertFiles,
}) => {
  const intl = useIntl();
  const uploads = useNoteUploads(noteKey);
  const remoteCursors = useRemoteCursors(spaceId, documentId);
  const publishCursor = useAwarenessPublisher(documentId, noteCursor);

  const renderImage = (image: NoteImage) => <NoteImageView spaceId={spaceId} image={image} />;
  const renderUpload = (id: string) => {
    const upload = uploads.find((it) => it.id === id);
    if (upload === undefined) return null;
    const { name, status } = upload;
    return (
      <UploadPlaceholder
        name={name}
        status={
          status.type === 'Uploading'
            ? status
            : {
                type: 'Failed',
                reason: explainUploadError(intl, status.error),
                onRetry: () => noteSessions.uploads.retry(id),
              }
        }
        onCancel={() => noteSessions.uploads.cancel(id)}
      />
    );
  };

  return (
    <NoteEditor
      ref={editorRef}
      ytext={content.ytext}
      label={intl.formatMessage({ defaultMessage: 'Content of the note' })}
      readOnly={readOnly}
      placeholder={
        readOnly
          ? intl.formatMessage({ defaultMessage: 'This note is empty.' })
          : intl.formatMessage({ defaultMessage: 'Write something…' })
      }
      remoteCursors={remoteCursors}
      onCursorChange={publishCursor}
      renderImage={renderImage}
      uploads={uploads}
      renderUpload={renderUpload}
      onInsertFiles={onInsertFiles}
      className={clsx(
        '-mx-pane [--note-padding-x:var(--spacing-pane)]',
        readOnly
          ? 'ring-border-focus has-[.cm-content:focus-visible]:ring-2 has-[.cm-content:focus-visible]:ring-inset'
          : '[&_.cm-content]:min-h-64!',
      )}
    />
  );
};

interface Props extends Omit<EditorProps, 'content'> {
  held: HeldSession<Content> | null;
}

export const NoteContent: FC<Props> = ({ held, ...props }) => {
  switch (held?.status.kind) {
    case undefined:
    case 'loading':
    case 'disposed':
      return <Loading />;
    case 'load-failed':
      return (
        <Failed
          title={<FormattedMessage defaultMessage="The note could not be loaded." />}
          message={<RetryButton isRetrying={false} onRetry={() => held?.session.poke()} />}
        />
      );
    case 'cannot-open':
      return (
        <Failed
          title={<FormattedMessage defaultMessage="The note could not be loaded." />}
          message={<StopExplanation reason={held.status.reason} />}
        />
      );
    case 'saved':
    case 'saving':
    case 'retrying':
    case 'stopped':
      return <NoteTextEditor {...props} content={held.session.content} />;
  }
};
