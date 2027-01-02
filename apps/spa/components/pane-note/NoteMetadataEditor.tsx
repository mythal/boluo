import type { DocumentMetadata } from '@boluo/api';
import type { FC } from 'react';
import type { DocumentMutations } from '../../documents/useDocumentMutations';
import { DocumentMetadataLabels } from '../documents/DocumentLabelsField';
import { DocumentTitleField } from '../documents/DocumentTitleField';

interface Props {
  note: DocumentMetadata;
  edit: DocumentMutations['edit'];
}

export const NoteMetadataEditor: FC<Props> = ({ note, edit }) => (
  <div className="space-y-3">
    <DocumentTitleField title={note.title} edit={edit} allowEmpty hideLabel kind="NOTE" />
    <DocumentMetadataLabels document={note} edit={edit} />
  </div>
);
