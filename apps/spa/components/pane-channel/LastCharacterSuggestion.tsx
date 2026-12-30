import type { MemberWithUser } from '@boluo/api';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { neverMind } from '@boluo/utils/function';
import { useAtomValue, useSetAtom } from 'jotai';
import type { FC, ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { useMember } from '../../hooks/useMember';
import { useSetDefaultCharacter } from '../../hooks/useSetDefaultCharacter';

interface Props {
  fallback: ReactNode;
}

export const LastCharacterSuggestion: FC<Props> = ({ fallback }) => {
  const member = useMember();
  if (member == null || member.channel.characterId != null) return fallback;
  return <Suggestion member={member} fallback={fallback} />;
};

const Suggestion: FC<Props & { member: MemberWithUser }> = ({ member, fallback }) => {
  const { composeAtom, lastSpokenCharacterAtom } = useChannelAtoms();
  const character = useAtomValue(lastSpokenCharacterAtom);
  const dispatch = useSetAtom(composeAtom);
  const { setDefaultAndSpeakAs, isSettingDefault, error } = useSetDefaultCharacter(
    member.channel.channelId,
  );
  if (character == null) return fallback;
  const accept = async () => {
    await setDefaultAndSpeakAs(character);
    dispatch({ type: 'focus', payload: {} });
  };
  return (
    <div className="flex max-w-72 flex-wrap items-center gap-x-2 gap-y-1">
      <span>
        <FormattedMessage
          defaultMessage="You have no character in this channel yet. Speak as “{name}”?"
          values={{ name: character.name }}
        />
      </span>
      <ButtonInline
        className="shrink-0"
        disabled={isSettingDefault}
        onClick={() => void accept().catch(neverMind)}
      >
        <FormattedMessage defaultMessage="Set Default" />
      </ButtonInline>
      {error && <span className="text-state-danger-text">{error.code}</span>}
    </div>
  );
};
