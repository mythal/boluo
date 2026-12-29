import { type FC, type FormEvent, useId, useMemo } from 'react';
import { useAtomValue, useSetAtom, useStore } from 'jotai';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { FormattedMessage } from 'react-intl';
import { TemporaryNameSection } from './TemporaryNameSection';
import { chatAtom } from '../../state/chat.atoms';
import { type MemberWithUser } from '@boluo/api';
import { QuickSwitchToggle } from './QuickSwitchToggle';
import { CharacterPicker } from './CharacterPicker';
import { usePortrayableCharacters } from '../../hooks/usePortrayableCharacters';
import {
  recentCharacterIdsAtomFamily,
  selectRecentCharacters,
} from '../../characters/recentCharacters';
import { resolveReferencedCharacter } from '../../characters/resolveSpeaker';
import { collectTemporaryNameHistory } from './temporaryNameHistory';

interface Props {
  member: MemberWithUser;
  dismiss: () => void;
  onViewAllCharacters: () => void;
}

const RECENT_CHARACTER_LIMIT = 5;

export const NameEditContent: FC<Props> = ({ member, dismiss, onViewAllCharacters }) => {
  const { inGameAtom, composeAtom, asTargetAtom } = useChannelAtoms();
  const dispatch = useSetAtom(composeAtom);
  const inGame = useAtomValue(inGameAtom);
  const baseId = useId();
  const store = useStore();
  const myId = member.user.id;
  const spaceId = member.space.spaceId;
  const channelId = member.channel.channelId;
  const recentCharacterIdsAtom = recentCharacterIdsAtomFamily({ spaceId, userId: myId });
  const recentCharacterIds = useMemo(
    () => store.get(recentCharacterIdsAtom),
    [recentCharacterIdsAtom, store],
  );
  const defaultTemporaryName =
    member.channel.characterId == null ? member.channel.characterName : '';
  const {
    characters,
    error: charactersError,
    isLoading: charactersLoading,
    activeCharacters,
    resolve: resolveCharacter,
  } = usePortrayableCharacters(spaceId);
  const asTarget = useAtomValue(asTargetAtom);
  const selectedCharacterId = resolveReferencedCharacter(asTarget, resolveCharacter)?.id ?? null;
  const recentCharacters = useMemo(
    () =>
      activeCharacters == null
        ? undefined
        : selectRecentCharacters(
            activeCharacters,
            myId,
            recentCharacterIds,
            RECENT_CHARACTER_LIMIT,
            [member.channel.characterId, selectedCharacterId],
          ),
    [activeCharacters, member.channel.characterId, myId, recentCharacterIds, selectedCharacterId],
  );
  const characterNames = useMemo(
    () => new Set(activeCharacters?.map((character) => character.name) ?? []),
    [activeCharacters],
  );
  const nameHistory = useMemo(
    // In this case, we don't need to use `useAtom` hooks.
    () =>
      collectTemporaryNameHistory(
        store.get(chatAtom),
        channelId,
        myId,
        defaultTemporaryName,
        characterNames,
      ),
    [characterNames, channelId, defaultTemporaryName, myId, store],
  );
  const id = {
    inCharacter: baseId + 'in-character',
    outOfCharacter: baseId + 'out-of-character',
  };
  const switchToInGame = () => {
    dispatch({ type: 'setInGame', payload: { inGame: true } });
  };
  const switchToOutOfGame = () => {
    dispatch({ type: 'setInGame', payload: { inGame: false } });
  };
  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const compose = store.get(composeAtom);
    const len = compose.source.length;
    dispatch({ type: 'setRange', payload: { range: [len, len] } });
    dispatch({ type: 'focus', payload: {} });
    dismiss();
  };
  return (
    <form
      onSubmit={handleSubmit}
      className="grid w-60 grid-cols-[auto_minmax(0,1fr)] gap-x-1.5 gap-y-2"
    >
      <div>
        <input
          id={id.inCharacter}
          checked={inGame}
          type="radio"
          onChange={(e) => {
            if (e.target.checked) {
              switchToInGame();
            }
          }}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <label htmlFor={id.inCharacter} className="block cursor-pointer font-medium select-none">
          <FormattedMessage defaultMessage="In Character" />
        </label>
        <CharacterPicker
          member={member}
          characters={recentCharacters}
          suggestionCharacters={characters}
          resolveCharacter={resolveCharacter}
          error={charactersError}
          isLoading={charactersLoading}
          onViewAll={onViewAllCharacters}
          collapsedSideAction={<QuickSwitchToggle />}
        />
        <TemporaryNameSection
          defaultTemporaryName={defaultTemporaryName}
          nameHistory={nameHistory}
        />
      </div>

      <div>
        <input
          id={id.outOfCharacter}
          checked={!inGame}
          type="radio"
          onChange={(e) => {
            if (e.target.checked) {
              switchToOutOfGame();
            }
          }}
        />
      </div>
      <label className="block cursor-pointer select-none" htmlFor={id.outOfCharacter}>
        <div>
          <FormattedMessage defaultMessage="Out of Character" />
          <span className="text-text-secondary ml-1">({member.user.nickname})</span>
        </div>
      </label>
    </form>
  );
};
