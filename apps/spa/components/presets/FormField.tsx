import { Field } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';
import { type ComponentPropsWithoutRef, type FC, type ReactNode } from 'react';
import type { FormulaFields } from '../../presets/formula-draft';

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
export const fieldSyntaxAside = (syntax: string | undefined): ReactNode =>
  syntax ? (
    <code className="text-text-muted min-w-0 truncate font-mono text-sm" title={syntax}>
      {syntax}
    </code>
  ) : null;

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
}) => (
  <Field className={className} label={label} aside={fieldSyntaxAside(syntax)} invalid={invalid}>
    {(control) => (
      <TextInput
        {...control}
        className="font-mono"
        autoComplete="off"
        list={suggestionsId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...props}
      />
    )}
  </Field>
);
