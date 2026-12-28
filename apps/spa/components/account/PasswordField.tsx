import { type FC, useId, useState } from 'react';
import { type FieldError, type UseFormRegisterReturn } from 'react-hook-form';
import { FormattedMessage } from 'react-intl';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { TextInput } from '@boluo/ui/TextInput';
import { FieldErrorMessage } from '../FieldErrorMessage';

interface Props {
  autoComplete: 'current-password' | 'new-password';
  registration: UseFormRegisterReturn;
  error?: FieldError;
}

export const PasswordField: FC<Props> = ({ autoComplete, registration, error }) => {
  const id = useId();
  const [show, setShow] = useState(false);
  return (
    <div>
      <div className="grid grid-cols-[1fr_auto] items-center">
        <label htmlFor={id} className="py-1">
          <FormattedMessage defaultMessage="Password" />
        </label>
        <TextInput
          className="col-span-2 row-start-2 w-full"
          type={show ? 'text' : 'password'}
          id={id}
          autoComplete={autoComplete}
          autoCapitalize="off"
          autoCorrect="off"
          enablePasswordManagerAutoComplete
          variant={error ? 'error' : 'normal'}
          {...registration}
        />
        {/* After the input in the DOM, so that Tab goes from the previous field to the password. */}
        <ButtonInline
          type="button"
          className="col-start-2 row-start-1"
          onClick={() => setShow((next) => !next)}
        >
          {show ? (
            <FormattedMessage defaultMessage="Hide" />
          ) : (
            <FormattedMessage defaultMessage="Show" />
          )}
        </ButtonInline>
      </div>
      <FieldErrorMessage error={error} />
    </div>
  );
};
