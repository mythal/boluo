import { replaceText } from '@boluo/note/content';
import type { FC } from 'react';
import type { DocumentRef } from '../../documents/transport';
import type { NoteSession } from '../../notes/NoteSessions';
import { DocumentHistory } from '../documents/DocumentHistory';
import { NameVersionForm } from './NameVersionForm';
import { NoteVersionPreview } from './NoteVersionPreview';

interface Props extends DocumentRef {
  session: NoteSession;
  /** Old versions of a note that cannot be edited can only be read. */
  canEdit: boolean;
  onClose: () => void;
  onRestored?: () => void;
}

export const NoteHistory: FC<Props> = ({
  spaceId,
  documentId,
  session,
  canEdit,
  onClose,
  onRestored,
}) => {
  const note = { spaceId, documentId };

  const restore = (text: string) => {
    replaceText(session.content.ytext, text);
    onClose();
    onRestored?.();
  };

  return (
    <DocumentHistory
      document={note}
      nameForm={canEdit ? <NameVersionForm note={note} session={session} /> : null}
      onClose={onClose}
      renderPreview={(version) => (
        <NoteVersionPreview note={note} version={version} onRestore={canEdit ? restore : null} />
      )}
    />
  );
};
