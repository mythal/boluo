import type { ApiError, EditSpace, Space } from '@boluo/api';
import { post } from '@boluo/api-browser';
import Settings from '@boluo/icons/Settings';
import { type FC, useCallback } from 'react';
import { useId } from 'react';
import { FormProvider, useController, useForm, useFormContext, useWatch } from 'react-hook-form';
import { FormattedMessage } from 'react-intl';
import type { MutationFetcher } from 'swr/mutation';
import useSWRMutation from 'swr/mutation';
import { neverMind } from '@boluo/utils/function';
import { Button } from '@boluo/ui/Button';
import { ChoiceField, Field } from '@boluo/ui/Field';
import { Loading } from '@boluo/ui/Loading';
import { Spinner } from '@boluo/ui/Spinner';
import { TextArea, TextInput } from '@boluo/ui/TextInput';
import { type ChildrenProps } from '@boluo/types';
import { useOpenPane } from '../../hooks/useOpenPane';
import { usePaneClose } from '../../hooks/usePaneClose';
import { useQuerySpace } from '@boluo/hooks/useQuerySpace';
import { PaneLink } from '../PaneLink';
import { DiceSelect } from '@boluo/ui/DiceSelect';
import { ErrorDisplay } from '../ErrorDisplay';
import { SpaceInviteLinkField } from '../InviteSpaceMember';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { Failed } from '@boluo/ui/Failed';
import { DangerZoneRow } from '../DangerZoneRow';
import { CurrentUserFailed } from '../CurrentUserFailed';
import { useCurrentUserState } from '../../hooks/useCurrentUserState';
import { PaneFooterBox } from '../PaneFooterBox';

interface Props {
  spaceId: string;
}

type FormSchema = {
  spaceId: string;
  name: string;
  description: string;
  explorable: boolean;
  publicity: string;
  allowSpectator: boolean;
  defaultDiceType: string;
};

const SectionTitle: FC<ChildrenProps & { id?: string }> = ({ id, children }) => (
  <h3 id={id} className="mb-2 font-bold">
    {children}
  </h3>
);

const NameField: FC = () => {
  const { register } = useFormContext<FormSchema>();
  return (
    <Field label={<FormattedMessage defaultMessage="Space Name" />}>
      {(control) => <TextInput {...control} {...register('name')} />}
    </Field>
  );
};

const DescriptionField: FC = () => {
  const { register } = useFormContext<FormSchema>();
  return (
    <Field label={<FormattedMessage defaultMessage="Space Description" />}>
      {(control) => <TextArea {...control} {...register('description')} autoGrow />}
    </Field>
  );
};

const AllowsSpectatorField: FC = () => {
  const { register } = useFormContext<FormSchema>();
  const publicity = useWatch<FormSchema, 'publicity'>({ name: 'publicity' });
  if (publicity === 'public') {
    return null;
  }
  return (
    <ChoiceField
      label={<FormattedMessage defaultMessage="Allow Spectator" />}
      hint={
        <FormattedMessage defaultMessage="Whether to allow everyone on the Internet to view this space." />
      }
    >
      {(control) => (
        <input type="checkbox" className="h-4 w-4" {...control} {...register('allowSpectator')} />
      )}
    </ChoiceField>
  );
};

const PublicityField: FC = () => {
  const labelId = useId();
  const { register } = useFormContext<FormSchema>();
  return (
    <>
      <SectionTitle id={labelId}>
        <FormattedMessage defaultMessage="Space Publicity" />
      </SectionTitle>
      <div role="group" aria-labelledby={labelId} className="flex flex-col gap-2">
        <ChoiceField
          label={<FormattedMessage defaultMessage="Public" />}
          hint={<FormattedMessage defaultMessage="Everyone can join this space." />}
        >
          {(control) => (
            <input
              type="radio"
              className="h-4 w-4"
              value="public"
              {...control}
              {...register('publicity')}
            />
          )}
        </ChoiceField>
        <ChoiceField
          label={<FormattedMessage defaultMessage="Private" />}
          hint={<FormattedMessage defaultMessage="Only invited people can join this space." />}
        >
          {(control) => (
            <input
              type="radio"
              className="h-4 w-4"
              value="private"
              {...control}
              {...register('publicity')}
            />
          )}
        </ChoiceField>
        <AllowsSpectatorField />
      </div>
    </>
  );
};

const DEFAULT_DICE_TYPE = 'd20';

