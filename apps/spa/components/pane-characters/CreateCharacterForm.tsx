import type { Character } from '@boluo/api';
import { Button } from '@boluo/ui/Button';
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
        <FormattedMessage defaultMessage="Create character" />
      </h3>

      <label className="flex flex-col gap-1">
        <span className="text-text-secondary text-sm">
          <FormattedMessage defaultMessage="Character name" />
        </span>
        <TextInput
          autoFocus
          value={name}
          disabled={isCreating}
          variant={nameTooLong ? 'error' : 'normal'}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={handleEscape}
          className="w-full py-1.5 text-sm"
        />
        {nameTooLong && (
          <span className="text-state-danger-text text-xs">
            <FormattedMessage
              defaultMessage="Character name must be at most {maxLength} characters."
              values={{ maxLength: MAX_CHARACTER_NAME_LENGTH }}
            />
          </span>
        )}
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-text-secondary text-sm">
          <FormattedMessage defaultMessage="Description" />
        </span>
        <TextArea
          rows={3}
          value={description}
          disabled={isCreating}
          variant={descriptionTooLong ? 'error' : 'normal'}
          onChange={(event) => {
            setDescription(event.target.value);
            clearError();
          }}
          onKeyDown={handleEscape}
          className="w-full py-1.5 text-sm"
        />
        {descriptionTooLong && (
          <span className="text-state-danger-text text-xs">
            <FormattedMessage
              defaultMessage="Description must be at most {maxLength} characters."
              values={{ maxLength: MAX_CHARACTER_DESCRIPTION_LENGTH }}
            />
          </span>
        )}
      </label>

      {errorMessage != null && <div className="text-state-danger-text text-xs">{errorMessage}</div>}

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
