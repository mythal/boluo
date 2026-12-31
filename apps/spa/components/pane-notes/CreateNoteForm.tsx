import type { DocumentListItem, ResourceAccess, User } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { documentsKey } from '@boluo/hooks/useQueryDocuments';
import { explainError } from '@boluo/locale/errors';
import { Button } from '@boluo/ui/Button';
import { Field, FieldError } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';
import { type FC, type SubmitEvent, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useSWRConfig } from 'swr';
import { useAccessOptions } from '../../access/useResourceAccess';
import { characterCount, DOCUMENT_TITLE_MAX_LENGTH } from '../../documents/metadata';
import { NoteAccessFields } from '../notes/NoteAccessFields';
import { TitleTooLong } from '../notes/TitleTooLong';

interface Props {
  spaceId: string;
  currentUser: User;
  onCreated: (documentId: string) => void;
  onCancel: () => void;
}

export const CreateNoteForm: FC<Props> = ({ spaceId, currentUser, onCreated, onCancel }) => {
  const intl = useIntl();
  const { mutate } = useSWRConfig();
  const [title, setTitle] = useState('');
  const [access, setAccess] = useState<ResourceAccess>({
    accessPolicy: 'PUBLIC',
    accessChannelId: null,
  });
  const [isCreating, setIsCreating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const options = useAccessOptions(spaceId, currentUser.id);
  const isLockedOut = options.locksOut(access);
  const trimmedTitle = title.trim();
  const isTitleTooLong = characterCount(trimmedTitle) > DOCUMENT_TITLE_MAX_LENGTH;
  const cannotSubmit = isTitleTooLong || isLockedOut || isCreating;

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (cannotSubmit) return;
    setIsCreating(true);
    setErrorMessage(null);
    const result = await post('/documents/create', null, {
      spaceId,
      kind: 'NOTE',
      title: trimmedTitle,
      access,
    });
    if (result.isErr) {
      setErrorMessage(explainError(intl, result.err));
      setIsCreating(false);
      return;
    }
    const created: DocumentListItem = {
      ...result.some,
      contentModified: result.some.created,
      coverMediaId: null,
    };
    await mutate<DocumentListItem[]>(
      documentsKey(spaceId, currentUser.id),
      (documents = []) => [created, ...documents.filter(({ id }) => id !== created.id)],
      { revalidate: false },
    );
    void mutate(documentsKey(spaceId, currentUser.id));
    onCreated(created.id);
  };

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-3 pt-1">
      <h3 className="text-text-primary text-sm font-semibold">
        <FormattedMessage defaultMessage="New note" />
      </h3>
      <Field
        small
        label={<FormattedMessage defaultMessage="Title" />}
        error={isTitleTooLong && <TitleTooLong />}
      >
        {(control) => (
          <TextInput
            {...control}
            small
            autoFocus
            value={title}
            disabled={isCreating}
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !event.nativeEvent.isComposing && !isCreating) {
                event.preventDefault();
                onCancel();
              }
            }}
            className="w-full"
          />
        )}
      </Field>
      <NoteAccessFields
        access={access}
        options={options}
        isLockedOut={isLockedOut}
        disabled={isCreating}
        onChange={setAccess}
      />
      {errorMessage != null && <FieldError small>{errorMessage}</FieldError>}
      <div className="flex justify-end gap-1.5">
        <Button small disabled={isCreating} onClick={onCancel}>
          <FormattedMessage defaultMessage="Cancel" />
        </Button>
        <Button small variant="primary" type="submit" disabled={cannotSubmit}>
          <FormattedMessage defaultMessage="Create" />
        </Button>
      </div>
    </form>
  );
};
