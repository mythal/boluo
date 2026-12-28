import { useQueryChannelMembers } from '@boluo/hooks/useQueryChannelMembers';
import { ComposeFallbackBox } from '@boluo/ui/ComposeFallbackBox';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { RetryButton } from '../RetryButton';

interface Props {
  channelId: string;
  spaceId: string;
}

export const MembersFailedCompose: FC<Props> = ({ channelId, spaceId }) => {
  const { isValidating, mutate } = useQueryChannelMembers(channelId, spaceId);
  return (
    <ComposeFallbackBox
      description={
        <>
          <span className="mr-1">
            <FormattedMessage defaultMessage="Failed to query the channel members" />
          </span>
          <RetryButton isRetrying={isValidating} onRetry={() => void mutate()} />
        </>
      }
    />
  );
};
