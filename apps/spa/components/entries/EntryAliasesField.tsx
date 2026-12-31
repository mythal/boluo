import { Field } from '@boluo/ui/Field';
import clsx from 'clsx';
import { type FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { MAX_ENTRY_ALIASES } from '../../entries/metadata';
import { LabelsInput } from '../LabelsInput';

interface Props {
  aliases: readonly string[];
  pendingAlias: string;
  error: string | null;
  suggestion?: string | null;
  disabled: boolean;
  small?: boolean;
  onChange: (aliases: string[]) => void;
  onPendingAliasChange: (pendingAlias: string) => void;
  onCommit: () => void;
}

export const EntryAliasesField: FC<Props> = ({
  aliases,
  pendingAlias,
  error,
  suggestion = null,
  disabled,
  small = false,
  onChange,
  onPendingAliasChange,
  onCommit,
}) => {
  const intl = useIntl();
  const isFull = aliases.length >= MAX_ENTRY_ALIASES;
  return (
    <Field
      small={small}
      label={<FormattedMessage defaultMessage="Aliases" />}
      aside={
        <span
          className={clsx(
            'text-text-muted ml-auto font-mono tabular-nums',
            small ? 'text-xs' : 'text-sm',
          )}
        >
          {aliases.length} / {MAX_ENTRY_ALIASES}
        </span>
      }
      hint={
        <FormattedMessage defaultMessage="Also matched by commands—handy for shorthands or localized names." />
      }
      error={error}
    >
      {(control) => (
        <LabelsInput
          control={control}
          labels={aliases}
          typed={pendingAlias}
          placeholder={
            isFull
              ? intl.formatMessage(
                  { defaultMessage: 'Maximum of {max} aliases reached.' },
                  { max: MAX_ENTRY_ALIASES },
                )
              : intl.formatMessage({ defaultMessage: 'Enter an alias' })
          }
          canType={!disabled && !isFull}
          canAdd={!disabled && !isFull && pendingAlias.trim() !== ''}
          canChange={() => !disabled}
          suggestion={
            suggestion == null
              ? null
              : {
                  label: suggestion,
                  text: (
                    <FormattedMessage
                      defaultMessage='+ Add "{name}" as alias'
                      values={{ name: suggestion }}
                    />
                  ),
                }
          }
          small={small}
          isInputBelow
          textClassName="font-mono"
          onType={onPendingAliasChange}
          onAddTyped={onCommit}
          onAdd={(alias) => onChange([...aliases, alias])}
          onRemove={(alias) => onChange(aliases.filter((item) => item !== alias))}
        />
      )}
    </Field>
  );
};
