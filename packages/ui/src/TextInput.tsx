import clsx from 'clsx';
import type { AriaAttributes, ComponentPropsWithoutRef, FC, Ref } from 'react';

interface Variant {
  variant?: 'normal' | 'error' | 'warning';
}

interface EnablePasswordManagerAutoComplete {
  enablePasswordManagerAutoComplete?: boolean;
}

type InputProps = ComponentPropsWithoutRef<'input'> &
  Variant & { small?: boolean; ref?: Ref<HTMLInputElement> } & EnablePasswordManagerAutoComplete;
type TextAreaProps = ComponentPropsWithoutRef<'textarea'> &
  Variant & {
    ref?: Ref<HTMLTextAreaElement>;
    autoGrow?: boolean;
  };

const autoGrowStyle = clsx(
  'field-sizing-content w-full min-h-[calc(3lh+1rem+2px)]',
  // Dragging the resize handle sets an inline height, which may exceed the automatic maximum.
  'not-[[style*=height]]:max-h-[calc(12lh+1rem+2px)]',
);

const variantOf = (ariaInvalid: AriaAttributes['aria-invalid']): Variant['variant'] =>
  ariaInvalid === true ? 'error' : 'normal';

export const inputStyle = (variant: Variant['variant'] = 'normal', small = false) =>
  clsx(
    'rounded-sm border border-solid',
    small ? 'px-2.5 py-1 text-sm' : 'px-3 py-2',
    'text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 ring-border-focus',
    'disabled:cursor-not-allowed disabled:brightness-125 disabled:contrast-50 dark:disabled:brightness-75',
    'shadow-[0_1px_0_0_inset]',
    variant === 'normal' && [
      'border-border-default bg-surface-default   hover:enabled:border-border-strong',
      'shadow-border-default',
    ],
    variant === 'error' && [
      'border-state-danger-border bg-state-danger-bg placeholder:text-state-danger-text focus:border-state-danger-border hover:enabled:border-state-danger-border',
      'shadow-state-danger-border',
    ],
    variant === 'warning' && [
      'border-state-warning-border bg-state-warning-bg placeholder:text-state-warning-text focus:border-state-warning-border hover:enabled:border-state-warning-border',
      'shadow-state-warning-border',
    ],
  );

/** A single line mostly holds a name, an identifier or a formula, which a spell checker can only get wrong. */
export const TextInput: FC<InputProps> = ({
  variant,
  small = false,
  className,
  ref,
  enablePasswordManagerAutoComplete = false,
  ...props
}: InputProps) => {
  return (
    <input
      ref={ref}
      spellCheck={false}
      {...props}
      className={clsx(
        'TextInput',
        inputStyle(variant ?? variantOf(props['aria-invalid']), small),
        className,
      )}
      data-1p-ignore={!enablePasswordManagerAutoComplete}
    />
  );
};

export const TextArea = ({
  className,
  variant,
  ref,
  autoGrow = false,
  ...props
}: TextAreaProps) => {
  return (
    <textarea
      {...props}
      className={clsx(
        'TextArea',
        inputStyle(variant ?? variantOf(props['aria-invalid'])),
        autoGrow && autoGrowStyle,
        className,
      )}
      ref={ref}
    />
  );
};
