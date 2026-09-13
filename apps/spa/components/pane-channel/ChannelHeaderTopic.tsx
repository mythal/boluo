import { useCallback, type FC, type MouseEventHandler } from 'react';
import { useQueryChannel } from '@boluo/hooks/useQueryChannel';
import { SomethingWentWrong } from '@boluo/ui/SomethingWentWrong';
import { useIntl } from 'react-intl';
import clsx from 'clsx';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import ChevronUp from '@boluo/icons/ChevronUp';
import Edit from '@boluo/icons/Edit';
import Icon from '@boluo/ui/Icon';
import { useQueryChannelMembers } from '@boluo/hooks/useQueryChannelMembers';
import { MemberWithUser } from '@boluo/api';
import { usePaneActions } from '../../hooks/usePaneActions';
import { useMember } from '../../hooks/useMember';
import { usePaneBelowHasTarget } from '../../hooks/usePaneBelowHasTarget';

interface Props {
  channelId: string;
  spaceId?: string;
  dismiss: () => void;
}

const classes = {
  box: 'bg-pane-header-bg pl-pane py-2 text-sm pr-1.5',
};

export const ChannelHeaderTopic: FC<Props> = ({ channelId, spaceId, dismiss }) => {
  const { data: channel, isLoading } = useQueryChannel(channelId, spaceId);
  const member = useMember();
  const { togglePane } = usePaneActions();
  const topicPaneOpened = usePaneBelowHasTarget({ type: 'CHANNEL_TOPIC', channelId });
  const intl = useIntl();
  const handleEditClick: MouseEventHandler<HTMLButtonElement> = useCallback(
    (e) => {
      e.stopPropagation();
      togglePane(
        { type: 'CHANNEL_TOPIC', channelId },
        { type: 'SHOW_BELOW', ratio: '1/3' },
      );
    },
    [channelId, togglePane],
  );
  if (isLoading) {
    return <div className={classes.box}>...</div>;
  } else if (!channel) {
    return (
      <div className={classes.box}>
        <SomethingWentWrong />
      </div>
    );
  }
  const topic =
    channel.topic.trim().length > 0 ? (
      <div>{channel.topic}</div>
    ) : (
      <div className="text-text-subtle">
        {intl.formatMessage({ defaultMessage: 'No topic set' })}
      </div>
    );
  return (
    <div className={clsx(classes.box, 'flex items-start gap-1')}>
      <div className="text-text-secondary shrink grow whitespace-pre-line">{topic}</div>
      {member && (member.space.isAdmin || member.channel.isMaster) && (
        <PaneHeaderButton
          icon={<Icon icon={Edit} />}
          size="small"
          onClick={handleEditClick}
          active={topicPaneOpened}
          className="shrink-0"
        >
          {intl.formatMessage({ defaultMessage: 'Edit' })}
        </PaneHeaderButton>
      )}
      <PaneHeaderButton icon={<Icon icon={ChevronUp} />} size="small" onClick={dismiss} />
    </div>
  );
};
