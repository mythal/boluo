import type { DocumentKind } from '@boluo/api';
import { Field } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';
import type { FC, ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { characterCount, DOCUMENT_TITLE_MAX_LENGTH } from '../../documents/metadata';
import type { DocumentMutations } from '../../documents/useDocumentMutations';
import { useFieldDraft } from '../../documents/useFieldDraft';
import { TitleTooLong } from './TitleTooLong';
import { RetryButton } from '../RetryButton';
import { OvertakenNotice } from './OvertakenNotice';
import { DocumentSaveError } from './DocumentSaveError';

interface Props {
  title: string;
  edit: DocumentMutations['edit'];
  allowEmpty?: boolean;
  hideLabel?: boolean;
  label?: ReactNode;
  placeholder?: string;
  small?: boolean;
  inputClassName?: string;
  kind: DocumentKind;
}

const isSameTitle = (a: string, b: string): boolean => a.trim() === b.trim();

export const DocumentTitleField: FC<Props> = ({
  title,
  edit,
  allowEmpty = true,
  hideLabel = true,
  label,
  placeholder,
  small = false,
  inputClassName = small ? 'w-full' : 'w-full text-lg font-bold',
  kind,
}) => {
  const intl = useIntl();
  const draft = useFieldDraft({
    current: title,
    isSame: isSameTitle,
    save: (nextTitle, base) =>
      edit({ type: 'SetTitle', title: allowEmpty ? nextTitle : nextTitle.trim(), base }),
  });
  const { phase } = draft;
  const trimmed = draft.value.trim();
  const isEmpty = !allowEmpty && trimmed === '';
  const isTooLong = characterCount(trimmed) > DOCUMENT_TITLE_MAX_LENGTH;
  const isInvalid = isEmpty || isTooLong;
  const isSaving = phase.type === 'Saving';

  const commit = () => {
    if (!isInvalid) void draft.commit();
  };
  const overwrite = () => {
    if (!isInvalid) void draft.overwrite();
  };

  return (
    <div className="space-y-2">
      <Field
        small
        hideLabel={hideLabel}
        label={label ?? <FormattedMessage defaultMessage="Title" />}
        error={
          isEmpty ? (
            <FormattedMessage defaultMessage="Title cannot be empty." />
          ) : isTooLong ? (
            <TitleTooLong />
          ) : (
            phase.type === 'Failed' && (
              <>
                <DocumentSaveError error={phase.error} kind={kind} />{' '}
                <RetryButton isRetrying={false} onRetry={commit} />
              </>
            )
          )
        }
      >
        {(control) => (
          <TextInput
            {...control}
            small={small}
            value={draft.value}
            readOnly={isSaving}
            aria-busy={isSaving}
            placeholder={placeholder ?? intl.formatMessage({ defaultMessage: 'Untitled' })}
            onChange={(event) => draft.change(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === 'Enter') {
                event.currentTarget.blur();
              } else if (event.key === 'Escape' && draft.isEdited) {
                event.preventDefault();
                draft.discard();
              }
            }}
            className={inputClassName}
          />
        )}
      </Field>
      {draft.isOvertaken && (
        <OvertakenNotice
          disabled={isSaving || isInvalid}
          onDiscard={draft.discard}
          onOverwrite={overwrite}
        >
          {title === '' ? (
            <FormattedMessage defaultMessage="Someone else cleared the title while you were editing." />
          ) : (
            <FormattedMessage
              defaultMessage="Someone else changed the title to “{title}” while you were editing."
              values={{ title }}
            />
          )}
        </OvertakenNotice>
      )}
    </div>
  );
};
