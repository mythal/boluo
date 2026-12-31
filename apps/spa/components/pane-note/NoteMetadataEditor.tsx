import type { DocumentMetadata } from '@boluo/api';
import Plus from '@boluo/icons/Plus';
import TriangleAlert from '@boluo/icons/TriangleAlert';
import type { FC, ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import {
  characterCount,
  DOCUMENT_LABEL_MAX_LENGTH,
  type LabelChange,
  normalizeKeyword,
  normalizeTag,
} from '../../documents/metadata';
import type { DocumentMutations } from '../../documents/useDocumentMutations';
import { type LabelsFieldState, NoteLabelsField } from './NoteLabelsField';
import { NoteTitleField } from './NoteTitleField';

interface Props {
  note: DocumentMetadata;
  edit: DocumentMutations['edit'];
}

const keywordsHint = ({ labels, typed }: LabelsFieldState): ReactNode =>
  [...labels, typed].some((keyword) => characterCount(keyword) === 1) ? (
    <span className="text-state-warning-text flex gap-1">
      <TriangleAlert aria-hidden className="h-lh shrink-0" />
      <FormattedMessage defaultMessage="Single-character keywords will match very often in chat." />
    </span>
  ) : (
    labels.length === 0 && (
      <FormattedMessage defaultMessage="Matching words in chat can be hovered to preview or clicked to open this note." />
    )
  );

export const NoteMetadataEditor: FC<Props> = ({ note, edit }) => {
  const intl = useIntl();
  const titleKeyword = normalizeKeyword(note.title);
  const isTitleUsable =
    titleKeyword !== '' && characterCount(titleKeyword) <= DOCUMENT_LABEL_MAX_LENGTH;

  const saveLabels =
    (type: 'ChangeKeywords' | 'ChangeTags') =>
    ({ type: change, label }: LabelChange) =>
      edit({
        type,
        add: change === 'Add' ? [label] : [],
        remove: change === 'Remove' ? [label] : [],
      });

  return (
    <div className="space-y-3">
      <NoteTitleField title={note.title} edit={edit} />
      <NoteLabelsField
        name={<FormattedMessage defaultMessage="Keywords" />}
        placeholder={intl.formatMessage({ defaultMessage: 'Add a keyword' })}
        labels={note.keywords}
        normalize={normalizeKeyword}
        save={saveLabels('ChangeKeywords')}
        suggestion={
          isTitleUsable
            ? {
                label: titleKeyword,
                text: (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    <FormattedMessage defaultMessage="Use title as keyword" />
                  </>
                ),
              }
            : null
        }
        hint={keywordsHint}
      />
      <NoteLabelsField
        name={<FormattedMessage defaultMessage="Tags" />}
        placeholder={intl.formatMessage({ defaultMessage: 'Add a tag' })}
        labels={note.tags}
        normalize={normalizeTag}
        save={saveLabels('ChangeTags')}
      />
    </div>
  );
};
