import { type FC, useState } from 'react';
import { lazy, memo, Suspense } from 'react';
import { type Banner, emptyBanner, PaneBannerContext, ThrowBanner } from '../hooks/useBanner';
import { ChannelIdContext } from '../hooks/useChannelId';
import { PaneProvider } from '../state/view.context';
import { type Pane, type PaneData } from '../state/view.types';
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
const PaneCharacters = lazy(() => import('./pane-characters/PaneCharacters'));
const PaneGridMaps = lazy(() => import('./pane-grid-maps/PaneGridMaps'));
const PaneGridMap = lazy(() => import('./pane-grid-map/PaneGridMap'));

interface Props {
  pane: Pane;
}

const PANE_MAP = {
  WELCOME: PaneWelcome,
  CHANNEL: ChatPaneChannel,
  SPACE: PaneSpace,
  SETTINGS: PaneSettings,
  HELP: PaneHelp,
  SPACE_SETTINGS: PaneSpaceSettings,
  SPACE_GREETING: PaneSpaceGreeting,
  CREATE_CHANNEL: PaneCreateChannel,
  CREATE_SPACE: PaneCreateSpace,
  LOGIN: PaneLogin,
  SIGN_UP: PaneSignUp,
  RESET_PASSWORD: PaneResetPassword,
  PROFILE: PaneProfile,
  SPACE_MEMBERS: PaneSpaceMembers,
  CHANNEL_SETTINGS: PaneChannelSettings,
  CHANNEL_TOPIC: PaneChannelTopic,
  CHANNEL_EXPORT: PaneChannelExport,
  CHARACTER: PaneCharacter,
  CHARACTERS: PaneCharacters,
  GRID_MAPS: PaneGridMaps,
  GRID_MAP: PaneGridMap,
  EMPTY: PaneEmpty,
} satisfies Record<Pane['type'], unknown>;

const Switch: FC<Props> = ({ pane }) => {
  const spaceId = useSpace()?.id;
  switch (pane.type) {
    case 'SPACE':
      return <PaneSpace spaceId={pane.spaceId} />;
    case 'CHANNEL':
      return (
        <ChannelIdContext value={pane.channelId}>
          <ChatPaneChannel channelId={pane.channelId} spaceId={spaceId} key={pane.channelId} />
        </ChannelIdContext>
      );
    case 'CHANNEL_SETTINGS':
      return (
        <ChannelIdContext value={pane.channelId}>
          <PaneChannelSettings channelId={pane.channelId} spaceId={spaceId} key={pane.channelId} />
        </ChannelIdContext>
      );
    case 'CHANNEL_TOPIC':
      return (
        <ChannelIdContext value={pane.channelId}>
          <PaneChannelTopic channelId={pane.channelId} spaceId={spaceId} key={pane.channelId} />
        </ChannelIdContext>
      );
    case 'CHARACTER':
      return (
        <PaneCharacter
          key={pane.characterId}
          spaceId={pane.spaceId}
          characterId={pane.characterId}
        />
      );
    case 'CHARACTERS':
      return <PaneCharacters key={pane.spaceId} spaceId={pane.spaceId} />;
    case 'GRID_MAPS':
      return <PaneGridMaps key={pane.spaceId} spaceId={pane.spaceId} />;
    case 'GRID_MAP':
      return (
        <PaneGridMap
          key={pane.entryId}
          spaceId={pane.spaceId}
          scopeId={pane.scopeId}
          entryId={pane.entryId}
        />
      );
    case 'SPACE_SETTINGS':
      return <PaneSpaceSettings spaceId={pane.spaceId} />;
    case 'CREATE_CHANNEL':
      return <PaneCreateChannel spaceId={pane.spaceId} />;
    case 'PROFILE':
      return <PaneProfile userId={pane.userId} />;
    case 'SPACE_MEMBERS':
      return <PaneSpaceMembers spaceId={pane.spaceId} />;
    case 'SPACE_GREETING':
      return <PaneSpaceGreeting spaceId={pane.spaceId} />;
    case 'CHANNEL_EXPORT':
      return <PaneChannelExport channelId={pane.channelId} spaceId={spaceId} />;
    default: {
      const Component = PANE_MAP[pane.type] ?? PaneEmpty;
      return <Component />;
    }
  }
};

export const ChildPaneSwitch = memo(({ pane }: { pane: PaneData }) => {
  return (
    <Suspense fallback={<PaneLoading />}>
      <PaneError>
        <Switch pane={{ ...pane, key: 0 }} />
      </PaneError>
    </Suspense>
  );
});
ChildPaneSwitch.displayName = 'ChildPaneSwitch';

export const ChatPaneSwitch = memo(({ pane }: Props) => {
  const [banner, setBanner] = useState<Banner | null>(emptyBanner);
  return (
    <PaneProvider key={pane.key} paneKey={pane.key}>
      <PaneBannerContext value={banner ?? emptyBanner}>
        <ThrowBanner value={setBanner}>
          <Suspense fallback={<PaneLoading />}>
            <PaneError>
              <Switch pane={pane} />
            </PaneError>
          </Suspense>
        </ThrowBanner>
      </PaneBannerContext>
    </PaneProvider>
  );
});
ChatPaneSwitch.displayName = 'ChatPaneSwitch';
