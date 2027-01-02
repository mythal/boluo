import type { DocumentMetadata } from '@boluo/api';
import { useQueryDocuments } from '@boluo/hooks/useQueryDocuments';
import Edit from '@boluo/icons/Edit';
import History from '@boluo/icons/History';
import NotebookText from '@boluo/icons/NotebookText';
import type { NotePosition } from '@boluo/note';
import type { NoteEditorHandle } from '@boluo/note/editor';
import { Button } from '@boluo/ui/Button';
import { Failed } from '@boluo/ui/Failed';
import { Loading } from '@boluo/ui/Loading';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import clsx from 'clsx';
import { useAtom } from 'jotai';
import { type FC, type ReactNode, useEffect, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useEditPermission } from '../../access/useResourceAccess';
import type { DocumentRef } from '../../documents/transport';
import { useArchiveDocument } from '../../documents/useArchiveDocument';
import { useDocumentKey } from '../../documents/useDocumentKey';
import { useDocumentMutations } from '../../documents/useDocumentMutations';
import { useSetBanner } from '../../hooks/useBanner';
import { formatMediaError, validateMedia } from '../../media';
import { noteSessions } from '../../notes/note-sessions';
import { acceptsEdits, hasContent } from '../../documents/status';
import { useNoteSession } from '../../notes/useNoteSession';
import { blockingError } from '../../scopes/queryError';
import { isNoteEditingAtomFamily } from '../../state/note-editing.atoms';
import { usePaneSlotContext } from '../../state/view.context';
import { AccessSummary } from '../access/AccessFields';
import { Notice } from '../entries/Notice';
import { NoteTitle } from '../notes/NoteTitle';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { PaneHeaderMoreButton } from '../PaneHeaderMoreButton';
import { EVENT_DRIVEN_QUERY_CONFIG } from '../pane/queryConfig';
import { ImagePreviewProvider } from '../pane-channel/ImagePreviewOverlay';
import { CopyTextButton } from './CopyTextButton';
import { ExportNoteButton } from './ExportNoteButton';
import { DocumentAccessForm } from '../documents/DocumentAccessForm';
import { NoteArchiveButton } from './NoteArchiveButton';
import { NoteContent } from './NoteContent';
import { NoteHistory } from './NoteHistory';
import { NoteMetadataEditor } from './NoteMetadataEditor';
import { NoteMetadataView } from './NoteMetadataView';
import { DocumentSaveStatus } from '../DocumentSaveStatus';
import { NoteStoppedNotice } from './NoteStoppedNotice';
import { NoteToolbar } from './NoteToolbar';
import { UnsavedNote } from './UnsavedNote';

/** Lasts as long as the pane, which mounts its contents again when it is docked or floated. */
const useNoteEditing = () => {
  const { instanceId } = usePaneSlotContext();
  if (instanceId == null) {
    throw new Error('PaneNote must be rendered inside a PaneProvider');
  }
  return useAtom(isNoteEditingAtomFamily(instanceId));
};

