import { useQueryChannel } from '@boluo/hooks/useQueryChannel';
import { useQueryChannelList } from '@boluo/hooks/useQueryChannelList';
import { useQueryCharacter } from '@boluo/hooks/useQueryCharacter';
import { useQueryDocuments } from '@boluo/hooks/useQueryDocuments';
import { useQuerySpace } from '@boluo/hooks/useQuerySpace';
import { useQueryUser } from '@boluo/hooks/useQueryUser';
import Dice from '@boluo/icons/Dice';
import Drama from '@boluo/icons/Drama';
import Edit from '@boluo/icons/Edit';
import MoundShovel from '@boluo/icons/MoundShovel';
import Hash from '@boluo/icons/Hash';
import HatGlasses from '@boluo/icons/HatGlasses';
import HelpCircle from '@boluo/icons/HelpCircle';
import Key from '@boluo/icons/Key';
import LogIn from '@boluo/icons/LogIn';
import MoonStar from '@boluo/icons/MoonStar';
import Mountain from '@boluo/icons/Mountain';
import NotebookText from '@boluo/icons/NotebookText';
import Plus from '@boluo/icons/Plus';
import ScrollText from '@boluo/icons/ScrollText';
import Settings from '@boluo/icons/Settings';
import Trash from '@boluo/icons/Trash';
import UserIcon from '@boluo/icons/User';
import UserPlus from '@boluo/icons/UserPlus';
import Users from '@boluo/icons/Users';
import clsx from 'clsx';
import { type FC, lazy, memo, type ReactNode, Suspense, useMemo, useState } from 'react';
import { loadPaneNote } from '../pane-note/loadPaneNote';
import { type IntlShape, useIntl } from 'react-intl';
import { type Banner, emptyBanner, PaneBannerContext, ThrowBanner } from '../../hooks/useBanner';
import { ChannelIdContext } from '../../hooks/useChannelId';
import { useSpace } from '../../hooks/useSpace';
import type {
  ChannelExportPane,
  ChannelPane,
  ChannelSettingsPane,
  ChannelTopicPane,
  CharacterPane,
  DeleteChannelPane,
  GridMapPane,
  NotePane,
  PaneData,
  PaneOfType,
  PaneType,
  ProfilePane,
  SpacePane,
} from '../../state/pane-specs';
import { isSamePaneSlot } from '../../state/panes';
import { PaneProvider } from '../../state/view.context';
import type { PaneNode, PaneSlot } from '../../state/view.types';
import { ChatPaneChannel } from '../pane-channel/ChannelPane';
import { CharacterPaneBadge } from '../pane-character/CharacterPaneBadge';
import { PaneError } from '../pane-error/PaneError';
import { PaneSpace } from '../pane-space/PaneSpace';
import { PaneLoading } from '../PaneLoading';
import { CACHE_ONLY_QUERY_CONFIG, PASSIVE_QUERY_CONFIG } from './queryConfig';

const PaneChannelSettings = lazy(() =>
  import('../pane-channel-settings/PaneChannelSettings').then((module) => ({
    default: module.PaneChannelSettings,
  })),
);
const PaneChannelExport = lazy(() =>
  import('../pane-channel-export/PaneChannelExport').then((module) => ({
    default: module.PaneChannelExport,
  })),
);
const PaneChannelTopic = lazy(() =>
  import('../pane-channel-topic/PaneChannelTopic').then((module) => ({
    default: module.PaneChannelTopic,
  })),
);
const PaneSpaceSettings = lazy(() => import('../pane-space-settings/PaneSpaceSettings'));
const PaneSpaceMembers = lazy(() => import('../pane-space-members/PaneSpaceMembers'));
const PaneProfile = lazy(() => import('../pane-profile/PaneProfile'));
const PaneCreateChannel = lazy(() => import('../pane-create-channel/PaneCreateChannel'));
const PaneCreateSpace = lazy(() => import('../PaneCreateSpace'));
const PaneSettings = lazy(() => import('../pane-settings/PaneSettings'));
const PaneLogin = lazy(() => import('../PaneLogin'));
const PaneSignUp = lazy(() => import('../PaneSignUp'));
const PaneResetPassword = lazy(() => import('../PaneResetPassword'));
const PaneHelp = lazy(() => import('../pane-help/PaneHelp'));
const PaneCharacter = lazy(() => import('../pane-character/PaneCharacter'));
const PaneCharacters = lazy(() => import('../pane-characters/PaneCharacters'));
const PaneNotes = lazy(() => import('../pane-notes/PaneNotes'));
const PaneNoteSandbox = lazy(() => import('../pane-note/PaneNoteSandbox'));
const PaneNote = lazy(loadPaneNote);
const PaneGridMaps = lazy(() => import('../pane-grid-maps/PaneGridMaps'));
const PaneDicePresets = lazy(() => import('../pane-dice-presets/PaneDicePresets'));
const PaneGridMapSandbox = lazy(() => import('../pane-grid-map/PaneGridMapSandbox'));
const PaneGridMap = lazy(() => import('../pane-grid-map/PaneGridMap'));
const PaneDeleteChannel = lazy(() => import('../pane-delete-channel/PaneDeleteChannel'));
const PaneDeleteSpace = lazy(() => import('../pane-delete-space/PaneDeleteSpace'));

