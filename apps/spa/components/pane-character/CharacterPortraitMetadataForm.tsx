import type { EntryComponentMatch } from '@boluo/api';
import Save from '@boluo/icons/Save';
import { Button } from '@boluo/ui/Button';
import { Disclosure } from '@boluo/ui/Disclosure';
import { Field } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';
import { toggle } from '@boluo/utils/function';
import { type FC, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import {
  isValidEntryDisplayName,
  isValidEntryKey,
  normalizeEntryDisplayName,
} from '../../entries/metadata';

interface Props {
  entry: EntryComponentMatch;
  disabled: boolean;
  onSubmit: (update: EntryMetadataUpdate) => void;
}

interface EntryMetadataUpdate {
  entry: EntryComponentMatch;
  key: string;
  displayName: string;
}

export const CharacterPortraitMetadataForm: FC<Props> = ({ entry, disabled, onSubmit }) => {
  const [key, setKey] = useState(entry.key);
  const [displayName, setDisplayName] = useState(entry.displayName);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const normalizedKey = key.trim();
  const normalizedDisplayName = normalizeEntryDisplayName(displayName);
  const keyValid = isValidEntryKey(key);
  const displayNameValid = isValidEntryDisplayName(displayName);
  const changed =
    normalizedKey !== entry.key ||
    normalizedDisplayName !== normalizeEntryDisplayName(entry.displayName);

  const reset = () => {
    setKey(entry.key);
    setDisplayName(entry.displayName);
  };

  return (
    <form
      className="border-border-subtle mt-4 space-y-3 border-t pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (changed && keyValid && displayNameValid) {
          onSubmit({ entry, key: normalizedKey, displayName: normalizedDisplayName });
        }
      }}
    >
      <Field
        small
        label={<FormattedMessage defaultMessage="Portrait name" />}
        error={
          !displayNameValid && (
            <FormattedMessage defaultMessage="Use up to 32 characters, or leave empty to use the key." />
          )
        }
      >
        {(control) => (
          <TextInput
            {...control}
            value={displayName}
            placeholder={entry.key}
            disabled={disabled}
            onChange={(event) => setDisplayName(event.target.value)}
          />
        )}
      </Field>
      <Disclosure
        label={<FormattedMessage defaultMessage="Metadata" />}
        open={advancedOpen || !keyValid}
        onToggle={() => setAdvancedOpen(toggle)}
      >
        <Field
          small
          label={<FormattedMessage defaultMessage="Entry key" />}
          hint={
            <FormattedMessage defaultMessage="Primary identifier used by the system, without spaces." />
          }
          error={
            !keyValid && (
              <FormattedMessage defaultMessage="Use 1–64 letters, numbers, emoji, or supported punctuation, without spaces." />
            )
          }
        >
          {(control) => (
            <TextInput
              {...control}
              value={key}
              disabled={disabled}
              onChange={(event) => setKey(event.target.value)}
            />
          )}
        </Field>
      </Disclosure>
      <div className="flex justify-end gap-2">
        <Button type="button" small disabled={disabled || !changed} onClick={reset}>
          <FormattedMessage defaultMessage="Reset" />
        </Button>
        <Button
          type="submit"
          small
          variant="primary"
          disabled={disabled || !changed || !keyValid || !displayNameValid}
        >
          <Save />
          <FormattedMessage defaultMessage="Save" />
        </Button>
      </div>
    </form>
  );
};
