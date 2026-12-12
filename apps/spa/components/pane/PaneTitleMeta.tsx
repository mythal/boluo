import { useQueryChannel } from '@boluo/hooks/useQueryChannel';
import { useQueryChannelList } from '@boluo/hooks/useQueryChannelList';
import { useQueryCharacter } from '@boluo/hooks/useQueryCharacter';
import { useQueryEntry } from '@boluo/hooks/useQueryEntry';
import { useQuerySpace } from '@boluo/hooks/useQuerySpace';
import { useQueryUser } from '@boluo/hooks/useQueryUser';
import Drama from '@boluo/icons/Drama';
import Edit from '@boluo/icons/Edit';
import Hash from '@boluo/icons/Hash';
import HatGlasses from '@boluo/icons/HatGlasses';
import HelpCircle from '@boluo/icons/HelpCircle';
import Key from '@boluo/icons/Key';
import LogIn from '@boluo/icons/LogIn';
import MoonStar from '@boluo/icons/MoonStar';
import Mountain from '@boluo/icons/Mountain';
import Plus from '@boluo/icons/Plus';
import ScrollText from '@boluo/icons/ScrollText';
import Settings from '@boluo/icons/Settings';
import UserIcon from '@boluo/icons/User';
import UserPlus from '@boluo/icons/UserPlus';
import Users from '@boluo/icons/Users';
import clsx from 'clsx';
import { type FC, type ReactNode, useMemo } from 'react';
import { useIntl } from 'react-intl';
import { useSpace } from '../../hooks/useSpace';
import type {
  ChannelExportPane,
  ChannelPane,
  ChannelSettingsPane,
  ChannelTopicPane,
  CharacterPane,
  GridMapPane,
  PaneData,
  ProfilePane,
  SpacePane,
} from '../../state/view.types';

interface PaneTitleMetaInfo {
  title: string;
  icon: ReactNode;
}

export const PASSIVE_QUERY_CONFIG = {
  revalidateIfStale: false,
  revalidateOnFocus: false,
} as const;

const CACHE_ONLY_QUERY_CONFIG = { ...PASSIVE_QUERY_CONFIG, revalidateOnMount: false } as const;

type RenderFn = (meta: PaneTitleMetaInfo) => ReactNode;

type ChannelFamilyPane = ChannelPane | ChannelSettingsPane | ChannelTopicPane | ChannelExportPane;

type StaticPane = Exclude<
  PaneData,
  ChannelFamilyPane | CharacterPane | GridMapPane | SpacePane | ProfilePane
>;

const ChannelFamilyTitleMeta: FC<{ pane: ChannelFamilyPane; children: RenderFn }> = ({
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
    default:
      return pane satisfies never;
  }
};

const CharacterTitleMeta: FC<{ pane: CharacterPane; children: RenderFn }> = ({
  pane,
  children,
}) => {
  const intl = useIntl();
  const { data: character } = useQueryCharacter(
    pane.spaceId,
    pane.characterId,
    PASSIVE_QUERY_CONFIG,
  );
  const meta: PaneTitleMetaInfo = {
    title: character?.name ?? intl.formatMessage({ defaultMessage: 'Character' }),
    icon: <HatGlasses />,
  };
  return children(meta);
};

const GridMapTitleMeta: FC<{ pane: GridMapPane; children: RenderFn }> = ({ pane, children }) => {
  const intl = useIntl();
  const { data: entry } = useQueryEntry(
    pane.spaceId,
    pane.scopeId,
    pane.entryId,
    PASSIVE_QUERY_CONFIG,
  );
  const meta: PaneTitleMetaInfo = {
    title: entry?.displayName ?? intl.formatMessage({ defaultMessage: 'Map' }),
    icon: <Mountain />,
  };
  return children(meta);
};

const SpaceTitleMeta: FC<{ pane: SpacePane; children: RenderFn }> = ({ pane, children }) => {
  const intl = useIntl();
  const currentSpace = useSpace();
  const { data: space } = useQuerySpace(pane.spaceId, PASSIVE_QUERY_CONFIG);
  const meta: PaneTitleMetaInfo = {
    title:
      space?.name ??
      (currentSpace?.id === pane.spaceId ? currentSpace.name : undefined) ??
      intl.formatMessage({ defaultMessage: 'Space' }),
    icon: <MoonStar />,
  };
  return children(meta);
};

