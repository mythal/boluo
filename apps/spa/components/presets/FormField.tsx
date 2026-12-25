import clsx from 'clsx';
import { TextInput } from '@boluo/ui/TextInput';
import { type ComponentPropsWithoutRef, type FC, type ReactNode, useId } from 'react';
import type { FormulaFields } from '../../presets/formula-draft';
import { FieldLabel } from '../entries/Field';

export interface FormProps<T extends FormulaFields> {
  fields: T;
  /** What each field writes in the expression. */
  syntax: Record<string, string>;
  /** The names of fields and the ids of rules that cannot be used. */
  invalid: ReadonlySet<string>;
  suggestionsId: string;
  onChange: (fields: T) => void;
}

/**
 * Shows which part of the expression a field writes, so that the form also teaches it.
 * Fields that write little more than their own value do not need it.
 */
export const SyntaxLabel: FC<{ htmlFor?: string; syntax?: string; children: ReactNode }> = ({
  htmlFor,
  syntax,
  children,
}) => (
  <div className="flex items-baseline gap-1.5">
    <div className="max-w-full shrink-0">
      <FieldLabel htmlFor={htmlFor}>{children}</FieldLabel>
    </div>
    {syntax && (
      <code className="text-text-muted min-w-0 truncate font-mono text-sm" title={syntax}>
        {syntax}
      </code>
    )}
  </div>
);

type FormFieldProps = Pick<ComponentPropsWithoutRef<'input'>, 'inputMode' | 'placeholder'> & {
  className?: string;
  label: ReactNode;
  syntax?: string;
  invalid: boolean;
  suggestionsId?: string;
  value: string;
  onChange: (value: string) => void;
};

export const FormField: FC<FormFieldProps> = ({
  className,
  label,
  syntax,
  invalid,
  suggestionsId,
  value,
  onChange,
  ...props
}) => {
  const id = useId();
  return (
    <div className={clsx('min-w-0 space-y-1.5', className)}>
      <SyntaxLabel htmlFor={id} syntax={syntax}>
        {label}
      </SyntaxLabel>
      <TextInput
        id={id}
        className="w-full font-mono"
        autoComplete="off"
        list={suggestionsId}
        variant={invalid ? 'error' : 'normal'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...props}
      />
    </div>
  );
};