interface PaneTitleMetaInfo {
  title: string;
  icon: ReactNode;
}

type TitleMetaRenderFn = (meta: PaneTitleMetaInfo) => ReactNode;

type ChannelFamilyPane =
  ChannelPane | ChannelSettingsPane | ChannelTopicPane | ChannelExportPane | DeleteChannelPane;

const ChannelFamilyTitleMeta: FC<{ pane: ChannelFamilyPane; children: TitleMetaRenderFn }> = ({
  pane,
  children,
}) => {
  const intl = useIntl();
  const currentSpace = useSpace();
  const { channelId } = pane;

  const { data: cachedChannel } = useQueryChannel(
    channelId,
    currentSpace?.id,
    PASSIVE_QUERY_CONFIG,
  );
  // Cache-only fallback: the channel query above already fetches when needed.
  const { data: cachedChannelList } = useQueryChannelList(
    !cachedChannel ? currentSpace?.id : null,
    CACHE_ONLY_QUERY_CONFIG,
  );

  const channel = useMemo(() => {
    if (cachedChannel) return cachedChannel;
    if (!cachedChannelList) return undefined;
    return cachedChannelList.find((item) => item.channel.id === channelId)?.channel;
  }, [cachedChannel, cachedChannelList, channelId]);

  switch (pane.type) {
    case 'CHANNEL':
      return children({
        title: channel?.name ?? intl.formatMessage({ defaultMessage: 'Channel' }),
        icon: channel?.type === 'IN_GAME' ? <Drama /> : <Hash />,
      });
    case 'CHANNEL_SETTINGS':
      return children({
        title: channel
          ? intl.formatMessage({ defaultMessage: 'Settings: {name}' }, { name: channel.name })
          : intl.formatMessage({ defaultMessage: 'Channel Settings' }),
        icon: <Settings />,
      });
    case 'CHANNEL_TOPIC':
      return children({
        title: channel
          ? intl.formatMessage({ defaultMessage: 'Topic: {name}' }, { name: channel.name })
          : intl.formatMessage({ defaultMessage: 'Channel Topic' }),
        icon: <Edit />,
      });
    case 'CHANNEL_EXPORT':
      return children({
        title: channel
          ? intl.formatMessage({ defaultMessage: 'Export: {name}' }, { name: channel.name })
          : intl.formatMessage({ defaultMessage: 'Export' }),
        icon: <ScrollText />,
      });
    case 'DELETE_CHANNEL':
      return children({
        title: channel
          ? intl.formatMessage({ defaultMessage: 'Delete: {name}' }, { name: channel.name })
          : intl.formatMessage({ defaultMessage: 'Delete Channel' }),
        icon: <Trash />,
      });
    default:
      return pane satisfies never;
  }
};

const CharacterTitleMeta: FC<{ pane: CharacterPane; children: TitleMetaRenderFn }> = ({
  pane,
  children,
}) => {
  const intl = useIntl();
  const { data: character } = useQueryCharacter(
    pane.spaceId,
    pane.characterId,
    PASSIVE_QUERY_CONFIG,
  );
  return children({
    title: character?.name ?? intl.formatMessage({ defaultMessage: 'Character' }),
    icon: <HatGlasses />,
  });
};

