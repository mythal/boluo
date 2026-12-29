import type { ApiError, Character, MemberWithUser } from '@boluo/api';
import { getCachedChannelMembers } from '@boluo/hooks/useQueryChannelMembers';
import { classifyLightOrDark } from '@boluo/theme';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { neverMind } from '@boluo/utils/function';
import { useAtomValue, useSetAtom } from 'jotai';
import { Fragment, type FC, type ReactNode, useLayoutEffect, useMemo, useRef } from 'react';
import { FormattedMessage } from 'react-intl';
import { useSWRConfig } from 'swr';
import { resolveCharacterDisplayColor } from '../../characters/color';
import { getAsTargetText } from '../../characters/directory';
import { createQuickCharacter } from '../../characters/quickCreate';
import {
  type CharacterResolution,
  resolveReferencedCharacter,
} from '../../characters/resolveSpeaker';
import { useChannelCharacterName } from '../../hooks/useChannelCharacter';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { useSetDefaultCharacter } from '../../hooks/useSetDefaultCharacter';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { shouldAutoSetCreatedCharacterAsDefault } from '../../characters/channelDefaultCharacter';
import { CharacterSelectorItem } from './CharacterSelectorItem';
import { InlineCharacterCreate } from './InlineCharacterCreate';

interface Props {
  member: MemberWithUser;
  characters: Character[] | undefined;
  suggestionCharacters?: Character[];
  resolveCharacter: (identifier: string) => CharacterResolution;
  error: ApiError | undefined;
  isLoading: boolean;
  variant?: 'recent' | 'all';
  onViewAll?: () => void;
  collapsedSideAction?: ReactNode;
}