const ProfileTitleMeta: FC<{ pane: ProfilePane; children: RenderFn }> = ({ pane, children }) => {
  const intl = useIntl();
  const { data: user } = useQueryUser(pane.userId, PASSIVE_QUERY_CONFIG);
  const meta: PaneTitleMetaInfo = {
    title: user?.nickname ?? intl.formatMessage({ defaultMessage: 'Profile' }),
    icon: <UserIcon />,
  };
  return children(meta);
};

const StaticTitleMeta: FC<{ pane: StaticPane; children: RenderFn }> = ({ pane, children }) => {
  const intl = useIntl();
  switch (pane.type) {
    case 'CHARACTERS':
      return children({
        title: intl.formatMessage({ defaultMessage: 'Characters' }),
        icon: <HatGlasses />,
      });
    case 'GRID_MAPS':
      return children({
        title: intl.formatMessage({ defaultMessage: 'Maps' }),
        icon: <Mountain />,
      });
    case 'SPACE_MEMBERS':
      return children({
        title: intl.formatMessage({ defaultMessage: 'Members' }),
        icon: <Users />,
      });
    case 'SPACE_SETTINGS':
      return children({
        title: intl.formatMessage({ defaultMessage: 'Space Settings' }),
        icon: <Settings />,
      });
    case 'CREATE_CHANNEL':
      return children({
        title: intl.formatMessage({ defaultMessage: 'Create Channel' }),
        icon: <Plus />,
      });
    case 'CREATE_SPACE':
      return children({
        title: intl.formatMessage({ defaultMessage: 'New Space' }),
        icon: <Plus />,
      });
    case 'SETTINGS':
      return children({
        title: intl.formatMessage({ defaultMessage: 'Settings' }),
        icon: <Settings />,
      });
    case 'HELP':
      return children({
        title: intl.formatMessage({ defaultMessage: 'Help' }),
        icon: <HelpCircle />,
      });
    case 'LOGIN':
      return children({
        title: intl.formatMessage({ defaultMessage: 'Login' }),
        icon: <LogIn />,
      });
    case 'SIGN_UP':
      return children({
        title: intl.formatMessage({ defaultMessage: 'Sign Up' }),
        icon: <UserPlus />,
      });
    case 'RESET_PASSWORD':
      return children({
        title: intl.formatMessage({ defaultMessage: 'Reset Password' }),
        icon: <Key />,
      });
    default:
      return pane satisfies never;
  }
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

export const PaneTitleMeta: FC<{ pane: PaneData; children: RenderFn }> = ({ pane, children }) => {
  switch (pane.type) {
    case 'CHANNEL':
    case 'CHANNEL_SETTINGS':
    case 'CHANNEL_TOPIC':
    case 'CHANNEL_EXPORT':
      return <ChannelFamilyTitleMeta pane={pane}>{children}</ChannelFamilyTitleMeta>;
    case 'CHARACTER':
      return <CharacterTitleMeta pane={pane}>{children}</CharacterTitleMeta>;
    case 'GRID_MAP':
      return <GridMapTitleMeta pane={pane}>{children}</GridMapTitleMeta>;
    case 'SPACE':
      return <SpaceTitleMeta pane={pane}>{children}</SpaceTitleMeta>;
    case 'PROFILE':
      return <ProfileTitleMeta pane={pane}>{children}</ProfileTitleMeta>;
    case 'CHARACTERS':
    case 'GRID_MAPS':
    case 'SPACE_MEMBERS':
    case 'SPACE_SETTINGS':
    case 'CREATE_CHANNEL':
    case 'CREATE_SPACE':
    case 'SETTINGS':
    case 'HELP':
    case 'LOGIN':
    case 'SIGN_UP':
    case 'RESET_PASSWORD':
      return <StaticTitleMeta pane={pane}>{children}</StaticTitleMeta>;
    default:
      return pane satisfies never;
  }
};
