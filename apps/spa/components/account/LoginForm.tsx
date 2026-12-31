'use client';

import { type ApiError } from '@boluo/api';
import { login } from '@boluo/api-browser';
import { currentUserKey, isCurrentUserKey } from '@boluo/hooks/useQueryCurrentUser';
import { explainError } from '@boluo/locale/errors';
import { useSetAtom } from 'jotai';
import { type FC, type ReactNode, useEffect, useState } from 'react';
import {
  FormProvider,
  type SubmitHandler,
  useForm,
  useFormContext,
  useFormState,
} from 'react-hook-form';
import { FormattedMessage, type IntlShape, useIntl } from 'react-intl';
import { useSWRConfig } from 'swr';
import { Button } from '@boluo/ui/Button';
import { ErrorMessageBox } from '@boluo/ui/ErrorMessageBox';
import { Field } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';
import { useIsTouch } from '@boluo/ui/hooks/useIsTouch';
import { type StyleProps } from '@boluo/types';
import { mainLoginFormAtom } from '../../state/ui.atoms';
import { usePaneSlotContext } from '../../state/view.context';
import { PasswordField } from './PasswordField';

interface Props extends StyleProps {
  onSuccess?: () => void;
  onError?: (error: ApiError) => void;
}
interface Inputs {
  username: string;
  password: string;
}

const FormErrorDisplay: FC<{ error: ApiError; intl: IntlShape }> = ({ error, intl }) => {
  let errorMessage: ReactNode;

  if (error.code === 'NO_PERMISSION') {
    errorMessage = <FormattedMessage defaultMessage="Username and password do not match" />;
  } else {
    errorMessage = <span>{explainError(intl, error)}</span>;
  }

  return <ErrorMessageBox>{errorMessage}</ErrorMessageBox>;
};

const UsernameField = () => {
  const isTouch = useIsTouch();
  const intl = useIntl();
  const {
    register,
    formState: {
      errors: { username: error },
    },
  } = useFormContext<Inputs>();
  return (
    <Field label={<FormattedMessage defaultMessage="Username or Email" />} error={error?.message}>
      {(control) => (
        <TextInput
          {...control}
          // Logged-out visitors get this form unasked, so do not bring up the soft keyboard.
          autoFocus={!isTouch}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="username"
          enablePasswordManagerAutoComplete
          {...register('username', {
            required: intl.formatMessage({ defaultMessage: "Can't be empty." }),
          })}
        />
      )}
    </Field>
  );
};

const FormContent: FC<{ error: ApiError | null }> = ({ error }) => {
  const intl = useIntl();
  const { register } = useFormContext<Inputs>();
  const { isSubmitting, isDirty, errors } = useFormState<Inputs>();
  return (
    <div className="flex flex-col gap-3">
      <div className="text-2xl">
        <FormattedMessage defaultMessage="Login" />
      </div>

      <UsernameField />
      <PasswordField
        autoComplete="current-password"
        registration={register('password', {
          required: intl.formatMessage({ defaultMessage: "Can't be empty." }),
        })}
        error={errors.password}
      />

      {error && (
        <div className="text-state-danger-text">
          <FormErrorDisplay error={error} intl={intl} />
        </div>
      )}

      <div className="mt-1 flex justify-end">
        <Button variant="primary" type="submit" disabled={!isDirty || isSubmitting}>
          <FormattedMessage defaultMessage="Login" />
        </Button>
      </div>
    </div>
  );
};

export const LoginForm: FC<Props> = ({ onSuccess, onError, className = '' }) => {
  const { mutate } = useSWRConfig();
  const methods = useForm<Inputs>();
  const { handleSubmit, setFocus } = methods;
  const isInMain = usePaneSlotContext().slot?.kind === 'main';
  const setMainLoginForm = useSetAtom(mainLoginFormAtom);
  useEffect(() => {
    if (!isInMain) return undefined;
    setMainLoginForm({ focus: () => setFocus('username') });
    return () => setMainLoginForm(null);
  }, [isInMain, setFocus, setMainLoginForm]);
  const [error, setError] = useState<ApiError | null>(null);
  const onSubmit: SubmitHandler<Inputs> = async ({ password, username }) => {
    setError(null);
    const result = await login(username, password);
    if (result.isErr) {
      setError(result.err);
      if (onError) {
        onError(result.err);
      }
      return;
    }
    const { me } = result.some;
    await mutate(currentUserKey, me.user, { revalidate: false });
    // The rest depends on who is logged in. There is no need to wait until all of it is loaded.
    void mutate((key) => !isCurrentUserKey(key), undefined, { revalidate: true });

    if (onSuccess) {
      onSuccess();
    }
  };

  return (
    <FormProvider {...methods}>
      <form onSubmit={handleSubmit(onSubmit)} className={className}>
        <FormContent error={error} />
      </form>
    </FormProvider>
  );
};
