import type { Character, User } from '@boluo/api';
import { computeColors, isGameColor, parseGameColor } from '@boluo/color';
import { Button } from '@boluo/ui/Button';
import { Field, FieldError } from '@boluo/ui/Field';
import { TextArea, TextInput } from '@boluo/ui/TextInput';
import { useId, useState, type FC } from 'react';
import { FormProvider, useController, useForm } from 'react-hook-form';
import { FormattedMessage, useIntl } from 'react-intl';
import { resolveCharacterColors } from '../../characters/color';
import { ColorEditor } from '../ColorEditor';
import { ColorEditorToggle } from '../ColorEditorToggle';
import { PaneFooterBox } from '../PaneFooterBox';
import { CharacterAccessFields } from './CharacterAccessFields';
import { CharacterIdentifierFields } from './CharacterIdentifierFields';
import type { CharacterEditDraft, CharacterEditValues } from './character-edit-types';
import { CharacterIdentifierConflictError, CharacterStaleError } from './character-errors';
import {
  isCharacterAccessSelectionInvalid,
  useCharacterAccessOptions,
} from '../../characters/permissions';

const MAX_CHARACTER_NAME_LENGTH = 32;
const MAX_CHARACTER_DESCRIPTION_LENGTH = 512;

interface Props {
  character: Character;
  fallbackUser?: User | null;
  onCancel: () => void;
  onSave: (draft: CharacterEditDraft) => Promise<void>;
}

