import { type FC, lazy, memo, Suspense, useState } from 'react';
import { type Banner, emptyBanner, PaneBannerContext, ThrowBanner } from '../hooks/useBanner';
import { ChannelIdContext } from '../hooks/useChannelId';
import { useSpace } from '../hooks/useSpace';
import { isChannelPaneNode, isSamePaneSlot } from '../state/panes';
import { PaneProvider } from '../state/view.context';
import type { PaneData, PaneNode, PaneSlot } from '../state/view.types';
import { ChatPaneChannel } from './pane-channel/ChannelPane';
import { PaneError } from './pane-error/PaneError';
import { PaneSpace } from './pane-space/PaneSpace';
import { PaneLoading } from './PaneLoading';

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

const Switch: FC<{ pane: PaneData }> = ({ pane }) => {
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
    case 'CHANNEL_EXPORT':
      return <PaneChannelExport channelId={pane.channelId} spaceId={spaceId} />;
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
    default:
      return pane satisfies never;
  }
};

interface PaneViewProps {
  node: PaneNode;
  slot: PaneSlot;
}

export const PaneView = memo(
  ({ node, slot }: PaneViewProps) => {
    const [banner, setBanner] = useState<Banner | null>(emptyBanner);
    const draftScope = isChannelPaneNode(node) ? node.draftScope : undefined;
    return (
      <PaneProvider instanceId={node.instanceId} draftScope={draftScope} slot={slot}>
        <PaneBannerContext value={banner ?? emptyBanner}>
          <ThrowBanner value={setBanner}>
            <Suspense fallback={<PaneLoading />}>
              <PaneError>
                <Switch pane={node.data} />
              </PaneError>
            </Suspense>
          </ThrowBanner>
        </PaneBannerContext>
      </PaneProvider>
    );
  },
  (prev, next) => prev.node === next.node && isSamePaneSlot(prev.slot, next.slot),
);
PaneView.displayName = 'PaneView';
