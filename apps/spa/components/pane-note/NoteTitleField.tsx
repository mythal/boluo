import { Field } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';
import type { FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { characterCount, DOCUMENT_TITLE_MAX_LENGTH } from '../../documents/metadata';
import type { DocumentMutations } from '../../documents/useDocumentMutations';
import { useFieldDraft } from '../../documents/useFieldDraft';
import { TitleTooLong } from '../notes/TitleTooLong';
import { RetryButton } from '../RetryButton';
import { NoteSaveError } from './NoteSaveError';
import { OvertakenNotice } from './OvertakenNotice';

interface Props {
  title: string;
  edit: DocumentMutations['edit'];
}

const isSameTitle = (a: string, b: string): boolean => a.trim() === b.trim();

export const NoteTitleField: FC<Props> = ({ title, edit }) => {
  const intl = useIntl();
  const draft = useFieldDraft({
    current: title,
    isSame: isSameTitle,
    save: (title, base) => edit({ type: 'SetTitle', title, base }),
  });
  const { phase } = draft;
  const isTooLong = characterCount(draft.value.trim()) > DOCUMENT_TITLE_MAX_LENGTH;
  const isSaving = phase.type === 'Saving';

  return (
    <div className="space-y-2">
      <Field
        small
        hideLabel
        label={<FormattedMessage defaultMessage="Title" />}
        error={
          isTooLong ? (
            <TitleTooLong />
          ) : (
            phase.type === 'Failed' && (
              <>
                <NoteSaveError error={phase.error} />{' '}
                <RetryButton isRetrying={false} onRetry={() => void draft.commit()} />
              </>
            )
          )
        }
      >
        {(control) => (
          <TextInput
            {...control}
            value={draft.value}
            readOnly={isSaving}
            aria-busy={isSaving}
            placeholder={intl.formatMessage({ defaultMessage: 'Untitled' })}
            onChange={(event) => draft.change(event.target.value)}
            onBlur={() => {
              if (!isTooLong) void draft.commit();
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === 'Enter') {
                event.currentTarget.blur();
              } else if (event.key === 'Escape' && draft.isEdited) {
                event.preventDefault();
                draft.discard();
              }
            }}
            className="w-full text-lg font-bold"
          />
        )}
      </Field>
      {draft.isOvertaken && (
        <OvertakenNotice
          disabled={isSaving || isTooLong}
          onDiscard={draft.discard}
          onOverwrite={() => void draft.overwrite()}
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
