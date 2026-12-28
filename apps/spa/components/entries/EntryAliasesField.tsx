import Plus from '@boluo/icons/Plus';
import X from '@boluo/icons/X';
import { Badge } from '@boluo/ui/Badge';
import { Button } from '@boluo/ui/Button';
import { Field } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';
import clsx from 'clsx';
import { type FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { MAX_ENTRY_ALIASES } from '../../entries/metadata';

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
        <div className="space-y-2">
          {(aliases.length > 0 || suggestion != null) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {aliases.map((alias) => (
                <Badge
                  key={alias}
                  title={intl.formatMessage({ defaultMessage: 'Remove alias' })}
                  aria-label={intl.formatMessage(
                    { defaultMessage: 'Remove alias {alias}' },
                    { alias },
                  )}
                  onClick={
                    disabled ? undefined : () => onChange(aliases.filter((item) => item !== alias))
                  }
                  className="items-center gap-1.5 px-2 py-0.5 font-mono text-sm!"
                >
                  <span>{alias}</span>
                  <X className="text-text-muted h-3.5 w-3.5 shrink-0" />
                </Badge>
              ))}
              {suggestion != null && (
                <Badge
                  onClick={disabled ? undefined : () => onChange([...aliases, suggestion])}
                  className="border-dashed px-2 py-0.5 text-sm!"
                >
                  <FormattedMessage
                    defaultMessage='+ Add "{name}" as alias'
                    values={{ name: suggestion }}
                  />
                </Badge>
              )}
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <TextInput
              {...control}
              small={small}
              className="min-w-0 flex-1 font-mono"
              disabled={disabled || isFull}
              placeholder={
                isFull
                  ? intl.formatMessage(
                      { defaultMessage: 'Maximum of {max} aliases reached.' },
                      { max: MAX_ENTRY_ALIASES },
                    )
                  : intl.formatMessage({ defaultMessage: 'Enter an alias' })
              }
              value={pendingAlias}
              onChange={(event) => onPendingAliasChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                if (event.key === 'Enter') {
                  event.preventDefault();
                  onCommit();
                }
              }}
            />
            <Button
              small={small}
              disabled={disabled || isFull || pendingAlias.trim() === ''}
              onClick={onCommit}
            >
              <Plus className="h-3.5 w-3.5" />
              <FormattedMessage defaultMessage="Add" />
            </Button>
          </div>
        </div>
      )}
    </Field>
  );
};
