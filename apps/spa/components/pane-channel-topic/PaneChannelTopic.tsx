import { type ApiError, type Channel } from '@boluo/api';
import { post } from '@boluo/api-browser';
import Edit from '@boluo/icons/Edit';
import { type FC, useEffect, useRef } from 'react';
import {
  FormProvider,
  type SubmitHandler,
  useForm,
  type UseFormReturn,
  useWatch,
} from 'react-hook-form';
import { FormattedMessage } from 'react-intl';
import useSWRMutation, { type MutationFetcher } from 'swr/mutation';
import { Button } from '@boluo/ui/Button';
import { Loading } from '@boluo/ui/Loading';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { PaneFooterBox } from '../PaneFooterBox';
import { TopicField } from '../pane-channel-settings/TopicField';
import { ErrorDisplay } from '../ErrorDisplay';
import { useQueryChannel } from '@boluo/hooks/useQueryChannel';
import { Failed } from '@boluo/ui/Failed';
import { neverMind } from '@boluo/utils/function';

interface ChannelTopicForm {
  topic: string;
}

const useFollowTopicUntilEdited = (form: UseFormReturn<ChannelTopicForm>, topic: string) => {
  const lastTopicRef = useRef(topic);
  useEffect(() => {
    if (form.getValues('topic') === lastTopicRef.current) {
      form.reset({ topic });
    }
    lastTopicRef.current = topic;
  }, [topic, form]);
};

const PaneChannelTopicForm: FC<{ channel: Channel }> = ({ channel }) => {
  const form = useForm<ChannelTopicForm>({
    defaultValues: { topic: channel.topic },
  });
  useFollowTopicUntilEdited(form, channel.topic);
  const topic = useWatch({ control: form.control, name: 'topic' });
  const isChanged = topic !== channel.topic;
  const key = ['/channels/query', channel.id] as const;

  const editTopic: MutationFetcher<Channel, typeof key, ChannelTopicForm> = async (
    [_, channelId],
    { arg },
  ): Promise<Channel> => {
    const result = await post('/channels/edit_topic', null, {
      channelId,
      topic: arg.topic,
    });
    return result.unwrap();
  };

  const {
    trigger,
    error,
    data: savedChannel,
    isMutating,
  } = useSWRMutation<Channel, ApiError, typeof key, ChannelTopicForm>(key, editTopic, {
    populateCache: (updatedChannel) => updatedChannel,
    revalidate: false,
  });

  const isSaved = !isChanged && savedChannel?.topic === channel.topic;

  const onSubmit: SubmitHandler<ChannelTopicForm> = async (data) => {
    await trigger(data).catch(neverMind);
  };

  return (
    <FormProvider {...form}>
      {error && (
        <div className="px-pane py-2">
          <ErrorDisplay type="banner" error={error} />
        </div>
      )}
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <div className="p-pane max-w-md space-y-4">
          <TopicField autoFocus />
        </div>
        <PaneFooterBox>
          <span role="status" className="text-text-secondary self-center text-sm">
            {isSaved && <FormattedMessage defaultMessage="Saved" />}
          </span>
          <Button type="submit" variant="primary" disabled={!isChanged || isMutating}>
            <FormattedMessage defaultMessage="Save Topic" />
          </Button>
        </PaneFooterBox>
      </form>
    </FormProvider>
  );
};

export const PaneChannelTopic: FC<{ channelId: string; spaceId?: string }> = ({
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
    <PaneBox
      header={
        <PaneHeaderBox icon={<Edit />}>
          <FormattedMessage defaultMessage="Edit Topic" />
        </PaneHeaderBox>
      }
    >
      <PaneChannelTopicForm channel={channel} />
    </PaneBox>
  );
};