const GridMapTitleMeta: FC<{ pane: GridMapPane; children: TitleMetaRenderFn }> = ({
  pane,
  children,
}) => {
  const intl = useIntl();
  const { data: documents } = useQueryDocuments(pane.spaceId, PASSIVE_QUERY_CONFIG);
  const map = documents?.find(({ id }) => id === pane.documentId);
  return children({
    title: map?.title || intl.formatMessage({ defaultMessage: 'Map' }),
    icon: <Mountain />,
  });
};

const NoteTitleMeta: FC<{ pane: NotePane; children: TitleMetaRenderFn }> = ({ pane, children }) => {
  const intl = useIntl();
  const { data: documents } = useQueryDocuments(pane.spaceId, PASSIVE_QUERY_CONFIG);
  const note = documents?.find(({ id }) => id === pane.documentId);
  const fallback =
    note == null
      ? intl.formatMessage({ defaultMessage: 'Note' })
      : intl.formatMessage({ defaultMessage: 'Untitled' });
  return children({ title: note?.title || fallback, icon: <NotebookText /> });
};

const SpaceTitleMeta: FC<{ pane: SpacePane; children: TitleMetaRenderFn }> = ({
  pane,
  children,
}) => {
  const intl = useIntl();
  const currentSpace = useSpace();
  const { data: space } = useQuerySpace(pane.spaceId, PASSIVE_QUERY_CONFIG);
  return children({
    title:
      space?.name ??
      (currentSpace?.id === pane.spaceId ? currentSpace.name : undefined) ??
      intl.formatMessage({ defaultMessage: 'Space' }),
    icon: <MoonStar />,
  });
};

const ProfileTitleMeta: FC<{ pane: ProfilePane; children: TitleMetaRenderFn }> = ({
  pane,
  children,
}) => {
  const intl = useIntl();
  const { data: user } = useQueryUser(pane.userId, PASSIVE_QUERY_CONFIG);
  return children({
    title: user?.nickname ?? intl.formatMessage({ defaultMessage: 'Profile' }),
    icon: <UserIcon />,
  });
};

const makeStaticTitleMeta = (
  getTitle: (intl: IntlShape) => string,
  icon: ReactNode,
): FC<{ children: TitleMetaRenderFn }> => {
  const StaticTitleMeta: FC<{ children: TitleMetaRenderFn }> = ({ children }) => {
    const intl = useIntl();
    return children({ title: getTitle(intl), icon });
  };
  return StaticTitleMeta;
};

interface PaneUiEntry<K extends PaneType> {
  render: (pane: PaneOfType<K>, spaceId: string | undefined) => ReactNode;
  TitleMeta: FC<{ pane: PaneOfType<K>; children: TitleMetaRenderFn }>;
  PillBadge?: FC<{ pane: PaneOfType<K> }>;
}

