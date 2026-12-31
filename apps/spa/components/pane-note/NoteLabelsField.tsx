import type { ApiError } from '@boluo/api';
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
} from '../../documents/metadata';
import { LabelsInput } from '../LabelsInput';
import { NoteSaveError } from './NoteSaveError';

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
}

/** Each change is saved on its own and applies to whatever the others made of the labels. */
export const NoteLabelsField: FC<Props> = ({
  name,
  placeholder,
  labels,
  normalize,
  save,
  suggestion,
  hint,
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
          error != null && <NoteSaveError error={error} />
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
