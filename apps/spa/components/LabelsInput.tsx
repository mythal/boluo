import Plus from '@boluo/icons/Plus';
import X from '@boluo/icons/X';
import { Badge } from '@boluo/ui/Badge';
import { Button } from '@boluo/ui/Button';
import { TextInput } from '@boluo/ui/TextInput';
import clsx from 'clsx';
import type { ComponentProps, FC, ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

interface Props {
  /** From the `Field` around this. */
  control: Pick<ComponentProps<'input'>, 'id' | 'aria-describedby' | 'aria-invalid'>;
  labels: readonly string[];
  typed: string;
  placeholder: string;
  canType: boolean;
  canAdd: boolean;
  canChange: (label: string) => boolean;
  suggestion: { readonly label: string; readonly text: ReactNode } | null;
  small?: boolean;
  /** Puts the input under the labels instead of after the last one. */
  isInputBelow?: boolean;
  /** For the labels and the input. */
  textClassName?: string;
  onType: (typed: string) => void;
  onAddTyped: () => void;
  onAdd: (label: string) => void;
  onRemove: (label: string) => void;
}

export const LabelsInput: FC<Props> = ({
  control,
  labels,
  typed,
  placeholder,
  canType,
  canAdd,
  canChange,
  suggestion,
  small = false,
  isInputBelow = false,
  textClassName,
  onType,
  onAddTyped,
  onAdd,
  onRemove,
}) => {
  const intl = useIntl();
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {labels.map((label) => (
        <Badge
          key={label}
          size="md"
          title={intl.formatMessage({ defaultMessage: 'Remove' })}
          aria-label={intl.formatMessage({ defaultMessage: 'Remove {label}' }, { label })}
          onClick={canChange(label) ? () => onRemove(label) : undefined}
          className={clsx('max-w-full', textClassName)}
        >
          <span className="truncate">{label}</span>
          <X className="text-text-muted h-3.5 w-3.5 shrink-0" />
        </Badge>
      ))}
      {suggestion != null && (
        <Badge
          size="md"
          onClick={canChange(suggestion.label) ? () => onAdd(suggestion.label) : undefined}
          className="max-w-full border-dashed"
        >
          {suggestion.text}
        </Badge>
      )}
      <div
        className={clsx(
          'flex min-w-48 flex-1 items-center gap-1.5',
          isInputBelow && 'mt-0.5 basis-full',
        )}
      >
        <TextInput
          {...control}
          small={small}
          className={clsx('w-full min-w-0 flex-1', textClassName)}
          disabled={!canType}
          placeholder={placeholder}
          value={typed}
          onChange={(event) => onType(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === 'Enter') {
              event.preventDefault();
              onAddTyped();
            }
          }}
        />
        <Button small={small} className="shrink-0" disabled={!canAdd} onClick={onAddTyped}>
          <Plus className="h-3.5 w-3.5" />
          <FormattedMessage defaultMessage="Add" />
        </Button>
      </div>
    </div>
  );
};
