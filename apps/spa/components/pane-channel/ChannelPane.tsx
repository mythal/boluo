import clsx from 'clsx';
import Lock from '@boluo/icons/Lock';
import LockedHash from '@boluo/icons/LockedHash';
import { useAtom, useSetAtom } from 'jotai';
import { memo, type ReactNode, useMemo, type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { useConsumePendingChannelJump } from '../../channel-ping/hooks';
import {
  type ChannelAtoms,
  ChannelAtomsContext,
  useMakeChannelAtoms,
} from '../../hooks/useChannelAtoms';
import { useQueryChannel } from '@boluo/hooks/useQueryChannel';
import { Compose } from '../compose/Compose';
import { useSendPreview } from '../compose/useSendPreview';
import { DocumentKeywordsProvider } from '../documents/keyword-highlights';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { PaneLoading } from '../PaneLoading';
import { ChannelHeader } from './ChannelHeader';
import { ChatContent } from './ChatContent';
import { ChatDisplaySettings } from './ChatDisplaySettings';
import { ChannelMemberPanel } from './ChannelMemberPanel';
import { ChannelSearchPanel } from './ChannelSearchPanel';
import { FailedBanner } from '@boluo/ui/chat/FailedBanner';
import { MessageAnnouncer } from './MessageAnnouncer';
import { PaneFailed } from '../pane-failed/PaneFailed';
import { ChannelContext } from '../../hooks/useChannel';
import { parseDiceFace } from '../../dice';
import { canCompose as checkCanCompose } from '../../hooks/useCanCompose';
import { MemberContext, useMember } from '../../hooks/useMember';
import { useQueryChannelMembers } from '@boluo/hooks/useQueryChannelMembers';
import { GuestCompose } from '../compose/GuestCompose';
import { ArchivedCompose } from '../compose/ArchivedCompose';
import { MembersFailedCompose } from '../compose/MembersFailedCompose';
import { CurrentUserFailed } from '../CurrentUserFailed';
import { ComposeFallbackBox } from '@boluo/ui/ComposeFallbackBox';
import { useCurrentUserState } from '../../hooks/useCurrentUserState';
import { type Channel, ChannelMembers, type MemberWithUser } from '@boluo/api';
import { useBannerNode } from '../../hooks/useBannerNode';
import ReactDOM from 'react-dom';
import { useChannelFileDrop } from './useChannelFileDrop';
import { FileDropOverlay } from '@boluo/ui/chat/FileDropOverlay';
import { useChannelCharacter } from '../../hooks/useChannelCharacter';
import { useConsumeComposeFocusRequest } from '../../hooks/useComposeFocusRequest';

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
  isUserUnknown: boolean;
  isMembersUnknown: boolean;
  errorNode: ReactNode;
}> = ({ channel, isUserUnknown, isMembersUnknown, errorNode }) => {
  const member = useMember();
  const canCompose = checkCanCompose(member, channel);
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
    canCompose ? member.user.nickname : undefined,
    defaultCharacterName,
    member?.channel.characterId ?? null,
    defaultCharacter,
    atoms.composeAtom,
    atoms.parsedAtom,
    atoms.draftIndentAtom,
    defaultInGame,
  );
  const [sidePanelState, setSidePanelState] = useAtom(atoms.sidePanelStateAtom);
  const setScrollToMessage = useSetAtom(atoms.scrollToMessageAtom);
  useConsumePendingChannelJump(channel.id, setScrollToMessage);
  useConsumeComposeFocusRequest(channel.id, atoms.composeAtom, canCompose);
  const { isDraggingFile, handleDragEnter, handleDragLeave, handleDragOver, handleDrop } =
    useChannelFileDrop({ composeAtom: atoms.composeAtom, canCompose });
  const header = useMemo(() => {
    return <ChannelHeader />;
  }, []);

  const iAmMember = member?.channel.channelId === channel.id;
  if (!channel.isPublic && !isUserUnknown && !isMembersUnknown && (member == null || !iAmMember)) {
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
  const closeSidePanel = () => setSidePanelState('NONE');
  const sidePanel = ((): ReactNode => {
    switch (sidePanelState) {
      case 'NONE':
        return null;
      case 'MEMBER_LIST':
        return (
          <ChannelMemberPanel
            currentUser={member?.user}
            channel={channel}
            onClose={closeSidePanel}
          />
        );
      case 'SEARCH':
        return (
          <ChannelSearchPanel
            channelId={channel.id}
            spaceId={channel.spaceId}
            onClose={closeSidePanel}
          />
        );
      default:
        return sidePanelState satisfies never;
    }
  })();
  return (
    <ChannelContext value={channel}>
      <ChannelAtomsContext value={atoms}>
        <PaneBox header={header} scroll="children">
          {errorNode}
          <div
            className={clsx(
              'ChatPaneChannelView',
              'relative grid h-full grid-rows-[var(--spacing-pane-header-fade)_minmax(0,1fr)_auto]',
              sidePanel != null
                ? "grid-cols-[1fr_auto] [grid-template-areas:'header_.'_'body_side'_'compose_compose']"
                : "grid-cols-1 [grid-template-areas:'header'_'body'_'compose']",
            )}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            <MessageAnnouncer channel={channel} />
            {isDraggingFile && <FileDropOverlay />}
            <div className="relative h-0 self-start [grid-area:body]">
              <ChatDisplaySettings />
            </div>
            <div className="col-[body] row-[header-start/body-end] grid min-h-0 grid-rows-[minmax(0,1fr)]">
              <DocumentKeywordsProvider spaceId={channel.spaceId}>
                <ChatContent currentUserId={member?.user.id} />
              </DocumentKeywordsProvider>
            </div>
            {sidePanel != null && (
              <div className="relative min-h-0 [grid-area:side]">{sidePanel}</div>
            )}
            <div className="min-w-0 [grid-area:compose]">
              {canCompose ? (
                <Compose channelAtoms={atoms} member={member} />
              ) : member ? (
                <ArchivedCompose member={member} />
              ) : isUserUnknown ? (
                <ComposeFallbackBox description={<CurrentUserFailed />} />
              ) : isMembersUnknown ? (
                <MembersFailedCompose channelId={channel.id} spaceId={channel.spaceId} />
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
  const currentUserState = useCurrentUserState();
  const currentUserId = currentUserState.status === 'user' ? currentUserState.user.id : null;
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
    if (members == null || members.members.length === 0 || currentUserId == null) {
      return null;
    }
    const found = members.members.find((member) => member.user.id === currentUserId);
    return found ?? null;
  }, [currentUserId, members]);
  // The server refuses to list the members of a secret channel to outsiders.
  const isOutsider = queryMembersError?.code === 'NO_PERMISSION';
  let errorNode = null;
  if (queryChannelError) {
    const title = <FormattedMessage defaultMessage="Failed to query the channel" />;
    errorNode = banner
      ? ReactDOM.createPortal(
          <FailedBanner error={queryChannelError}>{title}</FailedBanner>,
          banner,
        )
      : null;
  } else if (queryMembersError && !isOutsider) {
    const title = <FormattedMessage defaultMessage="Failed to query the channel members" />;
    errorNode = banner
      ? ReactDOM.createPortal(
          <FailedBanner error={queryMembersError}>{title}</FailedBanner>,
          banner,
        )
      : null;
  }
  // Keep the pane mounted while a failed query is being retried.
  const isMembersFirstLoading = isMembersLoading && queryMembersError == null;
  if (isChannelLoading || isMembersFirstLoading || currentUserState.status === 'loading') {
    return <PaneLoading>{errorNode}</PaneLoading>;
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
      <ChatPaneChannelView
        channel={channel}
        isUserUnknown={currentUserState.status === 'failed'}
        isMembersUnknown={members == null && !isOutsider}
        errorNode={errorNode}
      />
    </MemberContext>
  );
});
ChatPaneChannel.displayName = 'ChatPaneChannel';
