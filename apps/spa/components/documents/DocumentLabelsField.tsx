import type { ApiError, DocumentKind, DocumentMetadata } from '@boluo/api';
import Plus from '@boluo/icons/Plus';
import TriangleAlert from '@boluo/icons/TriangleAlert';
import { Badge } from '@boluo/ui/Badge';
import { Field } from '@boluo/ui/Field';
import type { Result } from '@boluo/utils/result';
import { type FC, type ReactNode, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import {
  changeLabels,
  characterCount,
  DOCUMENT_LABEL_MAX_COUNT,
  DOCUMENT_LABEL_MAX_LENGTH,
  type LabelChange,
  normalizeKeyword,
  normalizeTag,
} from '../../documents/metadata';
import type { DocumentMutations } from '../../documents/useDocumentMutations';
import { LabelsInput } from '../LabelsInput';
import { DocumentSaveError } from './DocumentSaveError';

export interface LabelsFieldState {
  readonly labels: readonly string[];
  readonly typed: string;
}

interface Props {
  name: ReactNode;
  placeholder: string;
  labels: readonly string[];
  normalize: (typed: string) => string;
  save: (change: LabelChange) => Promise<Result<unknown, ApiError>>;
  suggestion?: { readonly label: string; readonly text: ReactNode } | null;
  hint?: (shown: LabelsFieldState) => ReactNode;
  kind: DocumentKind;
}

/** Each change is saved on its own and applies to whatever the others made of the labels. */
export const DocumentLabelsField: FC<Props> = ({
  name,
  placeholder,
  labels,
  normalize,
  save,
  suggestion,
  hint,
  kind,
}) => {
  const intl = useIntl();
  const [typed, setTyped] = useState('');
  const [unsaved, setUnsaved] = useState<readonly LabelChange[]>([]);
  const [error, setError] = useState<ApiError | null>(null);

  const shown = unsaved.reduce(changeLabels, labels);
  const isFull = shown.length >= DOCUMENT_LABEL_MAX_COUNT;
  const typedLabel = normalize(typed);
  const isTooLong = characterCount(typedLabel) > DOCUMENT_LABEL_MAX_LENGTH;

  // Two requests about the same label may arrive in the wrong order. Different labels are independent.
  const isUnsaved = (label: string): boolean => unsaved.some((change) => change.label === label);
  const canAdd = typedLabel !== '' && !isTooLong && !isFull && !isUnsaved(typedLabel);

  const apply = async (change: LabelChange) => {
    setError(null);
    setUnsaved((changes) => [...changes, change]);
    const result = await save(change);
    setUnsaved((changes) => changes.filter((other) => other !== change));
    if (result.isErr) setError(result.err);
    return result;
  };
  const addTyped = async () => {
    if (!canAdd) return;
    setTyped('');
    if (labels.includes(typedLabel)) return;
    const { isErr } = await apply({ type: 'Add', label: typedLabel });
    // Give back what was typed, unless the user is already typing the next one.
    if (isErr) setTyped((next) => (next === '' ? typedLabel : next));
  };

  return (
    <Field
      small
      label={name}
      hint={hint?.({ labels: shown, typed: typedLabel })}
      error={
        isTooLong ? (
          <FormattedMessage
            defaultMessage="Use at most {max} characters."
            values={{ max: DOCUMENT_LABEL_MAX_LENGTH }}
          />
        ) : (
          error != null && <DocumentSaveError error={error} kind={kind} />
        )
      }
    >
      {(control) => (
        <LabelsInput
          control={control}
          labels={shown}
          typed={typed}
          placeholder={
            isFull
              ? intl.formatMessage(
                  { defaultMessage: 'At most {max}' },
                  { max: DOCUMENT_LABEL_MAX_COUNT },
                )
              : placeholder
          }
          canType={!isFull}
          canAdd={canAdd}
          canChange={(label) => !isUnsaved(label)}
          suggestion={
            suggestion == null || isFull || shown.includes(suggestion.label) ? null : suggestion
          }
          small
          onType={setTyped}
          onAddTyped={() => void addTyped()}
          onAdd={(label) => void apply({ type: 'Add', label })}
          onRemove={(label) => void apply({ type: 'Remove', label })}
        />
      )}
    </Field>
  );
};

const keywordsHint = (kind: DocumentKind) =>
  function renderKeywordsHint({ labels, typed }: LabelsFieldState): ReactNode {
    if ([...labels, typed].some((keyword) => characterCount(keyword) === 1)) {
      return (
        <span className="text-state-warning-text flex gap-1">
          <TriangleAlert aria-hidden className="h-lh shrink-0" />
          <FormattedMessage defaultMessage="Single-character keywords will match very often in chat." />
        </span>
      );
    }
    if (labels.length > 0) return null;
    return kind === 'GRID_MAP' ? (
      <FormattedMessage defaultMessage="Matching words in chat can be hovered to preview or clicked to open this map." />
    ) : (
      <FormattedMessage defaultMessage="Matching words in chat can be hovered to preview or clicked to open this note." />
    );
  };

export const DocumentMetadataLabels: FC<{
  document: DocumentMetadata;
  edit: DocumentMutations['edit'];
}> = ({ document, edit }) => {
  const intl = useIntl();
  const titleKeyword = normalizeKeyword(document.title);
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
    <>
      <DocumentLabelsField
        kind={document.kind}
        name={<FormattedMessage defaultMessage="Keywords" />}
        placeholder={intl.formatMessage({ defaultMessage: 'Add a keyword' })}
        labels={document.keywords}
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
        hint={keywordsHint(document.kind)}
      />
      <DocumentLabelsField
        kind={document.kind}
        name={<FormattedMessage defaultMessage="Tags" />}
        placeholder={intl.formatMessage({ defaultMessage: 'Add a tag' })}
        labels={document.tags}
        normalize={normalizeTag}
        save={saveLabels('ChangeTags')}
      />
    </>
  );
};

const LabelsRow: FC<{ name: ReactNode; labels: readonly string[] }> = ({ name, labels }) =>
  labels.length > 0 && (
    <div className="flex gap-2 text-sm">
      <dt className="text-text-secondary shrink-0">{name}</dt>
      <dd className="flex min-w-0 flex-wrap gap-1.5">
        {labels.map((label) => (
          <Badge key={label} className="max-w-full">
            <span className="truncate">{label}</span>
          </Badge>
        ))}
      </dd>
    </div>
  );

export const DocumentLabelsList: FC<{
  document: Pick<DocumentMetadata, 'keywords' | 'tags'>;
}> = ({ document }) => {
  if (document.keywords.length === 0 && document.tags.length === 0) return null;
  return (
    <dl className="space-y-2">
      <LabelsRow name={<FormattedMessage defaultMessage="Keywords" />} labels={document.keywords} />
      <LabelsRow name={<FormattedMessage defaultMessage="Tags" />} labels={document.tags} />
    </dl>
  );
};
