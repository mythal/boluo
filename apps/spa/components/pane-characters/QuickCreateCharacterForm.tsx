import type { Character } from '@boluo/api';
import { Button } from '@boluo/ui/Button';
import { TextInput } from '@boluo/ui/TextInput';
import clsx from 'clsx';
import { type FC, type SubmitEvent, useCallback, useId } from 'react';
import { FormattedMessage } from 'react-intl';
import { useSWRConfig } from 'swr';
import { createQuickCharacter } from '../../characters/quickCreate';
import { useQuickCreateCharacter } from '../../hooks/useQuickCreateCharacter';

interface Props {
  spaceId: string;
  onCreated: (character: Character) => void;
  onCancel: () => void;
  compact?: boolean;
  className?: string;
}

export const QuickCreateCharacterForm: FC<Props> = ({
  spaceId,
  onCreated,
  onCancel,
  compact = false,
  className,
}) => {
  const inputId = useId();
  const { mutate } = useSWRConfig();
  const onSubmitName = useCallback(
    async (trimmedName: string) => {
      const character = await createQuickCharacter(spaceId, trimmedName, mutate);
      onCreated(character);
    },
    [mutate, onCreated, spaceId],
  );
  const { name, setName, trimmedName, isCreating, errorMessage, submit } = useQuickCreateCharacter({
    onSubmitName,
  });

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submit();
  };

  return (
    <form onSubmit={handleSubmit} className={clsx('flex flex-col gap-2', className)}>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={inputId} className={clsx('font-bold', compact && 'text-sm')}>
          <FormattedMessage defaultMessage="Create character" />
        </label>
        <TextInput
          id={inputId}
          autoFocus
          value={name}
          disabled={isCreating}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !isCreating) {
              event.preventDefault();
              onCancel();
            }
          }}
          className={clsx('w-full', compact && 'py-1.5 text-sm')}
        />
      </div>
      <div className="flex justify-end gap-1">
        <Button small disabled={isCreating} onClick={onCancel}>
          <FormattedMessage defaultMessage="Cancel" />
        </Button>
        <Button small variant="primary" type="submit" disabled={trimmedName === '' || isCreating}>
          <FormattedMessage defaultMessage="Create" />
        </Button>
      </div>
      {errorMessage != null && <div className="text-state-danger-text text-xs">{errorMessage}</div>}
    </form>
  );
};