export const CharacterPicker: FC<Props> = ({
  member,
  characters,
  suggestionCharacters = characters,
  resolveCharacter,
  error,
  isLoading,
  variant = 'recent',
  onViewAll,
  collapsedSideAction,
}) => {
  const spaceId = member.space.spaceId;
  const channelId = member.channel.channelId;
  const userId = member.user.id;
  const lightOrDark = classifyLightOrDark(useResolvedTheme());
  const { cache, mutate } = useSWRConfig();
  const { composeAtom, asTargetAtom } = useChannelAtoms();
  const asTarget = useAtomValue(asTargetAtom);
  const dispatch = useSetAtom(composeAtom);
  const {
    setDefaultAndSpeakAs,
    isSettingDefault,
    error: setDefaultError,
    reset: resetSetDefault,
  } = useSetDefaultCharacter(channelId);
  const latestMemberRef = useRef(member);
  const isSettingDefaultRef = useRef(isSettingDefault);
  useLayoutEffect(() => {
    latestMemberRef.current = member;
    isSettingDefaultRef.current = isSettingDefault;
  }, [isSettingDefault, member]);

  const getLatestMember = (): MemberWithUser => {
    const cached = getCachedChannelMembers(cache, channelId);
    return cached?.members.find((item) => item.user.id === userId) ?? latestMemberRef.current;
  };
  const temporaryTargetName = asTarget?.type === 'TemporaryName' ? asTarget.name.trim() : '';
  const defaultCharacterName = useChannelCharacterName(member);
  const legacyDefaultName =
    member.channel.characterId == null ? member.channel.characterName.trim() : '';
  const suggestedName =
    temporaryTargetName ||
    (suggestionCharacters?.some((character) => character.name === legacyDefaultName)
      ? ''
      : legacyDefaultName);
  const selectedReference = resolveReferencedCharacter(asTarget, resolveCharacter);
  const selectedCharacterId =
    selectedReference?.id ??
    (asTarget == null || asTarget.type === 'DefaultCharacter' ? member.channel.characterId : null);
  const canSetSelectedAsDefault =
    selectedReference != null &&
    selectedReference.archivedAt == null &&
    selectedReference.id !== member.channel.characterId;
  const charactersWithDefaultFirst = useMemo(() => {
    if (characters == null || member.channel.characterId == null) return characters;
    const defaultIndex = characters.findIndex(
      (character) => character.id === member.channel.characterId,
    );
    if (defaultIndex <= 0) return characters;
    const reordered = [...characters];
    const [defaultCharacter] = reordered.splice(defaultIndex, 1);
    if (defaultCharacter != null) reordered.unshift(defaultCharacter);
    return reordered;
  }, [characters, member.channel.characterId]);

  const selectCharacter = (character: Character) => {
    if (!isSettingDefaultRef.current) resetSetDefault();
    dispatch({
      type: 'setAsTargetText',
      payload: {
        text: getAsTargetText(character, getLatestMember().channel.characterId),
        setInGame: true,
      },
    });
  };

  const handleSetSelectedAsDefault = () => {
    if (!canSetSelectedAsDefault) return;
    void setDefaultAndSpeakAs(selectedReference).catch(neverMind);
  };

  const createCharacter = async (name: string) => {
    const character = await createQuickCharacter(spaceId, name, mutate);
    if (
      !isSettingDefaultRef.current &&
      shouldAutoSetCreatedCharacterAsDefault(getLatestMember().channel, name)
    ) {
      try {
        await setDefaultAndSpeakAs(character);
        return;
      } catch {
        // Fall back to selecting the new character for the current message.
      }
    }
    selectCharacter(character);
  };

  const isEmpty = !isLoading && !error && characters?.length === 0;
  const hasAnyCharacters = (suggestionCharacters?.length ?? 0) > 0;
  const showDefaultActionRow =
    canSetSelectedAsDefault ||
    (charactersWithDefaultFirst?.some(
      (character) => character.id !== member.channel.characterId && character.archivedAt == null,
    ) ??
      false);

  return (
    <div className="space-y-2">
      {variant === 'recent' && hasAnyCharacters && (
        <div className="flex items-center justify-between gap-2">
          <div className="text-text-secondary text-xs">
            <FormattedMessage defaultMessage="Available characters" />
          </div>
          {onViewAll && (
            <ButtonInline onClick={onViewAll} className="text-xs">
              <FormattedMessage defaultMessage="View all" />
            </ButtonInline>
          )}
        </div>
      )}
      {isLoading && <div className="text-text-muted text-sm">…</div>}
      {error && (
        <div className="text-state-warning-text text-xs">
          <FormattedMessage defaultMessage="Characters could not be loaded." />
        </div>
      )}
      {isEmpty && variant === 'all' && (
        <div className="text-text-muted text-sm">
          <FormattedMessage defaultMessage="No characters yet." />
        </div>
      )}
      {charactersWithDefaultFirst && charactersWithDefaultFirst.length > 0 && (
        <div className="space-y-1">
          {charactersWithDefaultFirst.map((character) => {
            const isDefault = character.id === member.channel.characterId;
            return (
              <Fragment key={character.id}>
                <CharacterSelectorItem
                  character={character}
                  displayColor={resolveCharacterDisplayColor(character, lightOrDark)}
                  current={selectedCharacterId === character.id}
                  isDefault={isDefault}
                  onSelect={selectCharacter}
                />
                {isDefault && charactersWithDefaultFirst.length > 1 && (
                  <div className="border-border-default border-t" />
                )}
              </Fragment>
            );
          })}
        </div>
      )}
      {showDefaultActionRow && (
        <div className="text-text-muted flex h-6 items-center justify-end gap-1 text-xs">
          {canSetSelectedAsDefault ? (
            <>
              <span className="min-w-0 truncate text-right" title={selectedReference.name}>
                <FormattedMessage
                  defaultMessage="As character “{name}”"
                  values={{ name: selectedReference.name }}
                />
              </span>
              <ButtonInline
                disabled={isSettingDefault}
                onClick={handleSetSelectedAsDefault}
                className="shrink-0 text-xs"
              >
                <FormattedMessage defaultMessage="Set Default" />
              </ButtonInline>
              {setDefaultError && (
                <span className="text-state-danger-text">{setDefaultError.code}</span>
              )}
            </>
          ) : defaultCharacterName ? (
            <span className="min-w-0 truncate" title={defaultCharacterName}>
              <FormattedMessage
                defaultMessage="Default character: {name}"
                values={{ name: defaultCharacterName }}
              />
            </span>
          ) : (
            <FormattedMessage defaultMessage="No default character" />
          )}
        </div>
      )}
      {!isLoading && (
        <InlineCharacterCreate
          suggestedName={suggestedName}
          collapsedSideAction={collapsedSideAction}
          defaultExpanded={variant === 'recent' && isEmpty}
          hint={
            variant === 'recent' && isEmpty ? (
              <FormattedMessage defaultMessage="Create a character to use portraits, colors, and stats." />
            ) : undefined
          }
          onCreate={createCharacter}
        />
      )}
    </div>
  );
};
