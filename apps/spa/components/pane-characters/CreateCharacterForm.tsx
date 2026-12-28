import type { Character } from '@boluo/api';
import { Button } from '@boluo/ui/Button';
import { Field, FieldError } from '@boluo/ui/Field';
import { TextArea, TextInput } from '@boluo/ui/TextInput';
import { type FC, type KeyboardEvent, type SubmitEvent, useCallback, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { useSWRConfig } from 'swr';
import { createQuickCharacter } from '../../characters/quickCreate';
import { useQuickCreateCharacter } from '../../hooks/useQuickCreateCharacter';

const MAX_CHARACTER_NAME_LENGTH = 32;
const MAX_CHARACTER_DESCRIPTION_LENGTH = 512;

interface Props {
  spaceId: string;
  onCreated: (character: Character) => void;
  onCancel: () => void;
}

export const CreateCharacterForm: FC<Props> = ({ spaceId, onCreated, onCancel }) => {
  const { mutate } = useSWRConfig();
  const [description, setDescription] = useState('');
  const trimmedDescription = description.trim();
  const onSubmitName = useCallback(
    async (validName: string) => {
      const character = await createQuickCharacter(spaceId, validName, mutate, {
        description: trimmedDescription,
      });
      setDescription('');
      onCreated(character);
    },
    [mutate, onCreated, spaceId, trimmedDescription],
  );
  const { name, setName, trimmedName, isCreating, errorMessage, clearError, submit } =
    useQuickCreateCharacter({ onSubmitName });

  const nameTooLong = Array.from(trimmedName).length > MAX_CHARACTER_NAME_LENGTH;
  const descriptionTooLong =
    Array.from(trimmedDescription).length > MAX_CHARACTER_DESCRIPTION_LENGTH;
  const cannotSubmit = trimmedName === '' || nameTooLong || descriptionTooLong || isCreating;

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (cannotSubmit) return;
    void submit();
  };

  const handleEscape = (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (event.key === 'Escape' && !isCreating) {
      event.preventDefault();
      onCancel();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2.5 pt-1">
      <h3 className="text-text-primary text-sm font-semibold">
        <FormattedMessage defaultMessage="New character" />
      </h3>

      <Field
        small
        label={<FormattedMessage defaultMessage="Character name" />}
        error={
          nameTooLong && (
            <FormattedMessage
              defaultMessage="Character name must be at most {maxLength} characters."
              values={{ maxLength: MAX_CHARACTER_NAME_LENGTH }}
            />
          )
        }
      >
        {(control) => (
          <TextInput
            {...control}
            autoFocus
            value={name}
            disabled={isCreating}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={handleEscape}
            className="w-full py-1.5 text-sm"
          />
        )}
      </Field>

      <Field
        small
        label={<FormattedMessage defaultMessage="Description" />}
        error={
          descriptionTooLong && (
            <FormattedMessage
              defaultMessage="Description must be at most {maxLength} characters."
              values={{ maxLength: MAX_CHARACTER_DESCRIPTION_LENGTH }}
            />
          )
        }
      >
        {(control) => (
          <TextArea
            {...control}
            autoGrow
            value={description}
            disabled={isCreating}
            onChange={(event) => {
              setDescription(event.target.value);
              clearError();
            }}
            onKeyDown={handleEscape}
            className="py-1.5 text-sm"
          />
        )}
      </Field>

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
