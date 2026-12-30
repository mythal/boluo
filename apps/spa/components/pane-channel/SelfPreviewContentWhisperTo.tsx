import { sortMastersLast } from '../../characters/whisperTargets';
import { type Character, type MemberWithUser } from '@boluo/api';
import type { WhisperRecipients } from '@boluo/interpreter';
import Gamemaster from '@boluo/icons/Gamemaster';
import Plus from '@boluo/icons/Plus';
import X from '@boluo/icons/X';
import { useSetAtom } from 'jotai';
import { type FC, useCallback, useMemo, useState, type ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import Icon from '@boluo/ui/Icon';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { useQueryChannelMembers } from '@boluo/hooks/useQueryChannelMembers';
import { Avatar } from '@boluo/ui/users/Avatar';
import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';
import type { MediaUrls } from '@boluo/utils/media';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { Popover } from '@boluo/ui/Popover';
import { usePopover } from '@boluo/ui/hooks/usePopover';
import { useMember } from '../../hooks/useMember';
import type { ComposeAction } from '../../state/compose.actions';
import { resolveMemberCharacter } from '../../characters/memberCharacter';
import { useSpaceCharacterMap } from '../../hooks/useChannelCharacter';

interface Props {
  inGame: boolean;
  channelId: string;
  whisper: WhisperRecipients;
  myId: string;
}

export const ContentWhisperTo: FC<Props> = ({
  channelId,
  whisper: { usernames, excludesMaster },
  inGame,
  myId,
}) => {
  const intl = useIntl();
  const { data: appSettings } = useQueryAppSettings();
  const member = useMember();
  const { data: channelMembers, isLoading } = useQueryChannelMembers(
    channelId,
    member?.space.spaceId,
  );
  const characterById = useSpaceCharacterMap(member?.space.spaceId);
  const { composeAtom } = useChannelAtoms();
  const dispatch = useSetAtom(composeAtom);
  const changeRecipients = useCallback(
    (payload: ComposeAction<'changeWhisperRecipients'>['payload']) =>
      dispatch({ type: 'changeWhisperRecipients', payload }),
    [dispatch],
  );

  const memberMap: Record<string, MemberWithUser> = useMemo(() => {
    if (!channelMembers) return {};
    return Object.fromEntries(
      channelMembers.members.map((member) => [member.user.username, member]),
    );
  }, [channelMembers]);

  const whisperToAdd = useMemo(() => {
    if (!channelMembers) return null;
    const members = sortMastersLast(
      channelMembers.members.filter((member) => !usernames.includes(member.user.username)),
    );
    if (members.length === 0 && !excludesMaster) return null;
    return (
      <WhisperToItemAdd
        inGame={inGame}
        members={members}
        characterById={characterById}
        add={(username) => changeRecipients({ add: username })}
        includeMaster={
          excludesMaster ? () => changeRecipients({ excludesMaster: false }) : undefined
        }
        mediaUrls={appSettings}
      />
    );
  }, [
    channelMembers,
    characterById,
    excludesMaster,
    inGame,
    changeRecipients,
    usernames,
    appSettings,
  ]);

  const whisperToMembers: MemberWithUser[] = useMemo(() => {
    return usernames.flatMap((username) => {
      const member = memberMap[username];
      if (!member) return [];
      return [member];
    });
  }, [memberMap, usernames]);

  if (channelMembers == null || isLoading) {
    return (
      <span>
        <FormattedMessage defaultMessage="Whisper to …" />
      </span>
    );
  }

  const myUsername = member?.user.username;
  const amRecipient = myUsername != null && usernames.includes(myUsername);
  const amMaster = member?.channel.isMaster ?? false;
  const hiddenFromMyself = member != null && !amRecipient && (excludesMaster || !amMaster);

  const removeMaster = () => {
    const wouldLoseAccess = amMaster && !amRecipient;
    const wouldHaveNoReader = usernames.length === 0;
    changeRecipients({
      excludesMaster: true,
      add: wouldLoseAccess || wouldHaveNoReader ? myUsername : undefined,
    });
  };

  return (
    <div className="text-text-secondary pt-1 text-sm">
      <FormattedMessage
        defaultMessage="Whisper to"
        description="Followed by a list of the recipients"
      />{' '}
      <span className="space-x-1">
        {!excludesMaster && (
          <WhisperToItem
            name={intl.formatMessage({ defaultMessage: 'Master' })}
            remove={removeMaster}
          />
        )}
        {whisperToMembers.map((member) => {
          const characterName = resolveMemberCharacter(member.channel, characterById).name;
          return (
            <WhisperToItem
              key={member.user.id}
              name={
                member.user.id === myId
                  ? intl.formatMessage({ defaultMessage: 'Myself' })
                  : (inGame && characterName) || member.user.nickname
              }
              remove={() => changeRecipients({ remove: member.user.username })}
            />
          );
        })}
        {whisperToAdd}
      </span>{' '}
      {hiddenFromMyself && (
        <span className="text-text-muted">
          <FormattedMessage defaultMessage="Not including yourself" />
        </span>
      )}
    </div>
  );
};

const WhisperToItem: FC<{ name: string; remove: () => void }> = ({ name, remove }) => (
  <ButtonInline className="hover:line-through" onClick={remove}>
    {name}
    <Icon icon={X} />
  </ButtonInline>
);

const WhisperToItemAdd: FC<{
  inGame: boolean;
  members: MemberWithUser[];
  characterById: ReadonlyMap<string, Character>;
  add: (username: string) => void;
  includeMaster?: () => void;
  mediaUrls?: MediaUrls | null | undefined;
}> = ({ inGame, members, characterById, add, includeMaster, mediaUrls }) => {
  const [open, setOpen] = useState(false);
  const popover = usePopover({ open, onOpenChange: setOpen, placement: 'top-start' });
  const handleAdd = useCallback(
    (username: string) => {
      setOpen(false);
      add(username);
    },
    [add],
  );

  return (
    <>
      <ButtonInline {...popover.triggerProps}>
        <Icon icon={Plus} />
      </ButtonInline>
      <Popover popover={popover} className="max-h-(--popover-available-height) overflow-y-auto">
        {includeMaster && (
          <button
            className="hover:bg-surface-interactive-hover flex w-full cursor-pointer items-center gap-x-1 rounded-t-sm px-2 py-1 text-left text-sm"
            onClick={() => {
              setOpen(false);
              includeMaster();
            }}
          >
            <span className="flex h-8 w-8 items-center justify-center">
              <Icon icon={Gamemaster} />
            </span>
            <FormattedMessage defaultMessage="Master" />
          </button>
        )}
        {members.map((member) => (
          <MemberItem
            inGame={inGame}
            key={member.user.id}
            member={member}
            resolvedCharacterName={resolveMemberCharacter(member.channel, characterById).name}
            add={handleAdd}
            mediaUrls={mediaUrls}
          />
        ))}
      </Popover>
    </>
  );
};

const MemberItem: FC<{
  member: MemberWithUser;
  resolvedCharacterName: string;
  inGame: boolean;
  add: (username: string) => void;
  mediaUrls?: MediaUrls | null | undefined;
}> = ({ member, resolvedCharacterName, add, inGame, mediaUrls }) => {
  const characterName: ReactNode = resolvedCharacterName || (
    <span className="font-pixel text-text-muted text-[12.5px]">
      [<FormattedMessage defaultMessage="No Name" />]
    </span>
  );
  const mainName: ReactNode = inGame ? characterName : member.user.nickname;
  const subName: ReactNode = inGame ? member.user.nickname : characterName;
  return (
    <button
      className="MemberItem hover:bg-surface-interactive-hover grid cursor-pointer grid-cols-[2rem_10rem] grid-rows-2 items-center gap-x-1 px-2 py-1 text-left first:rounded-t-sm last:rounded-b-sm"
      onClick={() => {
        add(member.user.username);
      }}
    >
      <Avatar
        id={member.user.id}
        name={member.user.nickname}
        avatarId={member.user.avatarId}
        className="row-span-2 rounded-sm"
        size="2rem"
        mediaUrls={mediaUrls}
      />

      <div className="w-full truncate text-sm">{mainName}</div>
      <div className="text-text-secondary w-full truncate text-xs">{subName}</div>
    </button>
  );
};
