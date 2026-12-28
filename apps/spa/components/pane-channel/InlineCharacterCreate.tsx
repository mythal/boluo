import Plus from '@boluo/icons/Plus';
import { Button } from '@boluo/ui/Button';
import { FieldError } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';
import { type FC, type ReactNode, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useQuickCreateCharacter } from '../../hooks/useQuickCreateCharacter';

type FormVisibility = 'collapsed' | 'expanded' | 'expanded-focused';

interface Props {
  suggestedName: string;
  defaultExpanded?: boolean;
  hint?: ReactNode;
  onCreate: (name: string) => Promise<void>;
}

export const InlineCharacterCreate: FC<Props> = ({
  suggestedName,
  defaultExpanded = false,
  hint,
  onCreate,
}) => {
  const intl = useIntl();
  const [visibility, setVisibility] = useState<FormVisibility>(() =>
    defaultExpanded ? 'expanded' : 'collapsed',
  );
  const { name, setName, trimmedName, isCreating, errorMessage, submit } = useQuickCreateCharacter({
    initialName: defaultExpanded ? suggestedName : '',
    onSubmitName: onCreate,
  });

  const handleCreate = async () => {
    const created = await submit();
    if (created) {
      setVisibility('collapsed');
    }
  };

  if (visibility === 'collapsed') {
    return (
      <Button
        small
        onClick={() => {
          setName((current) => (current.trim() === '' ? suggestedName : current));
          setVisibility('expanded-focused');
        }}
      >
        <Plus />
        <FormattedMessage defaultMessage="New character" />
      </Button>
    );
  }

  return (
    <div className="space-y-2">
      {hint && <div className="text-text-secondary text-xs">{hint}</div>}
      <TextInput
        autoFocus={visibility === 'expanded-focused'}
        value={name}
        disabled={isCreating}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !defaultExpanded && !isCreating) {
            event.preventDefault();
            event.stopPropagation();
            setVisibility('collapsed');
            return;
          }
          if (event.key !== 'Enter') return;
          event.preventDefault();
          event.stopPropagation();
          void handleCreate();
        }}
        placeholder={intl.formatMessage({ defaultMessage: 'Character name' })}
        className="w-full"
      />
      <div className="flex justify-end gap-1">
        {!defaultExpanded && (
          <Button small disabled={isCreating} onClick={() => setVisibility('collapsed')}>
            <FormattedMessage defaultMessage="Cancel" />
          </Button>
        )}
        <Button
          small
          variant="primary"
          disabled={trimmedName === '' || isCreating}
          onClick={() => void handleCreate()}
        >
          <FormattedMessage defaultMessage="Create" />
        </Button>
      </div>
      {errorMessage != null && <FieldError small>{errorMessage}</FieldError>}
    </div>
  );
};
