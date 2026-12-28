import { type FC, useEffect, useMemo } from 'react';
import { FormattedMessage } from 'react-intl';
import { useConnectionEffect } from '../hooks/useConnectionEffect';
import { useChannelPingConnection } from '../channel-ping/hooks';
import { useChatEffects } from '../hooks/useChatEffects';
import { useMessageGc } from '../hooks/useMessageGc';
import { useQuerySpace } from '@boluo/hooks/useQuerySpace';
import { SpaceContext } from '../hooks/useSpace';
import { PaneLoading } from './PaneLoading';
import { FailedBanner } from '@boluo/ui/chat/FailedBanner';
import { PaneFailed } from './pane-failed/PaneFailed';
import { PaneLayout } from './pane/PaneLayout';
import { useTitle } from '../hooks/useTitle';
import { PaneSpaceGreeting } from './PaneSpaceGreeting';
import { useNotify } from '../hooks/useNotify';
import { useBannerNode } from '../hooks/useBannerNode';
import { preloadChatContentView } from './pane-channel/loadChatContentView';
import ReactDOM from 'react-dom';

interface Props {
  spaceId: string;
}

export const ChatSpace: FC<Props> = ({ spaceId }) => {
  useConnectionEffect(spaceId);
  useChannelPingConnection(spaceId);
  useChatEffects();
  useMessageGc();
  useNotify(spaceId);
  useEffect(preloadChatContentView, []);

  const { data: space, error, isLoading } = useQuerySpace(spaceId);
  useTitle(spaceId, space);
  const banner = useBannerNode();

  let defaultPane = useMemo(() => <PaneSpaceGreeting spaceId={spaceId} />, [spaceId]);
  let errorNode = null;

  if (error) {
    const title = <FormattedMessage defaultMessage="Failed to query the space" />;
    if (error.code === 'NO_PERMISSION') {
      defaultPane = (
        <PaneFailed
          title={<FormattedMessage defaultMessage="No permission" />}
          message={
            <FormattedMessage defaultMessage="You do not have permission to view this space." />
          }
        />
      );
    } else if (!space) {
      defaultPane = (
        <PaneFailed
          title={title}
          message={
            <FormattedMessage defaultMessage="Please check your network connection and try again." />
          }
          code={error.code}
        />
      );
    } else {
      errorNode = banner
        ? ReactDOM.createPortal(<FailedBanner error={error}>{title}</FailedBanner>, banner)
        : null;
    }
  }
  if (!space && isLoading) {
    return (
      <>
        {errorNode}
        <PaneLoading />
      </>
    );
  }

  return (
    <SpaceContext value={space}>
      {errorNode}
      <PaneLayout defaultPane={defaultPane} />
    </SpaceContext>
  );
};