const FieldDefaultDice: FC<{ spaceId: string }> = ({ spaceId }) => {
  const {
    field: { onChange, value },
  } = useController<FormSchema, 'defaultDiceType'>({
    name: 'defaultDiceType',
    defaultValue: DEFAULT_DICE_TYPE,
  });
  return (
    <Field
      label={<FormattedMessage defaultMessage="Default Dice" />}
      hint={
        <FormattedMessage
          defaultMessage="For more complex rolls, use <link>dice presets</link>."
          values={{
            link: (chunks) => (
              <PaneLink pane={{ type: 'DICE_PRESETS', spaceId }}>{chunks}</PaneLink>
            ),
          }}
        />
      }
    >
      {(control) => (
        <DiceSelect {...control} value={value ?? DEFAULT_DICE_TYPE} onChange={onChange} />
      )}
    </Field>
  );
};

const spaceToForm = (space: Space): FormSchema => ({
  spaceId: space.id,
  name: space.name,
  description: space.description,
  defaultDiceType: space.defaultDiceType,
  explorable: space.explorable,
  publicity: space.isPublic ? 'public' : 'private',
  allowSpectator: space.allowSpectator,
});

const PaneSpaceSettingsForm: FC<{ space: Space }> = ({ space }) => {
  const openPane = useOpenPane();
  const key = ['/spaces/query', space.id] as const;
  const updater: MutationFetcher<Space, typeof key, EditSpace> = useCallback(
    async ([_, _spaceId], { arg }) => {
      const result = await post('/spaces/edit', null, arg);
      const space = result.unwrap();
      return space;
    },
    [],
  );
  const cancel = usePaneClose();

  const {
    trigger: editSpace,
    isMutating,
    error,
  } = useSWRMutation<Space, ApiError, typeof key, EditSpace>(['/spaces/query', space.id], updater, {
    populateCache: (space: Space) => space,
    revalidate: false,
  });
  const form = useForm<FormSchema>({
    defaultValues: spaceToForm(space),
  });

  const onSubmit = async ({ publicity, ...rest }: FormSchema): Promise<void> => {
    const isPublic = publicity === 'public';
    const space = await editSpace({
      isPublic,
      ...rest,
      grantAdmins: [],
      removeAdmins: [],
    }).catch(neverMind);
    if (space) {
      form.reset(spaceToForm(space));
    }
  };
  return (
    <FormProvider {...form}>
      {error && (
        <div>
          <ErrorDisplay type="banner" error={error} />
        </div>
      )}
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <div className="p-pane flex h-full max-w-md flex-col gap-8">
          <div className="flex flex-col gap-3">
            <SectionTitle>
              <FormattedMessage defaultMessage="Basic" />
            </SectionTitle>
            <NameField />
            <FieldDefaultDice spaceId={space.id} />
            <DescriptionField />
          </div>
          <div className="flex flex-col gap-2">
            <PublicityField />
          </div>
          <div>
            <SectionTitle>
              <FormattedMessage defaultMessage="Invite" />
            </SectionTitle>
            <SpaceInviteLinkField spaceId={space.id} />
          </div>
          <div>
            <SectionTitle>
              <FormattedMessage defaultMessage="Danger Zone" />
            </SectionTitle>
            <DangerZoneRow
              title={<FormattedMessage defaultMessage="Delete Space" />}
              description={
                <FormattedMessage defaultMessage="Permanently delete this space and all of its channels." />
              }
              onAction={() => openPane({ type: 'DELETE_SPACE', spaceId: space.id })}
            />
          </div>
        </div>
        <PaneFooterBox>
          {isMutating && <Spinner />}
          <Button type="button" onClick={cancel}>
            <FormattedMessage defaultMessage="Cancel" />
          </Button>

          <Button type="submit" variant="primary" disabled={isMutating || !form.formState.isDirty}>
            <FormattedMessage defaultMessage="Save Changes" />
          </Button>
        </PaneFooterBox>
      </form>
    </FormProvider>
  );
};

export const PaneSpaceSettings: FC<Props> = ({ spaceId }) => {
  const { status } = useCurrentUserState();
  const { data: space, error } = useQuerySpace(spaceId);
  if (error != null) {
    if (space == null) {
      return (
        <Failed
          code={error.code}
          title={<FormattedMessage defaultMessage="Failed to query the space" />}
        />
      );
    }
  }
  if (!space || status === 'loading') {
    return <Loading />;
  }
  const header = (
    <PaneHeaderBox icon={<Settings />}>
      <FormattedMessage defaultMessage="Space Settings: {name}" values={{ name: space.name }} />
    </PaneHeaderBox>
  );
  if (status !== 'user') {
    return (
      <PaneBox header={header}>
        <div className="text-text-subtle flex items-center justify-center p-8">
          {status === 'guest' ? (
            <FormattedMessage defaultMessage="You are not logged in" />
          ) : (
            <CurrentUserFailed />
          )}
        </div>
      </PaneBox>
    );
  }
  return (
    <PaneBox header={header}>
      <div className="relative">
        <PaneSpaceSettingsForm space={space} />
      </div>
    </PaneBox>
  );
};

export default PaneSpaceSettings;
