import type { Character } from '@boluo/api';
import { get } from '@boluo/api-browser';
import Plus from '@boluo/icons/Plus';
import Trash from '@boluo/icons/Trash';
import { Button } from '@boluo/ui/Button';
import { Field, FieldGroup } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';
import { unwrap } from '@boluo/utils/result';
import type { FC } from 'react';
import { useFieldArray, useFormContext, type FieldError } from 'react-hook-form';
import { FormattedMessage, useIntl } from 'react-intl';
import type { CharacterEditValues } from './character-edit-types';
import { shouldCheckCharacterIdentifier } from './character-edit-validation';
import { isValidEntryKey } from '../../entries/metadata';

const MAX_ALIASES = 4;

const CheckingAvailability = () => (
  <FormattedMessage defaultMessage="Checking identifier availability…" />
);

interface IdentifierErrorProps {
  message: string;
  isRetryable: boolean;
  isRetryDisabled: boolean;
  onRetry: () => void;
}

const IdentifierError: FC<IdentifierErrorProps> = ({
  message,
  isRetryable,
  isRetryDisabled,
  onRetry,
}) => (
  <>
    {message}
    {isRetryable && (
      <div className="mt-1">
        <Button small disabled={isRetryDisabled} onClick={onRetry}>
          <FormattedMessage defaultMessage="Retry" />
        </Button>
      </div>
    )}
  </>
);

interface Props {
  character: Character;
  disabled: boolean;
  identifierConflict: string | undefined;
  onIdentifierChange: () => void;
}

export const CharacterIdentifierFields: FC<Props> = ({
  character,
  disabled,
  identifierConflict,
  onIdentifierChange,
}) => {
  const intl = useIntl();
  const {
    control,
    register,
    trigger,
    formState: { errors, validatingFields },
  } = useFormContext<CharacterEditValues>();
  const {
    fields: aliases,
    append: appendAlias,
    remove: removeAlias,
  } = useFieldArray({ control, name: 'aliases' });
  const identifierTakenMessage = intl.formatMessage({
    defaultMessage: 'This character identifier is already in use.',
  });
  const identifierCheckFailedMessage = intl.formatMessage({
    defaultMessage: 'Could not check identifier availability. Try again.',
  });
  const invalidIdentifierMessage = intl.formatMessage({
    defaultMessage: 'Use 1–64 letters, numbers, emoji, or supported punctuation, without spaces.',
  });

  const checkIdentifier = async (identifier: string, originalValue: string | null) => {
    const trimmedIdentifier = identifier.trim();
    if (!shouldCheckCharacterIdentifier(trimmedIdentifier, originalValue)) return true;
    try {
      const available = await get('/characters/check_identifier', {
        spaceId: character.spaceId,
        characterId: character.id,
        identifier: trimmedIdentifier,
      }).then(unwrap);
      return available || identifierTakenMessage;
    } catch {
      return identifierCheckFailedMessage;
    }
  };
  const isCheckFailure = (error: FieldError | undefined) =>
    error?.type === 'available' && error.message === identifierCheckFailedMessage;

  const keyRegistration = register('key', {
    validate: {
      valid: (value) => isValidEntryKey(value.trim()) || invalidIdentifierMessage,
      available: (value) => checkIdentifier(value, character.key),
    },
  });
  const keyError = errors.key;

  return (
    <>
      <Field
        small
        label={<FormattedMessage defaultMessage="Character key" />}
        hint={
          <>
            <FormattedMessage defaultMessage="Primary identifier used by the system, without spaces." />
            {validatingFields.key === true && (
              <div>
                <CheckingAvailability />
              </div>
            )}
          </>
        }
        invalid={identifierConflict != null}
        error={
          keyError?.message != null && (
            <IdentifierError
              message={keyError.message}
              isRetryable={isCheckFailure(keyError)}
              isRetryDisabled={disabled || validatingFields.key === true}
              onRetry={() => void trigger('key')}
            />
          )
        }
      >
        {(control) => (
          <TextInput
            {...control}
            {...keyRegistration}
            disabled={disabled}
            onChange={(event) => {
              onIdentifierChange();
              void keyRegistration.onChange(event);
            }}
          />
        )}
      </Field>
      <FieldGroup
        small
        className="@md:col-span-2"
        label={<FormattedMessage defaultMessage="Aliases" />}
        hint={<FormattedMessage defaultMessage="Identifiers used to refer to this character." />}
        error={identifierConflict}
      >
        <div className="flex flex-col gap-1">
          {aliases.length > 0 && (
            <div className="grid gap-2 @md:grid-cols-2">
              {aliases.map((alias, index) => {
                const aliasRegistration = register(`aliases.${index}.value`, {
                  validate: {
                    valid: (value) =>
                      value.trim() === '' ||
                      isValidEntryKey(value.trim()) ||
                      invalidIdentifierMessage,
                    available: (value) =>
                      value.trim() === '' || checkIdentifier(value, alias.originalValue),
                  },
                });
                const aliasError = errors.aliases?.[index]?.value;
                const aliasIsValidating = validatingFields.aliases?.[index]?.value === true;
                return (
                  <Field
                    key={alias.id}
                    small
                    hideLabel
                    label={
                      <FormattedMessage
                        defaultMessage="Alias {number}"
                        values={{ number: index + 1 }}
                      />
                    }
                    hint={aliasIsValidating && <CheckingAvailability />}
                    invalid={identifierConflict != null}
                    error={
                      aliasError?.message != null && (
                        <IdentifierError
                          message={aliasError.message}
                          isRetryable={isCheckFailure(aliasError)}
                          isRetryDisabled={disabled || aliasIsValidating}
                          onRetry={() => void trigger(`aliases.${index}.value`)}
                        />
                      )
                    }
                  >
                    {(control) => (
                      <div className="flex items-stretch gap-2">
                        <TextInput
                          {...control}
                          {...aliasRegistration}
                          className="min-w-0 flex-1"
                          disabled={disabled}
                          onChange={(event) => {
                            onIdentifierChange();
                            void aliasRegistration.onChange(event);
                          }}
                        />
                        <Button
                          small
                          className="shrink-0 self-stretch"
                          disabled={disabled}
                          aria-label={intl.formatMessage(
                            { defaultMessage: 'Remove alias {number}' },
                            { number: index + 1 },
                          )}
                          onClick={() => {
                            onIdentifierChange();
                            removeAlias(index);
                          }}
                        >
                          <Trash />
                        </Button>
                      </div>
                    )}
                  </Field>
                );
              })}
            </div>
          )}

          <div>
            <Button
              small
              disabled={disabled || aliases.length >= MAX_ALIASES}
              onClick={() => {
                onIdentifierChange();
                appendAlias({ value: '', originalValue: null });
              }}
            >
              <Plus />
              <FormattedMessage defaultMessage="Add alias" />
            </Button>
          </div>
        </div>
      </FieldGroup>
    </>
  );
};
