import { type ApiError, type ChannelWithMember, type Character, type Space } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { explainError } from '@boluo/locale/errors';
import Plus from '@boluo/icons/Plus';
import { useStore } from 'jotai';
import { type FC, useMemo } from 'react';
import { Controller, FormProvider, useForm, useFormContext, useWatch } from 'react-hook-form';
import { FormattedMessage, type IntlShape, useIntl } from 'react-intl';
import { useSWRConfig } from 'swr';
import useSWRMutation, { type MutationFetcher } from 'swr/mutation';
import { Button } from '@boluo/ui/Button';
import { ErrorMessageBox } from '@boluo/ui/ErrorMessageBox';
import { Field } from '@boluo/ui/Field';
import { Select } from '@boluo/ui/Select';
import { useCheckCurrentSpace } from '../../hooks/useCheckCurrentSpace';
import { usePaneClose } from '../../hooks/usePaneClose';
import { useOpenPane, useReplacePane } from '../../hooks/useOpenPane';
import { isPaneAtSlot } from '../../state/panes';
import { paneWorkspaceAtom } from '../../state/view.atoms';
import { usePaneSlotContext } from '../../state/view.context';
import { usePortrayableCharacters } from '../../hooks/usePortrayableCharacters';
import { ChannelNameField } from '../pane-channel-settings/ChannelNameField';
import { DefaultDiceField } from '../pane-channel-settings/DefaultDiceField';
import { IsSecretField } from '../pane-channel-settings/IsPrivateField';
import { PaneBox } from '../PaneBox';
import { PaneFooterBox } from '../PaneFooterBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { type ChannelType } from '@boluo/api';
import { ChannelTypeField } from './ChannelTypeField';
import { useQuerySpace } from '@boluo/hooks/useQuerySpace';
import { PaneLoading } from '../PaneLoading';
import { PaneFailed } from '../pane-failed/PaneFailed';
import { neverMind } from '@boluo/utils/function';
import {
  buildDefaultCharacterOptions,
  resolveAvailableCharacterId,
} from './defaultCharacterOptions';

const FormErrorDispay: FC<{ error: ApiError; intl: IntlShape }> = ({ error, intl }) => {
  return <ErrorMessageBox>{explainError(intl, error)}</ErrorMessageBox>;
};

export interface FormSchema {
  name: string;
  spaceId: string;
  defaultDiceType: string;
  characterId: string;
  isSecret: boolean;
  type: ChannelType;
}

interface CreateChannelArg extends Omit<FormSchema, 'characterId'> {
  characterId: string | null;
}

const key = ['/channel/create'];
const createChannel: MutationFetcher<ChannelWithMember, typeof key, CreateChannelArg> = async (
  _,
  { arg: { isSecret, characterId, type, ...payload } },
) => {
  const result = await post('/channels/create', null, {
    ...payload,
    type,
    characterName: '',
    characterId,
    isPublic: !isSecret,
  });
  return result.unwrap();
};

const DefaultCharacterField: FC<{ activeCharacters: Character[] | undefined }> = ({
  activeCharacters,
}) => {
  const { control } = useFormContext<FormSchema>();
  const channelType = useWatch({ control, name: 'type' });
  const options = useMemo(
    () => (activeCharacters == null ? [] : buildDefaultCharacterOptions(activeCharacters)),
    [activeCharacters],
  );
  if (channelType !== 'IN_GAME' || options.length === 0) {
    return null;
  }
  return (
    <Field
      label={<FormattedMessage defaultMessage="Default Character in the Channel (Optional)" />}
    >
      {(fieldControl) => (
        <Controller
          control={control}
          name="characterId"
          render={({ field }) => (
            <Select
              {...fieldControl}
              name={field.name}
              ref={field.ref}
              onBlur={field.onBlur}
              value={resolveAvailableCharacterId(field.value, activeCharacters)}
              onChange={(event) => field.onChange(event.target.value)}
            >
              <option value="">
                <FormattedMessage defaultMessage="Choose later" />
              </option>
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </Select>
          )}
        />
      )}
    </Field>
  );
};

export const CreateChannelForm: FC<{ space: Space }> = ({ space }) => {
  const intl = useIntl();
  const store = useStore();
  const { slot } = usePaneSlotContext();
  const close = usePaneClose();
  const spaceId = space.id;
  const checkCurrentSpace = useCheckCurrentSpace(spaceId);
  const { mutate } = useSWRConfig();
  const openPane = useOpenPane();
  const replacePane = useReplacePane();
  const { activeCharacters } = usePortrayableCharacters(spaceId);
  const form = useForm<FormSchema>({
    defaultValues: {
      name: '',
      spaceId,
      defaultDiceType: space.defaultDiceType || 'd20',
      characterId: '',
      isSecret: false,
      type: 'IN_GAME',
    },
  });
  const { trigger, isMutating, error } = useSWRMutation<
    ChannelWithMember,
    ApiError,
    typeof key,
    CreateChannelArg
  >(key, createChannel, {});
  const onSubmit = async (data: FormSchema) => {
    const validCharacterId =
      data.type === 'IN_GAME'
        ? resolveAvailableCharacterId(data.characterId, activeCharacters)
        : '';
    const channelWithMember = await trigger({
      ...data,
      characterId: validCharacterId || null,
    }).catch(neverMind);
    if (channelWithMember) {
      await mutate(['/channels/by_space', spaceId]);
      if (!checkCurrentSpace()) return;
      const stillAtSlot = isPaneAtSlot(store.get(paneWorkspaceAtom), slot, {
        type: 'CREATE_CHANNEL',
        spaceId,
      });
      if (stillAtSlot && slot?.kind === 'column') {
        replacePane({ type: 'CHANNEL', channelId: channelWithMember.channel.id });
      } else {
        if (stillAtSlot) {
          close();
        }
        openPane({ type: 'CHANNEL', channelId: channelWithMember.channel.id }, 'main');
      }
    }
  };
  return (
    <PaneBox
      header={
        <PaneHeaderBox icon={<Plus />}>
          <FormattedMessage defaultMessage="Create Channel" />
        </PaneHeaderBox>
      }
    >
      <div className="relative">
        <FormProvider {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <div className="p-pane flex w-full max-w-lg flex-col gap-4">
              <ChannelNameField spaceId={spaceId} autoFocus />
              <ChannelTypeField />
              <DefaultCharacterField activeCharacters={activeCharacters} />
              <IsSecretField />
              <DefaultDiceField />
              {error && <FormErrorDispay error={error} intl={intl} />}
            </div>
            <PaneFooterBox>
              <Button type="button" onClick={close}>
                <FormattedMessage defaultMessage="Cancel" />
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={!form.formState.isDirty || isMutating}
              >
                <FormattedMessage defaultMessage="Create Channel" />
              </Button>
            </PaneFooterBox>
          </form>
        </FormProvider>
      </div>
    </PaneBox>
  );
};

export const PaneCreateChannel: FC<{
  spaceId: string;
}> = ({ spaceId }) => {
  const { data: space, isLoading, error } = useQuerySpace(spaceId);
  if (!space) {
    if (isLoading) {
      return <PaneLoading />;
    } else if (error) {
      return (
        <PaneFailed
          title={<FormattedMessage defaultMessage="Failed to load the space" />}
          code={error.code}
        />
      );
    } else {
      // Unreachable
      return null;
    }
  }
  return <CreateChannelForm space={space} />;
};

export default PaneCreateChannel;
