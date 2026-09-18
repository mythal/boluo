import { lazy, type ReactNode } from 'react';
import { ChannelIdContext } from '../hooks/useChannelId';
import { useSpace } from '../hooks/useSpace';
import type { PaneTarget, PaneTargetOf, PaneTargetType } from '../state/pane-target';
import { ChatPaneChannel } from './pane-channel/ChannelPane';
import { PaneSpace } from './pane-space/PaneSpace';
import { PaneEmpty } from './PaneEmpty';
import { PaneSpaceGreeting } from './PaneSpaceGreeting';
import { PaneWelcome } from './PaneWelcome';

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

interface PaneTargetRenderContext {
  currentSpaceId: string | undefined;
}

type PaneTargetRenderer<TType extends PaneTargetType> = (
  target: PaneTargetOf<TType>,
  context: PaneTargetRenderContext,
) => ReactNode;

type PaneTargetRendererMap = {
  [TType in PaneTargetType]: PaneTargetRenderer<TType>;
};

const paneTargetRenderers = {
  SPACE: (target) => <PaneSpace spaceId={target.spaceId} />,
  CHANNEL: (target, { currentSpaceId }) => (
    <ChannelIdContext value={target.channelId}>
      <ChatPaneChannel
        channelId={target.channelId}
        spaceId={currentSpaceId}
        key={target.channelId}
      />
    </ChannelIdContext>
  ),
  CHARACTER: (target) => (
    <PaneCharacter
      key={target.characterId}
      spaceId={target.spaceId}
      characterId={target.characterId}
    />
  ),
  EMPTY: () => <PaneEmpty />,
  SETTINGS: () => <PaneSettings />,
  HELP: () => <PaneHelp />,
  WELCOME: () => <PaneWelcome />,
  SPACE_SETTINGS: (target) => <PaneSpaceSettings spaceId={target.spaceId} />,
  SPACE_GREETING: (target) => <PaneSpaceGreeting spaceId={target.spaceId} />,
  CHANNEL_SETTINGS: (target, { currentSpaceId }) => (
    <ChannelIdContext value={target.channelId}>
      <PaneChannelSettings
        channelId={target.channelId}
        spaceId={currentSpaceId}
        key={target.channelId}
      />
    </ChannelIdContext>
  ),
  CHANNEL_TOPIC: (target, { currentSpaceId }) => (
    <ChannelIdContext value={target.channelId}>
      <PaneChannelTopic
        channelId={target.channelId}
        spaceId={currentSpaceId}
        key={target.channelId}
      />
    </ChannelIdContext>
  ),
  CREATE_CHANNEL: (target) => <PaneCreateChannel spaceId={target.spaceId} />,
  CREATE_SPACE: () => <PaneCreateSpace />,
  LOGIN: () => <PaneLogin />,
  SIGN_UP: () => <PaneSignUp />,
  RESET_PASSWORD: () => <PaneResetPassword />,
  PROFILE: (target) => <PaneProfile userId={target.userId} />,
  CHANNEL_EXPORT: (target, { currentSpaceId }) => (
    <PaneChannelExport channelId={target.channelId} spaceId={currentSpaceId} />
  ),
  SPACE_MEMBERS: (target) => <PaneSpaceMembers spaceId={target.spaceId} />,
} satisfies PaneTargetRendererMap;

export const PaneTargetContent = ({ target }: { target: PaneTarget }) => {
  const currentSpaceId = useSpace()?.id;
  const render = paneTargetRenderers[target.type] as PaneTargetRenderer<PaneTargetType>;
  return render(target, { currentSpaceId });
};