const PANE_UI_REGISTRY: { [K in PaneType]: PaneUiEntry<K> } = {
  SPACE: {
    render: (pane) => <PaneSpace spaceId={pane.spaceId} />,
    TitleMeta: SpaceTitleMeta,
  },
  CHANNEL: {
    render: (pane, spaceId) => (
      <ChannelIdContext value={pane.channelId}>
        <ChatPaneChannel channelId={pane.channelId} spaceId={spaceId} key={pane.channelId} />
      </ChannelIdContext>
    ),
    TitleMeta: ChannelFamilyTitleMeta,
  },
  CHANNEL_SETTINGS: {
    render: (pane, spaceId) => (
      <ChannelIdContext value={pane.channelId}>
        <PaneChannelSettings channelId={pane.channelId} spaceId={spaceId} key={pane.channelId} />
      </ChannelIdContext>
    ),
    TitleMeta: ChannelFamilyTitleMeta,
  },
  CHANNEL_TOPIC: {
    render: (pane, spaceId) => (
      <ChannelIdContext value={pane.channelId}>
        <PaneChannelTopic channelId={pane.channelId} spaceId={spaceId} key={pane.channelId} />
      </ChannelIdContext>
    ),
    TitleMeta: ChannelFamilyTitleMeta,
  },
  CHANNEL_EXPORT: {
    render: (pane, spaceId) => <PaneChannelExport channelId={pane.channelId} spaceId={spaceId} />,
    TitleMeta: ChannelFamilyTitleMeta,
  },
  DELETE_CHANNEL: {
    render: (pane, spaceId) => <PaneDeleteChannel channelId={pane.channelId} spaceId={spaceId} />,
    TitleMeta: ChannelFamilyTitleMeta,
  },
  CHARACTER: {
    render: (pane) => (
      <PaneCharacter key={pane.characterId} spaceId={pane.spaceId} characterId={pane.characterId} />
    ),
    TitleMeta: CharacterTitleMeta,
    PillBadge: CharacterPaneBadge,
  },
  CHARACTERS: {
    render: (pane) => <PaneCharacters key={pane.spaceId} spaceId={pane.spaceId} />,
    TitleMeta: makeStaticTitleMeta(
      (intl) => intl.formatMessage({ defaultMessage: 'Characters' }),
      <HatGlasses />,
    ),
  },
  NOTES: {
    render: (pane) => <PaneNotes key={pane.spaceId} spaceId={pane.spaceId} />,
    TitleMeta: makeStaticTitleMeta(
      (intl) => intl.formatMessage({ defaultMessage: 'Notebook' }),
      <NotebookText />,
    ),
  },
  NOTE_SANDBOX: {
    render: (pane) => <PaneNoteSandbox key={pane.spaceId} pane={pane} />,
    TitleMeta: makeStaticTitleMeta(
      (intl) => intl.formatMessage({ defaultMessage: 'Scratchpad' }),
      <MoundShovel />,
    ),
  },
  NOTE: {
    render: (pane) => (
      <PaneNote key={pane.documentId} spaceId={pane.spaceId} documentId={pane.documentId} />
    ),
    TitleMeta: NoteTitleMeta,
  },
  GRID_MAPS: {
    render: (pane) => <PaneGridMaps key={pane.spaceId} spaceId={pane.spaceId} />,
    TitleMeta: makeStaticTitleMeta(
      (intl) => intl.formatMessage({ defaultMessage: 'Atlas' }),
      <Mountain />,
    ),
  },
  DICE_PRESETS: {
    render: (pane) => <PaneDicePresets key={pane.spaceId} spaceId={pane.spaceId} />,
    TitleMeta: makeStaticTitleMeta(
      (intl) => intl.formatMessage({ defaultMessage: 'Dice tray' }),
      <Dice />,
    ),
  },
  GRID_MAP_SANDBOX: {
    render: (pane) => <PaneGridMapSandbox key={pane.spaceId} pane={pane} />,
    TitleMeta: makeStaticTitleMeta(
      (intl) => intl.formatMessage({ defaultMessage: 'Sandbox' }),
      <MoundShovel />,
    ),
  },
  GRID_MAP: {
    render: (pane) => (
      <PaneGridMap key={pane.documentId} spaceId={pane.spaceId} documentId={pane.documentId} />
    ),
    TitleMeta: GridMapTitleMeta,
  },
  SPACE_MEMBERS: {
    render: (pane) => <PaneSpaceMembers spaceId={pane.spaceId} />,
    TitleMeta: makeStaticTitleMeta(
      (intl) => intl.formatMessage({ defaultMessage: 'Members' }),
      <Users />,
    ),
  },
  SPACE_SETTINGS: {
    render: (pane) => <PaneSpaceSettings spaceId={pane.spaceId} />,
    TitleMeta: makeStaticTitleMeta(
      (intl) => intl.formatMessage({ defaultMessage: 'Space Settings' }),
      <Settings />,
    ),
  },
  CREATE_CHANNEL: {
    render: (pane) => <PaneCreateChannel spaceId={pane.spaceId} />,
    TitleMeta: makeStaticTitleMeta(
      (intl) => intl.formatMessage({ defaultMessage: 'Create Channel' }),
      <Plus />,
    ),
  },
  CREATE_SPACE: {
    render: () => <PaneCreateSpace />,
    TitleMeta: makeStaticTitleMeta(
      (intl) => intl.formatMessage({ defaultMessage: 'New Space' }),
      <Plus />,
    ),
  },
  DELETE_SPACE: {
    render: (pane) => <PaneDeleteSpace spaceId={pane.spaceId} />,
    TitleMeta: makeStaticTitleMeta(
      (intl) => intl.formatMessage({ defaultMessage: 'Delete Space' }),
      <Trash />,
    ),
  },
  PROFILE: {
    render: (pane) => <PaneProfile userId={pane.userId} />,
    TitleMeta: ProfileTitleMeta,
  },
  SETTINGS: {
    render: () => <PaneSettings />,
    TitleMeta: makeStaticTitleMeta(
      (intl) => intl.formatMessage({ defaultMessage: 'Settings' }),
      <Settings />,
    ),
  },
  HELP: {
    render: () => <PaneHelp />,
    TitleMeta: makeStaticTitleMeta(
      (intl) => intl.formatMessage({ defaultMessage: 'Help' }),
      <HelpCircle />,
    ),
  },
  LOGIN: {
    render: () => <PaneLogin />,
    TitleMeta: makeStaticTitleMeta(
      (intl) => intl.formatMessage({ defaultMessage: 'Login' }),
      <LogIn />,
    ),
  },
  SIGN_UP: {
    render: () => <PaneSignUp />,
    TitleMeta: makeStaticTitleMeta(
      (intl) => intl.formatMessage({ defaultMessage: 'Sign Up' }),
      <UserPlus />,
    ),
  },
  RESET_PASSWORD: {
    render: () => <PaneResetPassword />,
    TitleMeta: makeStaticTitleMeta(
      (intl) => intl.formatMessage({ defaultMessage: 'Reset Password' }),
      <Key />,
    ),
  },
};

