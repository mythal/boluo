import type { DocumentMetadata } from '@boluo/api';
import type { FC } from 'react';
import { DocumentLabelsList } from '../documents/DocumentLabelsField';
import { NoteTitle } from '../notes/NoteTitle';

export const NoteMetadataView: FC<{ note: DocumentMetadata }> = ({ note }) => (
  <div className="space-y-2">
    <h2 className="text-lg font-bold wrap-break-word">
      <NoteTitle title={note.title} />
    </h2>
    <DocumentLabelsList document={note} />
  </div>
);
