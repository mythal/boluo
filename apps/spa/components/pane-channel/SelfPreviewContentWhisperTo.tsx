import { type Character, type MemberWithUser } from '@boluo/api';
import Plus from '@boluo/icons/Plus';
import X from '@boluo/icons/X';
import { useSetAtom } from 'jotai';
import { type FC, useCallback, useMemo, useState, type ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import Icon from '@boluo/ui/Icon';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { useQueryChannelMembers } from '@boluo/hooks/useQueryChannelMembers';
import {
  FloatingPortal,
  offset,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
} from '@floating-ui/react';
import { Avatar } from '@boluo/ui/users/Avatar';
import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';
import type { MediaUrls } from '@boluo/utils/media';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { useMember } from '../../hooks/useMember';
import { resolveMemberCharacter } from '../../characters/memberCharacter';
import { useSpaceCharacterMap } from '../../hooks/useChannelCharacter';

interface Props {
  inGame: boolean;
  channelId: string;
  whisperToUsernames: string[];
  myId: string;
}

export const ContentWhisperTo: FC<Props> = ({ channelId, whisperToUsernames, inGame, myId }) => {
  const { data: appSettings } = useQueryAppSettings();
  const member = useMember();
  const { data: channelMembers, isLoading } = useQueryChannelMembers(
    channelId,
    member?.space.spaceId,
  );
  const characterById = useSpaceCharacterMap(member?.space.spaceId);
  const { composeAtom } = useChannelAtoms();
  const dispatch = useSetAtom(composeAtom);
  const removeUsername = useCallback(
    (username: string) => () => {
      dispatch({ type: 'removeWhisperTarget', payload: { username } });
    },
    [dispatch],
  );
  const addUsername = useCallback(
    (username: string) => {
      dispatch({ type: 'addWhisperTarget', payload: { username } });
    },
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
    // The masters can read every whisper anyway, so they are the least likely choice.
    const members = channelMembers.members
      .filter((member) => !whisperToUsernames.includes(member.user.username))
      .sort((a, b) => Number(a.channel.isMaster) - Number(b.channel.isMaster));
    if (members.length === 0) return null;
    return (
      <WhisperToItemAdd
        inGame={inGame}
        members={members}
        characterById={characterById}
        add={addUsername}
        mediaUrls={appSettings}
      />
    );
  }, [addUsername, channelMembers, characterById, inGame, whisperToUsernames, appSettings]);

  const whisperToMembers: MemberWithUser[] = useMemo(() => {
    return whisperToUsernames.flatMap((username) => {
      const member = memberMap[username];
      if (!member) return [];
      return [member];
    });
  }, [memberMap, whisperToUsernames]);

  if (channelMembers == null || isLoading) {
    return (
      <span>
        <FormattedMessage defaultMessage="Whisper to …" />
      </span>
    );
  }

  const hiddenFromMyself =
    member != null &&
    !member.channel.isMaster &&
    !whisperToUsernames.includes(member.user.username);
  const hiddenFromMyselfNote = hiddenFromMyself && (
    <span className="text-text-muted">
      <FormattedMessage defaultMessage="Not including yourself" />
    </span>
  );

  if (whisperToMembers.length === 0) {
    return (
      <div className="text-text-secondary pt-1 text-sm">
        <FormattedMessage defaultMessage="Whisper to the Master only" /> {whisperToAdd}{' '}
        {hiddenFromMyselfNote}
      </div>
    );
  }

  return (
    <div className="text-text-secondary pt-1 text-sm">
      <FormattedMessage defaultMessage="Whisper to the Master and" />{' '}
      <span className="space-x-1">
        {whisperToAdd}
        {whisperToMembers.map((member) => (
          <WhisperToItem
            inGame={inGame}
            key={member.user.id}
            member={member}
            characterName={resolveMemberCharacter(member.channel, characterById).name}
            remove={removeUsername(member.user.username)}
            myself={member.user.id === myId}
          />
        ))}
      </span>{' '}
      {hiddenFromMyselfNote}
    </div>
  );
};

export const WhisperToItem: FC<{
  member: MemberWithUser;
  characterName: string;
  inGame: boolean;
  remove: () => void;
  myself: boolean;
}> = ({ member, characterName, remove, inGame, myself }) => {
  const intl = useIntl();
  const { nickname } = member.user;
  let name;
  if (myself) {
    name = intl.formatMessage({ defaultMessage: 'Myself' });
  } else if (inGame && characterName !== '') {
    name = characterName;
  } else {
    name = nickname;
  }
  return (
    <ButtonInline className="hover:line-through" onClick={remove}>
      {name}
      <Icon icon={X} />
    </ButtonInline>
  );
};

export const WhisperToItemAdd: FC<{
  inGame: boolean;
  members: MemberWithUser[];
  characterById: ReadonlyMap<string, Character>;
  add: (username: string) => void;
  mediaUrls?: MediaUrls | null | undefined;
}> = ({ inGame, members, characterById, add, mediaUrls }) => {
  const [open, setOpen] = useState(false);
  const { refs, floatingStyles, context } = useFloating({
    placement: 'top-start',
    open,
    onOpenChange: setOpen,
    middleware: [offset({ mainAxis: -4 })],
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const click = useClick(context, {});
  const dismiss = useDismiss(context, {});
  const { getReferenceProps, getFloatingProps } = useInteractions([click, dismiss]);
  const handleAdd = useCallback(
    (username: string) => {
      setOpen(false);
      add(username);
    },
    [add],
  );

  return (
    <>
      <ButtonInline aria-pressed={open} ref={setReference} {...getReferenceProps()}>
        <Icon icon={Plus} />
      </ButtonInline>
      {open && (
        <FloatingPortal>
          <FloatingBox
            className=""
            ref={setFloating}
            style={floatingStyles}
            {...getFloatingProps()}
          >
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
          </FloatingBox>
        </FloatingPortal>
      )}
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
