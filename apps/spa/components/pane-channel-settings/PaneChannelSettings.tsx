import { type ApiError, type Channel } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { type FC } from 'react';
import { FormProvider, type SubmitHandler, useForm } from 'react-hook-form';
import { FormattedMessage } from 'react-intl';
import useSWRMutation from 'swr/mutation';
import { type MutationFetcher } from 'swr/mutation';
import { Button } from '@boluo/ui/Button';
import { Loading } from '@boluo/ui/Loading';
import { useOpenPane } from '../../hooks/useOpenPane';
import { usePaneClose } from '../../hooks/usePaneClose';
import { useQueryChannel } from '@boluo/hooks/useQueryChannel';
import { ErrorDisplay } from '../ErrorDisplay';
import { PaneBox } from '../PaneBox';
import { DangerZoneRow } from '../DangerZoneRow';
import { PaneFooterBox } from '../PaneFooterBox';
import { ChannelNameField } from './ChannelNameField';
import { DefaultDiceField } from './DefaultDiceField';
import { DefaultRollCommandField } from './DefaultRollCommandField';
import { type ChannelSettingsForm } from './form';
import { IsSecretField } from './IsPrivateField';
import { PaneChannelSettingsHeader } from './PaneChannelSettingsHeader';
import { TopicField } from './TopicField';
import { Failed } from '@boluo/ui/Failed';
import { ChannelTypeField } from '../pane-create-channel/ChannelTypeField';
import { IsArchivedField } from './IsArchivedField';
import { neverMind } from '@boluo/utils/function';

const channelToInitialValues = (channel: Channel): ChannelSettingsForm => ({
  name: channel.name,
  defaultDiceType: channel.defaultDiceType,
  topic: channel.topic,
  defaultRollCommand: channel.defaultRollCommand,
  isSecret: !channel.isPublic,
  type: channel.type || 'IN_GAME',
  isArchived: channel.isArchived ?? false,
});

const PaneChannelSettingsForm: FC<{ channel: Channel }> = ({ channel }) => {
  const form = useForm<ChannelSettingsForm>({
    defaultValues: channelToInitialValues(channel),
  });

  const closePane = usePaneClose();
  const openPane = useOpenPane();

  const key = ['/channels/query', channel.id] as const;
  const editChannel: MutationFetcher<Channel, typeof key, ChannelSettingsForm> = async (
    [_, channelId],
    { arg: { name, defaultDiceType, defaultRollCommand, topic, isSecret, type, isArchived } },
  ): Promise<Channel> => {
    const result = await post('/channels/edit', null, {
      name,
      defaultDiceType,
      topic,
      isPublic: !isSecret,
      channelId,
      defaultRollCommand,
      grantMasters: [],
      removeMasters: [],
      isDocument: null,
      type,
      isArchived,
    });
    return result.unwrap();
  };
  const { trigger, error } = useSWRMutation<Channel, ApiError, typeof key, ChannelSettingsForm>(
    ['/channels/query', channel.id],
    editChannel,
    {
      onSuccess: (channel: Channel) => {
        form.reset(channelToInitialValues(channel));
      },
      populateCache: (channel) => channel,
      revalidate: false,
    },
  );

  const onSubmit: SubmitHandler<ChannelSettingsForm> = async (data) => {
    const channel = await trigger(data).catch(neverMind);
    if (channel == null) return;
    closePane();
  };

  return (
    <FormProvider {...form}>
      {error && (
        <div className="px-pane py-2">
          <ErrorDisplay type="banner" error={error} />
        </div>
      )}
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <div className="p-pane flex max-w-md flex-col gap-4">
          <ChannelNameField spaceId={channel.spaceId} channelName={channel.name} />
          <ChannelTypeField />
          <DefaultDiceField />
          <DefaultRollCommandField spaceId={channel.spaceId} />
          <TopicField />
          <IsSecretField />
          <IsArchivedField />

          <div className="font-bold">
            <FormattedMessage defaultMessage="Danger Zone" />
          </div>
          <DangerZoneRow
            title={<FormattedMessage defaultMessage="Delete Channel" />}
            description={
              <FormattedMessage defaultMessage="Permanently delete this channel and all of its messages." />
            }
            onAction={() => openPane({ type: 'DELETE_CHANNEL', channelId: channel.id })}
          />
        </div>
        <PaneFooterBox>
          <Button type="button" onClick={closePane}>
            <FormattedMessage defaultMessage="Cancel" />
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={!form.formState.isDirty || form.formState.isSubmitting}
          >
            <FormattedMessage defaultMessage="Save Changes" />
          </Button>
        </PaneFooterBox>
      </form>
    </FormProvider>
  );
};

export const PaneChannelSettings: FC<{ channelId: string; spaceId?: string }> = ({
  channelId,
  spaceId,
}) => {
  const { data: channel, error } = useQueryChannel(channelId, spaceId);
  if (error && channel == null) {
    return (
      <Failed
        code={error.code}
        title={<FormattedMessage defaultMessage="Failed to query the channel" />}
      />
    );
  } else if (!channel) {
    return <Loading />;
  }

  return (
    <PaneBox header={<PaneChannelSettingsHeader channel={channel} />}>
      <PaneChannelSettingsForm channel={channel} />
    </PaneBox>
  );
};
