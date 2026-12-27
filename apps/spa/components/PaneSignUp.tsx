import { type ApiError } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { explainError } from '@boluo/locale/errors';
import * as validators from '@boluo/common/validations';
import UserPlus from '@boluo/icons/UserPlus';
import { type FC, type MouseEventHandler, useCallback, useId, useMemo, useState } from 'react';
import {
  type FieldError,
  FormProvider,
  type SubmitHandler,
  useForm,
  useFormContext,
  useFormState,
} from 'react-hook-form';
import { FormattedMessage, type IntlShape, useIntl } from 'react-intl';
import { Button } from '@boluo/ui/Button';
import { ErrorMessageBox } from '@boluo/ui/ErrorMessageBox';
import { TextInput } from '@boluo/ui/TextInput';
import * as classes from '@boluo/ui/classes';
import { PaneBox } from './PaneBox';
import { PaneHeaderBox } from './PaneHeaderBox';
import { useReplacePane } from '../hooks/useOpenPane';
import { paneHref } from '../href';
import { ButtonInline } from '@boluo/ui/ButtonInline';

interface Schema {
  username: string;
  email: string;
  nickname: string;
  password: string;
}

const FormErrorDisplay: FC<{ error: ApiError; intl: IntlShape }> = ({ error, intl }) => {
  return <ErrorMessageBox>{explainError(intl, error)}</ErrorMessageBox>;
};

const FieldErrorMessage: FC<{ error?: FieldError }> = ({ error }) => {
  if (!error) {
    return null;
  }
  return <div className="mt-1 text-sm">{error.message}</div>;
};

const UsernameField = () => {
  const intl = useIntl();
  const id = useId();
  const usernameValidation = useMemo(() => validators.username(intl), [intl]);
  const {
    register,
    formState: {
      errors: { username: error },
    },
  } = useFormContext<Schema>();
  return (
    <div>
      <label htmlFor={id} className="block w-full py-1">
        <FormattedMessage defaultMessage="Username" />
      </label>
      <TextInput
        className="w-full"
        id={id}
        autoComplete="username"
        autoCapitalize="off"
        autoCorrect="off"
        variant={error ? 'error' : 'normal'}
        {...register('username', usernameValidation)}
      />
      <FieldErrorMessage error={error} />
    </div>
  );
};

const EmailField = () => {
  const intl = useIntl();
  const id = useId();
  const emailValidation = useMemo(() => validators.email(intl), [intl]);
  const {
    register,
    formState: {
      errors: { email: error },
    },
  } = useFormContext<Schema>();
  return (
    <div>
      <label htmlFor={id} className="block w-full py-1">
        <FormattedMessage defaultMessage="Email" />
      </label>
      <TextInput
        className="w-full"
        type="email"
        id={id}
        autoComplete="email"
        autoCapitalize="off"
        autoCorrect="off"
        variant={error ? 'error' : 'normal'}
        {...register('email', emailValidation)}
      />
      <FieldErrorMessage error={error} />
    </div>
  );
};

const NicknameField = () => {
  const intl = useIntl();
  const id = useId();
  const {
    register,
    formState: {
      errors: { nickname: error },
    },
  } = useFormContext<Schema>();
  return (
    <div>
      <label htmlFor={id} className="block w-full py-1">
        <FormattedMessage defaultMessage="Nickname" />
      </label>
      <TextInput
        className="w-full"
        id={id}
        autoComplete="nickname"
        variant={error ? 'error' : 'normal'}
        {...register('nickname', validators.nickname(intl))}
      />
      <FieldErrorMessage error={error} />
    </div>
  );
};

const PasswordField = () => {
  const intl = useIntl();
  const id = useId();
  const [show, setShow] = useState(false);
  const {
    register,
    formState: {
      errors: { password: error },
    },
  } = useFormContext<Schema>();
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
          autoComplete="new-password"
          variant={error ? 'error' : 'normal'}
          {...register('password', validators.password(intl))}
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

const FormContent: FC<{ error: ApiError | null }> = ({ error }) => {
  const intl = useIntl();
  const { isSubmitting, isValid } = useFormState<Schema>();
  return (
    <div className="flex flex-col gap-2">
      <UsernameField />
      <EmailField />
      <NicknameField />
      <PasswordField />
      {error && (
        <div className="text-state-danger-text my-1">
          <FormErrorDisplay error={error} intl={intl} />
        </div>
      )}
      <div className="mt-2 flex justify-end">
        <Button variant="primary" type="submit" disabled={!isValid || isSubmitting}>
          <FormattedMessage defaultMessage="Sign Up" />
        </Button>
      </div>
    </div>
  );
};

export const PaneSignUp: FC = () => {
  const replacePane = useReplacePane();
  const methods = useForm<Schema>({ mode: 'onChange' });
  const [error, setError] = useState<ApiError | null>(null);
  const loginPaneHref = paneHref({ type: 'LOGIN' });

  const onSubmit: SubmitHandler<Schema> = useCallback(
    ({ username, email, nickname, password }) =>
      post('/users/register', null, {
        username,
        email,
        nickname,
        password,
      }).then((result) => {
        if (result.isErr) {
          setError(result.err);
          return;
        }
        setError(null);
        replacePane({ type: 'LOGIN' });
      }),
    [replacePane],
  );

  const handleOpenLogin: MouseEventHandler<HTMLAnchorElement> = useCallback(
    (event) => {
      event.preventDefault();
      replacePane({ type: 'LOGIN' });
    },
    [replacePane],
  );

  return (
    <PaneBox
      header={
        <PaneHeaderBox icon={<UserPlus />}>
          <FormattedMessage defaultMessage="Sign Up" />
        </PaneHeaderBox>
      }
    >
      <div className="p-pane max-w-lg">
        <FormProvider {...methods}>
          <form onSubmit={methods.handleSubmit(onSubmit)} className="flex flex-col gap-4 pt-2">
            <FormContent error={error} />
          </form>
        </FormProvider>
        <div className="mt-4 text-right">
          <a href={loginPaneHref} className={classes.link} onClick={handleOpenLogin}>
            <FormattedMessage defaultMessage="Already have an account? Log in" />
          </a>
        </div>
      </div>
    </PaneBox>
  );
};

export default PaneSignUp;
