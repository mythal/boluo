import { type Channel } from '@boluo/api';
import { type PrimitiveAtom, useAtom } from 'jotai';
import { type FC, use, useCallback } from 'react';
import { type ChannelHeaderState } from './ChannelHeader';
import { ChannelHeaderMoreButton } from './ChannelHeaderMenuButton';
import { ChannelHeaderSplitPaneButton } from './ChannelHeaderSplitPaneButton';
import { ChannelMembersButton } from './ChannelMembersButton';
import { useColumnLimit } from '../../hooks/useColumnLimit';
import { ChannelSearchButton } from './ChannelSearchButton';
import { PaneContext } from '../../state/view.context';

interface Props {
  stateAtom: PrimitiveAtom<ChannelHeaderState>;
  channel: Channel;
}

export const ChannelHeaderOperations: FC<Props> = ({ stateAtom, channel }) => {
  const [state, setState] = useAtom(stateAtom);
  const { tileIndex } = use(PaneContext);
  const toggleMore = useCallback(
    () => setState((prev) => (prev === 'MORE' ? 'DEFAULT' : 'MORE')),
    [setState],
  );
  const columnLimit = useColumnLimit();
  return (
    <>
      {columnLimit > 1 && tileIndex === 0 && <ChannelHeaderSplitPaneButton />}
      <ChannelSearchButton />
      <ChannelMembersButton spaceId={channel.spaceId} channelId={channel.id} />
      <ChannelHeaderMoreButton on={state === 'MORE'} toggle={toggleMore} />
    </>
  );
};