export const CharacterEditForm: FC<Props> = ({ character, fallbackUser, onCancel, onSave }) => {
  const intl = useIntl();
  const [expectedVersion] = useState(character.version);
  const [expectedScopeVersion] = useState(character.scopeVersion);
  const form = useForm<CharacterEditValues>({
    defaultValues: {
      name: character.name,
      key: character.key,
      aliases: character.aliases.map((value) => ({ value, originalValue: value })),
      description: character.description,
      color: character.color,
      accessPolicy: character.accessPolicy,
      accessChannelId: character.accessChannelId,
    },
    mode: 'onChange',
  });
  const {
    control,
    register,
    handleSubmit,
    clearErrors,
    setError,
    formState: { errors, isDirty, isSubmitting, isValid, isValidating },
  } = form;
  const {
    field: colorField,
    fieldState: { error: colorError },
  } = useController({
    control,
    name: 'color',
    rules: {
      validate: (value) =>
        isGameColor(value.trim()) ||
        intl.formatMessage({ defaultMessage: 'Use a valid color value.' }),
    },
  });
  const { field: accessPolicyField } = useController({ control, name: 'accessPolicy' });
  const { field: accessChannelIdField } = useController({ control, name: 'accessChannelId' });
  const colorEditorId = useId();
  const [isColorEditorOpen, setColorEditorOpen] = useState(false);
  const shownColors =
    resolveCharacterColors({ id: character.id, color: colorField.value.trim() }, fallbackUser) ??
    computeColors(character.id, parseGameColor(''));
  const [mutationError, setMutationError] = useState<string | null>(null);
  const {
    channels,
    error: accessOptionsError,
    isLoading: accessOptionsLoading,
    isRetrying: accessOptionsRetrying,
    retry: retryAccessOptions,
    canUseAccess,
  } = useCharacterAccessOptions(character);
  const invalidAccess = isCharacterAccessSelectionInvalid(
    accessOptionsLoading,
    accessOptionsError != null,
    canUseAccess(accessPolicyField.value, accessChannelIdField.value),
  );
  const identifierConflict = errors.root?.identifierConflict?.message;
  const staleError = errors.root?.stale?.message;
  const disabled = isSubmitting;
  const cannotSubmit =
    disabled ||
    !isDirty ||
    !isValid ||
    isValidating ||
    accessOptionsLoading ||
    invalidAccess ||
    identifierConflict != null ||
    staleError != null;

  const clearServerError = () => setMutationError(null);
  const handleColorChange = (color: string) => {
    clearServerError();
    colorField.onChange(color);
  };
  const clearIdentifierConflict = () => {
    setMutationError(null);
    clearErrors('root.identifierConflict');
  };

  const nameRegistration = register('name', {
    validate: {
      required: (value) =>
        value.trim() !== '' ||
        intl.formatMessage({ defaultMessage: 'Character name is required.' }),
      maxLength: (value) =>
        Array.from(value.trim()).length <= MAX_CHARACTER_NAME_LENGTH ||
        intl.formatMessage(
          { defaultMessage: 'Character name must be at most {maxLength} characters.' },
          { maxLength: MAX_CHARACTER_NAME_LENGTH },
        ),
    },
  });
  const descriptionRegistration = register('description', {
    validate: (value) =>
      Array.from(value.trim()).length <= MAX_CHARACTER_DESCRIPTION_LENGTH ||
      intl.formatMessage(
        { defaultMessage: 'Description must be at most {maxLength} characters.' },
        { maxLength: MAX_CHARACTER_DESCRIPTION_LENGTH },
      ),
  });

  const submit = handleSubmit(async (values) => {
    setMutationError(null);
    try {
      await onSave({
        expectedVersion,
        expectedScopeVersion,
        name: values.name.trim(),
        key: values.key.trim(),
        aliases: values.aliases.map(({ value }) => value.trim()).filter((alias) => alias !== ''),
        description: values.description.trim(),
        color: values.color.trim(),
        accessPolicy: values.accessPolicy,
        accessChannelId: values.accessChannelId,
      });
      onCancel();
    } catch (cause) {
      if (cause instanceof CharacterIdentifierConflictError) {
        setError('root.identifierConflict', {
          type: 'server',
          message: intl.formatMessage({
            defaultMessage: 'This character identifier is already in use.',
          }),
        });
      } else if (cause instanceof CharacterStaleError) {
        setError('root.stale', { type: 'server', message: cause.message });
      } else {
        setMutationError(
          cause instanceof Error
            ? cause.message
            : intl.formatMessage({ defaultMessage: 'Failed to update character' }),
        );
      }
    }
  });

  return (
    <FormProvider {...form}>
      <form
        onSubmit={(event) => {
          void submit(event);
        }}
      >
        <div className="p-pane space-y-5">
          <section className="space-y-3">
            <h3 className="text-text-secondary text-sm font-medium">
              <FormattedMessage defaultMessage="Basic information" />
            </h3>
            <div className="grid gap-3 @md:grid-cols-2">
              <Field
                small
                label={<FormattedMessage defaultMessage="Character name" />}
                error={errors.name?.message}
              >
                {(control) => (
                  <TextInput
                    {...control}
                    {...nameRegistration}
                    disabled={disabled}
                    onChange={(event) => {
                      clearServerError();
                      void nameRegistration.onChange(event);
                    }}
                    autoFocus
                  />
                )}
              </Field>
              <CharacterIdentifierFields
                character={character}
                disabled={disabled}
                identifierConflict={identifierConflict}
                onIdentifierChange={clearIdentifierConflict}
              />
            </div>
            <Field
              small
              label={<FormattedMessage defaultMessage="Description" />}
              error={errors.description?.message}
            >
              {(control) => (
                <TextArea
                  {...control}
                  {...descriptionRegistration}
                  disabled={disabled}
                  onChange={(event) => {
                    clearServerError();
                    void descriptionRegistration.onChange(event);
                  }}
                  autoGrow
                />
              )}
            </Field>
            <Field
              small
              label={<FormattedMessage defaultMessage="Color" />}
              hint={
                colorField.value === '' &&
                fallbackUser != null && (
                  <FormattedMessage defaultMessage="Inherits your default color." />
                )
              }
              error={colorError?.message}
            >
              {({ id, 'aria-describedby': describedBy }) => (
                <>
                  <ColorEditorToggle
                    id={id}
                    aria-describedby={describedBy}
                    editorId={colorEditorId}
                    name={character.name}
                    colors={shownColors}
                    isOpen={isColorEditorOpen}
                    onToggle={() => setColorEditorOpen(!isColorEditorOpen)}
                  />
                  {isColorEditorOpen && (
                    <ColorEditor
                      id={colorEditorId}
                      name={character.name}
                      color={colorField.value}
                      colors={shownColors}
                      onTextChange={handleColorChange}
                      onSelectColor={handleColorChange}
                      canInherit={fallbackUser != null}
                      disabled={disabled}
                    />
                  )}
                </>
              )}
            </Field>
          </section>
          <div>
            <CharacterAccessFields
              channels={channels}
              isLoading={accessOptionsLoading || accessOptionsError != null}
              accessPolicy={accessPolicyField.value}
              accessChannelId={accessChannelIdField.value}
              disabled={disabled}
              canUseAccess={canUseAccess}
              onAccessPolicyChange={(value) => {
                clearServerError();
                accessPolicyField.onChange(value);
              }}
              onAccessChannelIdChange={(value) => {
                clearServerError();
                accessChannelIdField.onChange(value);
              }}
            />
            {accessOptionsError != null && (
              <div className="border-state-warning-border bg-state-warning-bg text-state-warning-text mt-3 space-y-2 rounded border p-3 text-sm">
                <div>
                  <FormattedMessage defaultMessage="Could not load access options. Retry the request or save without changing permissions." />
                </div>
                <Button
                  type="button"
                  small
                  disabled={accessOptionsRetrying}
                  onClick={() => void retryAccessOptions()}
                >
                  <FormattedMessage defaultMessage="Retry" />
                </Button>
              </div>
            )}
            {invalidAccess && (
              <div className="mt-2">
                <FieldError small>
                  <FormattedMessage defaultMessage="You cannot edit a character with this permission and access scope." />
                </FieldError>
              </div>
            )}
          </div>
          {staleError != null && (
            <div className="border-state-warning-border bg-state-warning-bg text-state-warning-text space-y-2 rounded border p-3 text-sm">
              <div>{staleError}</div>
              <Button type="button" small onClick={onCancel}>
                <FormattedMessage defaultMessage="Close editor" />
              </Button>
            </div>
          )}
          {mutationError != null && <FieldError>{mutationError}</FieldError>}
        </div>
        <PaneFooterBox>
          <Button type="button" onClick={onCancel} disabled={disabled}>
            <FormattedMessage defaultMessage="Cancel" />
          </Button>
          <Button type="submit" variant="primary" disabled={cannotSubmit}>
            <FormattedMessage defaultMessage="Save Changes" />
          </Button>
        </PaneFooterBox>
      </form>
    </FormProvider>
  );
};
