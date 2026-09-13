import { type FC, type ReactNode, useState } from 'react';
import { lazy, memo, Suspense } from 'react';
import { type Banner, emptyBanner, PaneBannerContext, ThrowBanner } from '../hooks/useBanner';
import { ChannelIdContext } from '../hooks/useChannelId';
import { PaneProvider } from '../state/view.context';
import type { PaneColumnId, PaneId, PaneTarget } from '../state/pane-workspace.types';
import { ChatPaneChannel } from './pane-channel/ChannelPane';
import { PaneError } from './pane-error/PaneError';
import { PaneSpace } from './pane-space/PaneSpace';
import { PaneEmpty } from './PaneEmpty';
import { PaneLoading } from './PaneLoading';
import { PaneWelcome } from './PaneWelcome';
import { PaneSpaceGreeting } from './PaneSpaceGreeting';
import { useSpace } from '../hooks/useSpace';

const PaneChannelSettings = lazy(() =>
  import('./pane-channel-settings/PaneChannelSettings').then((module) => ({
    default: module.PaneChannelSettings,
  })),
);
const PaneChannelExport = lazy(() =>
  import('./pane-channel-export/PaneChannelExport').then((module) => ({
    default: module.PaneChannelExport,
  })),
);
const PaneChannelTopic = lazy(() =>
  import('./pane-channel-topic/PaneChannelTopic').then((module) => ({
    default: module.PaneChannelTopic,
  })),
);
const PaneSpaceSettings = lazy(() => import('./pane-space-settings/PaneSpaceSettings'));
const PaneSpaceMembers = lazy(() => import('./pane-space-members/PaneSpaceMembers'));
const PaneProfile = lazy(() => import('./pane-profile/PaneProfile'));
const PaneCreateChannel = lazy(() => import('./pane-create-channel/PaneCreateChannel'));
const PaneCreateSpace = lazy(() => import('./PaneCreateSpace'));
const PaneSettings = lazy(() => import('./pane-settings/PaneSettings'));
const PaneLogin = lazy(() => import('./PaneLogin'));
const PaneSignUp = lazy(() => import('./PaneSignUp'));
const PaneResetPassword = lazy(() => import('./PaneResetPassword'));
const PaneHelp = lazy(() => import('./PaneHelp'));
const PaneCharacter = lazy(() => import('./pane-character/PaneCharacter'));

interface PaneContentProps {
  target: PaneTarget;
}

const PaneBannerProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const [banner, setBanner] = useState<Banner | null>(emptyBanner);
  return (
    <PaneBannerContext value={banner ?? emptyBanner}>
      <ThrowBanner value={setBanner}>{children}</ThrowBanner>
    </PaneBannerContext>
  );
};

const PaneContent: FC<PaneContentProps> = ({ target }) => {
  const spaceId = useSpace()?.id;
  switch (target.type) {
    case 'SPACE':
      return <PaneSpace spaceId={target.spaceId} />;
    case 'CHANNEL':
      return (
        <ChannelIdContext value={target.channelId}>
          <ChatPaneChannel
            channelId={target.channelId}
            spaceId={spaceId}
            key={target.channelId}
          />
        </ChannelIdContext>
      );
    case 'CHANNEL_SETTINGS':
      return (
        <ChannelIdContext value={target.channelId}>
          <PaneChannelSettings
            channelId={target.channelId}
            spaceId={spaceId}
            key={target.channelId}
          />
        </ChannelIdContext>
      );
    case 'CHANNEL_TOPIC':
      return (
        <ChannelIdContext value={target.channelId}>
          <PaneChannelTopic
            channelId={target.channelId}
            spaceId={spaceId}
            key={target.channelId}
          />
        </ChannelIdContext>
      );
    case 'CHARACTER':
      return (
        <PaneCharacter
          key={target.characterId}
          spaceId={target.spaceId}
          characterId={target.characterId}
        />
      );
    case 'SPACE_SETTINGS':
      return <PaneSpaceSettings spaceId={target.spaceId} />;
    case 'CREATE_CHANNEL':
      return <PaneCreateChannel spaceId={target.spaceId} />;
    case 'PROFILE':
      return <PaneProfile userId={target.userId} />;
    case 'SPACE_MEMBERS':
      return <PaneSpaceMembers spaceId={target.spaceId} />;
    case 'SPACE_GREETING':
      return <PaneSpaceGreeting spaceId={target.spaceId} />;
    case 'CHANNEL_EXPORT':
      return <PaneChannelExport channelId={target.channelId} spaceId={spaceId} />;
    case 'WELCOME':
      return <PaneWelcome />;
    case 'SETTINGS':
      return <PaneSettings />;
    case 'HELP':
      return <PaneHelp />;
    case 'CREATE_SPACE':
      return <PaneCreateSpace />;
    case 'LOGIN':
      return <PaneLogin />;
    case 'SIGN_UP':
      return <PaneSignUp />;
    case 'RESET_PASSWORD':
      return <PaneResetPassword />;
    case 'EMPTY':
      return <PaneEmpty />;
  }
};

interface PaneRendererProps extends PaneContentProps {
  paneId: PaneId;
  columnId: PaneColumnId;
  tileIndex: number;
}

export const PaneRenderer = memo(({ target, paneId, columnId, tileIndex }: PaneRendererProps) => (
  <PaneProvider paneId={paneId} columnId={columnId} tileIndex={tileIndex}>
    <PaneBannerProvider>
      <Suspense fallback={<PaneLoading />}>
        <PaneError>
          <PaneContent target={target} />
        </PaneError>
      </Suspense>
    </PaneBannerProvider>
  </PaneProvider>
));
PaneRenderer.displayName = 'PaneRenderer';
