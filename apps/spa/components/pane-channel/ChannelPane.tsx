import clsx from 'clsx';
import Lock from '@boluo/icons/Lock';
import LockedHash from '@boluo/icons/LockedHash';
import { useAtom } from 'jotai';
import { memo, type ReactNode, useMemo, type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import {
  type ChannelAtoms,
  ChannelAtomsContext,
  useMakeChannelAtoms,
} from '../../hooks/useChannelAtoms';
import { useQueryChannel } from '@boluo/hooks/useQueryChannel';
import { Compose } from '../compose/Compose';
import { useSendPreview } from '../compose/useSendPreview';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { PaneLoading } from '../PaneLoading';
import { ChannelHeader } from './ChannelHeader';
import { ChatContent } from './ChatContent';
import { ChatDisplaySettings } from './ChatDisplaySettings';
import { ChannelSubPaneMemberList } from './ChannelSubPaneMemberList';
import { ChannelSubPaneSearch } from './ChannelSubPaneSearch';
import { FailedBanner } from '@boluo/ui/chat/FailedBanner';
import { PaneFailed } from '../pane-failed/PaneFailed';
import { ChannelContext } from '../../hooks/useChannel';
import { parseDiceFace } from '../../dice';
import { MemberContext, useMember } from '../../hooks/useMember';
import { useQueryChannelMembers } from '@boluo/hooks/useQueryChannelMembers';
import { GuestCompose } from '../compose/GuestCompose';
import { type Channel, ChannelMembers, type MemberWithUser } from '@boluo/api';
import { useBannerNode } from '../../hooks/useBannerNode';
import ReactDOM from 'react-dom';
import { useChannelFileDrop } from './useChannelFileDrop';
import { FileDropOverlay } from '@boluo/ui/chat/FileDropOverlay';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { useChannelCharacter } from '../../hooks/useChannelCharacter';

interface Props {
  channelId: string;
  spaceId?: string;
}

const SecretChannelInfo: FC<{ className?: string }> = ({ className }) => {
  return (
    <div className={className}>
      <div className="pt-4 text-3xl">
        <Lock />
      </div>
      <div className="py-4">
        <FormattedMessage defaultMessage="This is a secret channel. You must be invited to join this channel." />
      </div>
    </div>
  );
};

const ChatPaneChannelView: FC<{
  channel: Channel;
  errorNode: ReactNode;
}> = ({ channel, errorNode }) => {
  const member = useMember();
  const nickname = member?.user.nickname ?? undefined;
  const resolvedChannelCharacter = useChannelCharacter(member);
  const defaultCharacter =
    resolvedChannelCharacter.type === 'Character' ? resolvedChannelCharacter.character : undefined;
  const defaultCharacterName = resolvedChannelCharacter.name;
  const defaultInGame = channel?.type === 'IN_GAME';
  const atoms: ChannelAtoms = useMakeChannelAtoms(
    channel.id,
    defaultCharacterName,
    defaultInGame,
    parseDiceFace(channel?.defaultDiceType),
  );
  useSendPreview(
    channel.id,
    member?.space.spaceId,
    nickname,
    defaultCharacterName,
    member?.channel.characterId ?? null,
    defaultCharacter,
    atoms.composeAtom,
    atoms.parsedAtom,
    defaultInGame,
  );
  const [subPaneState, setSubPaneState] = useAtom(atoms.subPaneStateAtom);
  const { isDraggingFile, handleDragEnter, handleDragLeave, handleDragOver, handleDrop } =
    useChannelFileDrop({ composeAtom: atoms.composeAtom });
  const header = useMemo(() => {
    return <ChannelHeader />;
  }, []);

  const iAmMember = member?.channel.channelId === channel.id;
  if (!channel.isPublic && (member == null || !iAmMember)) {
    return (
      <PaneBox
        header={
          <PaneHeaderBox icon={<LockedHash />}>
            <FormattedMessage defaultMessage="Secret Channel" />
          </PaneHeaderBox>
        }
      >
        {errorNode}
        <SecretChannelInfo className="p-4" />
      </PaneBox>
    );
  }
  const closeSubPane = () => setSubPaneState('NONE');
  const subPane = ((): ReactNode => {
    switch (subPaneState) {
      case 'NONE':
        return null;
      case 'MEMBER_LIST':
        return (
          <ChannelSubPaneMemberList
            currentUser={member?.user}
            channel={channel}
            onClose={closeSubPane}
          />
        );
      case 'SEARCH':
        return (
          <ChannelSubPaneSearch
            channelId={channel.id}
            spaceId={channel.spaceId}
            onClose={closeSubPane}
          />
        );
      default:
        return subPaneState satisfies never;
    }
  })();
  return (
    <ChannelContext value={channel}>
      <ChannelAtomsContext value={atoms}>
        <PaneBox header={header} initSizeLevel={1} scroll="children">
          {errorNode}
          <div
            className={clsx(
              'ChatPaneChannelView',
              'relative grid h-full grid-rows-[var(--spacing-pane-header-fade)_minmax(0,1fr)_auto]',
              subPane != null
                ? "grid-cols-[1fr_auto] [grid-template-areas:'header_.'_'body_side'_'compose_compose']"
                : "grid-cols-1 [grid-template-areas:'header'_'body'_'compose']",
            )}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            {isDraggingFile && member && <FileDropOverlay />}
            <div className="relative h-0 self-start [grid-area:body]">
              <ChatDisplaySettings />
            </div>
            <div className="col-[body] row-[header-start/body-end] grid min-h-0 grid-rows-[minmax(0,1fr)]">
              <ChatContent currentUserId={member?.user.id} />
            </div>
            {subPane != null && <div className="relative min-h-0 [grid-area:side]">{subPane}</div>}
            <div className="min-w-0 [grid-area:compose]">
              {member ? (
                <Compose channelAtoms={atoms} member={member} />
              ) : (
                <GuestCompose channelId={channel.id} spaceId={channel.spaceId} />
              )}
            </div>
          </div>
        </PaneBox>
      </ChannelAtomsContext>
    </ChannelContext>
  );
};

export const ChatPaneChannel = memo(({ channelId, spaceId }: Props) => {
  const {
    data: currentUser,
    isLoading: isCurrentUserLoading,
    error: queryCurrentUserError,
  } = useQueryCurrentUser();
  const {
    data: members,
    isLoading: isMembersLoading,
    error: queryMembersError,
  } = useQueryChannelMembers(channelId, spaceId);
  const {
    data: channel,
    isLoading: isChannelLoading,
    error: queryChannelError,
  } = useQueryChannel(channelId, spaceId);
  const banner = useBannerNode();
  const myMember = useMemo((): MemberWithUser | null => {
    if (members == null || members.members.length === 0 || currentUser == null) {
      return null;
    }
    const found = members.members.find((member) => member.user.id === currentUser.id);
    return found ?? null;
  }, [currentUser, members]);
  let errorNode = null;
  if (queryChannelError) {
    const title = <FormattedMessage defaultMessage="Failed to query the channel" />;
    errorNode = banner
      ? ReactDOM.createPortal(
          <FailedBanner error={queryChannelError}>{title}</FailedBanner>,
          banner,
        )
      : null;
  } else if (queryMembersError) {
    const title = <FormattedMessage defaultMessage="Failed to query the channel members" />;
    errorNode = banner
      ? ReactDOM.createPortal(
          <FailedBanner error={queryMembersError}>{title}</FailedBanner>,
          banner,
        )
      : null;
  }
  if (isChannelLoading || isMembersLoading || isCurrentUserLoading) {
    return <PaneLoading initSizeLevel={1}>{errorNode}</PaneLoading>;
  }
  if (channel == null) {
    return (
      <PaneFailed
        code={queryChannelError?.code}
        title={<FormattedMessage defaultMessage="Failed to query the channel" />}
        message={
          <FormattedMessage defaultMessage="Please check your network connection and try again." />
        }
      />
    );
  }
  return (
    <MemberContext value={myMember}>
      <ChatPaneChannelView channel={channel} errorNode={errorNode} />
    </MemberContext>
  );
});
ChatPaneChannel.displayName = 'ChatPaneChannel';
