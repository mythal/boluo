import type { ApiError, CreateSpace, Space, SpaceWithMember } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { explainError } from '@boluo/locale/errors';
import { channelNameValidation, spaceName } from '@boluo/common/validations';
import type { FC } from 'react';
import type { SubmitHandler } from 'react-hook-form';
import { FormProvider, useController, useForm, useFormContext } from 'react-hook-form';
import { FormattedMessage, type IntlShape, useIntl } from 'react-intl';
import { useSWRConfig } from 'swr';
import useSWRMutation, { type MutationFetcher } from 'swr/mutation';
import { Button } from '@boluo/ui/Button';
import { ErrorMessageBox } from '@boluo/ui/ErrorMessageBox';
import { Field } from '@boluo/ui/Field';
import { TextArea, TextInput } from '@boluo/ui/TextInput';
import { DiceSelect } from '@boluo/ui/DiceSelect';
import { neverMind } from '@boluo/utils/function';
import { PaneFooterBox } from './PaneFooterBox';

const FormErrorDispay: FC<{ error: ApiError; intl: IntlShape }> = ({ error, intl }) => {
  return <ErrorMessageBox>{explainError(intl, error)}</ErrorMessageBox>;
};

interface Props {
  onSuccess?: (space: Space) => void;
  close?: () => void;
}

const NameField: FC = () => {
  const intl = useIntl();
  const {
    register,
    formState: {
      errors: { name: error },
    },
  } = useFormContext<CreateSpace>();
  return (
    <Field
      className="NameField"
      label={<FormattedMessage defaultMessage="Space Name" />}
      error={error?.message}
    >
      {(control) => <TextInput {...control} autoFocus {...register('name', spaceName(intl))} />}
    </Field>
  );
};

const DefaultDiceField: FC = () => {
  const {
    field: { onChange, value },
    fieldState: { error },
  } = useController<CreateSpace, 'defaultDiceType'>({
    name: 'defaultDiceType',
    defaultValue: 'd20',
  });
  return (
    <Field
      className="DefaultDiceField"
      label={<FormattedMessage defaultMessage="Default Dice" />}
      error={error?.message}
    >
      {(control) => <DiceSelect {...control} value={value ?? 'd20'} onChange={onChange} />}
    </Field>
  );
};

const FirstChannelNameField: FC = () => {
  const intl = useIntl();
  const {
    register,
    formState: {
      errors: { firstChannelName: error },
    },
  } = useFormContext<CreateSpace>();
  return (
    <Field
      className="FirstChannelNameField"
      label={<FormattedMessage defaultMessage="Initial Channel Name" />}
      error={error?.message}
    >
      {(control) => (
        <TextInput {...control} {...register('firstChannelName', channelNameValidation(intl))} />
      )}
    </Field>
  );
};

const DescriptionField: FC = () => {
  const {
    register,
    formState: {
      errors: { description: error },
    },
  } = useFormContext<CreateSpace>();
  return (
    <Field
      className="DescriptionField"
      label={<FormattedMessage defaultMessage="Description" />}
      error={error?.message}
    >
      {(control) => <TextArea {...control} autoGrow {...register('description')} />}
    </Field>
  );
};

export const CreateSpaceForm: FC<Props> = ({ onSuccess, close }) => {
  const intl = useIntl();
  const { mutate } = useSWRConfig();
  const form = useForm<CreateSpace>({
    defaultValues: {
      firstChannelName: intl.formatMessage({ defaultMessage: 'General' }),
      firstChannelType: 'OUT_OF_GAME',
    },
  });
  const { handleSubmit } = form;
  const key = ['/spaces/create'] as const;
  const createSpace: MutationFetcher<SpaceWithMember, typeof key, CreateSpace> = async (
    _,
    { arg: params },
  ) => {
    const result = await post('/spaces/create', null, params);
    return result.unwrap();
  };
  const {
    trigger,
    error: creationError,
    isMutating: isCreating,
  } = useSWRMutation<SpaceWithMember, ApiError, typeof key, CreateSpace>(key, createSpace, {
    onSuccess: ({ space }) => {
      void mutate(['/spaces/my', null]);
      onSuccess?.(space);
    },
  });

  const onSubmit: SubmitHandler<CreateSpace> = (params) => {
    void trigger(params).catch(neverMind);
  };
  const handleFormSubmit = handleSubmit(onSubmit);
  return (
    <FormProvider {...form}>
      <form
        className="CreateSpaceForm"
        onSubmit={(event) => {
          void handleFormSubmit(event);
        }}
      >
        <div className="p-pane flex w-full max-w-lg flex-col gap-2">
          <NameField />
          <FirstChannelNameField />
          <DescriptionField />
          <DefaultDiceField />
          {creationError && <FormErrorDispay error={creationError} intl={intl} />}
        </div>
        <PaneFooterBox>
          {close && (
            <Button type="button" onClick={close}>
              <FormattedMessage defaultMessage="Cancel" />
            </Button>
          )}
          <Button variant="primary" type="submit" disabled={!form.formState.isDirty || isCreating}>
            <FormattedMessage defaultMessage="Create Space" />
          </Button>
        </PaneFooterBox>
      </form>
    </FormProvider>
  );
};
