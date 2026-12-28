import { type ApiError } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { explainError } from '@boluo/locale/errors';
import * as validators from '@boluo/common/validations';
import UserPlus from '@boluo/icons/UserPlus';
import { type FC, type MouseEventHandler, useCallback, useMemo, useState } from 'react';
import {
  FormProvider,
  type SubmitHandler,
  useForm,
  useFormContext,
  useFormState,
} from 'react-hook-form';
import { FormattedMessage, type IntlShape, useIntl } from 'react-intl';
import { Button } from '@boluo/ui/Button';
import { ErrorMessageBox } from '@boluo/ui/ErrorMessageBox';
import { Field } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';
import { useIsTouch } from '@boluo/ui/hooks/useIsTouch';
import * as classes from '@boluo/ui/classes';
import { PaneBox } from './PaneBox';
import { PaneHeaderBox } from './PaneHeaderBox';
import { useReplacePane } from '../hooks/useOpenPane';
import { paneHref } from '../href';
import { PasswordField } from './account/PasswordField';

interface Schema {
  username: string;
  email: string;
  nickname: string;
  password: string;
}

const FormErrorDisplay: FC<{ error: ApiError; intl: IntlShape }> = ({ error, intl }) => {
  return <ErrorMessageBox>{explainError(intl, error)}</ErrorMessageBox>;
};

const UsernameField = () => {
  const intl = useIntl();
  const isTouch = useIsTouch();
  const usernameValidation = useMemo(() => validators.username(intl), [intl]);
  const {
    register,
    formState: {
      errors: { username: error },
    },
  } = useFormContext<Schema>();
  return (
    <Field label={<FormattedMessage defaultMessage="Username" />} error={error?.message}>
      {(control) => (
        <TextInput
          {...control}
          autoFocus={!isTouch}
          autoComplete="username"
          autoCapitalize="off"
          autoCorrect="off"
          {...register('username', usernameValidation)}
        />
      )}
    </Field>
  );
};

const EmailField = () => {
  const intl = useIntl();
  const emailValidation = useMemo(() => validators.email(intl), [intl]);
  const {
    register,
    formState: {
      errors: { email: error },
    },
  } = useFormContext<Schema>();
  return (
    <Field label={<FormattedMessage defaultMessage="Email" />} error={error?.message}>
      {(control) => (
        <TextInput
          {...control}
          type="email"
          autoComplete="email"
          autoCapitalize="off"
          autoCorrect="off"
          {...register('email', emailValidation)}
        />
      )}
    </Field>
  );
};

const NicknameField = () => {
  const intl = useIntl();
  const {
    register,
    formState: {
      errors: { nickname: error },
    },
  } = useFormContext<Schema>();
  return (
    <Field label={<FormattedMessage defaultMessage="Nickname" />} error={error?.message}>
      {(control) => (
        <TextInput
          {...control}
          autoComplete="nickname"
          {...register('nickname', validators.nickname(intl))}
        />
      )}
    </Field>
  );
};

const FormContent: FC<{ error: ApiError | null }> = ({ error }) => {
  const intl = useIntl();
  const { register } = useFormContext<Schema>();
  const { isSubmitting, isValid, errors } = useFormState<Schema>();
  return (
    <div className="flex flex-col gap-3">
      <UsernameField />
      <EmailField />
      <NicknameField />
      <PasswordField
        autoComplete="new-password"
        registration={register('password', validators.password(intl))}
        error={errors.password}
      />
      {error && (
        <div className="text-state-danger-text">
          <FormErrorDisplay error={error} intl={intl} />
        </div>
      )}
      <div className="mt-1 flex justify-end">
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
    ({ username, email, nickname, password }) => {
      setError(null);
      return post('/users/register', null, {
        username,
        email,
        nickname,
        password,
      }).then((result) => {
        if (result.isErr) {
          setError(result.err);
          return;
        }
        replacePane({ type: 'LOGIN' });
      });
    },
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