const NoteView: FC<{ note: DocumentMetadata; noteKey: string }> = ({ note, noteKey }) => {
  const canManage =
    useEditPermission({
      spaceId: note.spaceId,
      ownerId: note.creatorId,
      accessPolicy: note.accessPolicy,
      accessChannelId: note.accessChannelId,
    }) === true;
  const isArchived = note.archivedAt != null;
  const canEdit = canManage && !isArchived;
  const { edit } = useDocumentMutations(note);
  const [moreOpen, setMoreOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [editing, setEditing] = useNoteEditing();

  const intl = useIntl();
  const setBanner = useSetBanner();
  const editorRef = useRef<NoteEditorHandle>(null);
  const held = useNoteSession(noteKey);
  const session = held?.session;
  const setArchived = useArchiveDocument(note, session);
  /** Null while there is no text to show. */
  const status = hasContent(held?.status) ? held.status : null;
  const canWrite = canEdit && status !== null && acceptsEdits(status);
  const isEditing = editing && canEdit;
  const isWriting = isEditing && canWrite;
  const showsHistory = historyOpen && canManage && status !== null;
  const editLabel = intl.formatMessage({ defaultMessage: 'Edit' });
  const readText = () => session?.content.ytext.toJSON() ?? '';

  const toggleEditing = () => {
    if (isEditing) {
      void session?.flush();
      setEditing(false);
    } else {
      setHistoryOpen(false);
      setEditing(true);
    }
  };

  const handleSetArchived = async (archived: boolean) => {
    const outcome = await setArchived(archived);
    if (outcome.kind === 'done' && archived) setEditing(false);
    return outcome;
  };

  // The server may have refused something that is allowed now.
  useEffect(() => session?.resume(), [session, canEdit]);

  const insertFiles = (files: readonly File[], position: NotePosition) => {
    const valid = files.filter((file) => {
      const validated = validateMedia(file);
      if (validated.isErr) {
        setBanner({ level: 'ERROR', content: formatMediaError(intl, validated.err) });
      }
      return validated.isOk;
    });
    noteSessions.uploads.start(noteKey, valid, position);
  };

  return (
    <PaneBox
      header={
        <PaneHeaderBox
          icon={<NotebookText />}
          operators={
            <>
              {status !== null && (isEditing || status.kind !== 'saved') && (
                <span className="text-text-muted text-xs whitespace-nowrap">
                  <DocumentSaveStatus status={status} />
                </span>
              )}
              {canEdit && (
                <PaneHeaderButton
                  active={isEditing}
                  onClick={toggleEditing}
                  aria-label={editLabel}
                  title={editLabel}
                >
                  <Edit />
                  <span className="hidden text-xs @md:inline">
                    <FormattedMessage defaultMessage="Edit" />
                  </span>
                </PaneHeaderButton>
              )}
              <PaneHeaderMoreButton on={moreOpen} toggle={() => setMoreOpen(!moreOpen)} />
            </>
          }
          subheader={
            <>
              {moreOpen && (
                <div className="px-pane space-y-4 pt-1 pb-3">
                  {canEdit && <DocumentAccessForm document={note} edit={edit} />}
                  <div className="flex flex-wrap gap-1.5">
                    {canManage && status !== null && (
                      <Button small on={historyOpen} onClick={() => setHistoryOpen(!historyOpen)}>
                        <History />
                        <FormattedMessage defaultMessage="Version history" />
                      </Button>
                    )}
                    {status !== null && <ExportNoteButton title={note.title} readText={readText} />}
                    {status !== null && <CopyTextButton readText={readText} />}
                    {canEdit && (
                      <NoteArchiveButton isArchived={false} setArchived={handleSetArchived} />
                    )}
                  </div>
                </div>
              )}
              {session && status?.kind === 'stopped' && (
                <div className="px-pane pb-2">
                  <NoteStoppedNotice noteKey={noteKey} session={session} status={status} />
                </div>
              )}
              {isWriting && !showsHistory && (
                <NoteToolbar editorRef={editorRef} onInsertFiles={insertFiles} />
              )}
            </>
          }
        >
          <NoteTitle title={note.title} />
        </PaneHeaderBox>
      }
    >
      <ImagePreviewProvider>
        {showsHistory && session && (
          <div className="p-pane">
            <NoteHistory
              spaceId={note.spaceId}
              documentId={note.id}
              session={session}
              canEdit={canWrite}
              onClose={() => setHistoryOpen(false)}
              onRestored={() => {
                setEditing(true);
                requestAnimationFrame(() => editorRef.current?.focus());
              }}
            />
          </div>
        )}
        {/* Stays, so that restoring a version can be undone. */}
        <div className={clsx('p-pane space-y-3', showsHistory && 'hidden')}>
          {isArchived && (
            <Notice>
              <p className="mb-2">
                <FormattedMessage defaultMessage="This note is archived and cannot be edited, and its keywords are not highlighted in chat." />
              </p>
              {canManage && <NoteArchiveButton isArchived setArchived={handleSetArchived} />}
            </Notice>
          )}
          {isEditing ? (
            <NoteMetadataEditor note={note} edit={edit} />
          ) : (
            <NoteMetadataView note={note} />
          )}
          <AccessSummary
            spaceId={note.spaceId}
            accessPolicy={note.accessPolicy}
            accessChannelId={note.accessChannelId}
          />
          <NoteContent
            spaceId={note.spaceId}
            documentId={note.id}
            noteKey={noteKey}
            held={held}
            readOnly={!isWriting}
            editorRef={editorRef}
            onInsertFiles={insertFiles}
          />
        </div>
      </ImagePreviewProvider>
    </PaneBox>
  );
};

const NoteFallback: FC<{ children: ReactNode }> = ({ children }) => (
  <PaneBox
    header={
      <PaneHeaderBox icon={<NotebookText />}>
        <FormattedMessage defaultMessage="Note" />
      </PaneHeaderBox>
    }
  >
    {children}
  </PaneBox>
);

const MissingNote: FC<{ noteKey: string; children: ReactNode }> = ({ noteKey, children }) => (
  <NoteFallback>
    <div className="p-pane">
      <UnsavedNote noteKey={noteKey}>{children}</UnsavedNote>
    </div>
  </NoteFallback>
);

export const PaneNote: FC<DocumentRef> = ({ spaceId, documentId }) => {
  const query = useQueryDocuments(spaceId, EVENT_DRIVEN_QUERY_CONFIG);
  const noteKey = useDocumentKey({ spaceId, documentId });
  const error = blockingError(query);
  const note = query.data?.find(({ id, kind }) => id === documentId && kind === 'NOTE');

  if (noteKey === null || (query.data == null && error == null)) {
    return (
      <NoteFallback>
        <Loading />
      </NoteFallback>
    );
  }
  if (error != null) {
    return (
      <MissingNote key={noteKey} noteKey={noteKey}>
        <Failed
          code={error.code}
          title={<FormattedMessage defaultMessage="The note could not be loaded." />}
        />
      </MissingNote>
    );
  }
  if (note == null) {
    return (
      <MissingNote key={noteKey} noteKey={noteKey}>
        <Failed
          title={
            <FormattedMessage defaultMessage="This note does not exist, or you cannot view it." />
          }
        />
      </MissingNote>
    );
  }
  return <NoteView key={noteKey} note={note} noteKey={noteKey} />;
};

export default PaneNote;
