import { type FC, useState } from 'react';
import { type FieldError, type UseFormRegisterReturn } from 'react-hook-form';
import { FormattedMessage } from 'react-intl';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { Field } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';

interface Props {
  autoComplete: 'current-password' | 'new-password';
  registration: UseFormRegisterReturn;
  error?: FieldError;
}

export const PasswordField: FC<Props> = ({ autoComplete, registration, error }) => {
  const [show, setShow] = useState(false);
  return (
    <Field
      className="relative"
      label={<FormattedMessage defaultMessage="Password" />}
      error={error?.message}
    >
      {(control) => (
        <>
          <TextInput
            {...control}
            type={show ? 'text' : 'password'}
            autoComplete={autoComplete}
            autoCapitalize="off"
            autoCorrect="off"
            enablePasswordManagerAutoComplete
            {...registration}
          />
          {/* After the input in the DOM, so that Tab goes from the previous field to the password. */}
          <ButtonInline
            type="button"
            className="absolute top-3 right-0 -translate-y-1/2"
            onClick={() => setShow((next) => !next)}
          >
            {show ? (
              <FormattedMessage defaultMessage="Hide" />
            ) : (
              <FormattedMessage defaultMessage="Show" />
            )}
          </ButtonInline>
        </>
      )}
    </Field>
  );
};