const renderPaneContent = <K extends PaneType>(
  pane: PaneOfType<K>,
  spaceId: string | undefined,
): ReactNode => PANE_UI_REGISTRY[pane.type].render(pane, spaceId);

const PaneContent: FC<{ pane: PaneData }> = ({ pane }) => {
  const spaceId = useSpace()?.id;
  return renderPaneContent(pane, spaceId);
};

interface PaneViewProps {
  node: PaneNode;
  slot: PaneSlot;
}

export const PaneView = memo(
  ({ node, slot }: PaneViewProps) => {
    const [banner, setBanner] = useState<Banner | null>(emptyBanner);
    return (
      <PaneProvider instanceId={node.instanceId} isolated={node.isolated} slot={slot}>
        <PaneBannerContext value={banner ?? emptyBanner}>
          <ThrowBanner value={setBanner}>
            <Suspense fallback={<PaneLoading />}>
              <PaneError>
                <PaneContent pane={node.data} />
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

export const PaneTitleMeta = <K extends PaneType>({
  pane,
  children,
}: {
  pane: PaneOfType<K>;
  children: TitleMetaRenderFn;
}): ReactNode => {
  const { TitleMeta } = PANE_UI_REGISTRY[pane.type];
  return <TitleMeta pane={pane}>{children}</TitleMeta>;
};

export const PanePillBadge = <K extends PaneType>({ pane }: { pane: PaneOfType<K> }): ReactNode => {
  const { PillBadge } = PANE_UI_REGISTRY[pane.type];
  return PillBadge ? <PillBadge pane={pane} /> : null;
};

export const PaneTitleLabel: FC<{
  pane: PaneData;
  titleClassName?: string;
  iconClassName?: string;
}> = ({
  pane,
  titleClassName,
  iconClassName = 'text-text-muted h-3.5 w-3.5 [&>svg]:h-3.5 [&>svg]:w-3.5',
}) => (
  <PaneTitleMeta pane={pane}>
    {(meta) => (
      <>
        <span className={clsx('inline-flex shrink-0 items-center justify-center', iconClassName)}>
          {meta.icon}
        </span>
        <span className={clsx('truncate', titleClassName)}>{meta.title}</span>
      </>
    )}
  </PaneTitleMeta>
);
