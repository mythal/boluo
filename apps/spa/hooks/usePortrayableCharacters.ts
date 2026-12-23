import { charactersBySpaceKey, useQueryCharacters } from '@boluo/hooks/useQueryCharacters';
import { get } from '@boluo/api-browser';
import { useCallback, useMemo } from 'react';
import {
  createCharacterDirectory,
  resolveCharacterIdentifier,
  suggestCharacters,
} from '../characters/directory';
import type { ApiError, Character } from '@boluo/api';
import type { CharacterResolution } from '../characters/resolveSpeaker';

const PORTRAYABLE_QUERY = { includeArchived: true, portrayableOnly: true } as const;

export const portrayableCharactersKey = (spaceId: string) =>
  charactersBySpaceKey(
    spaceId,
    PORTRAYABLE_QUERY.includeArchived,
    PORTRAYABLE_QUERY.portrayableOnly,
  );

export const fetchPortrayableCharacters = (spaceId: string) =>
  get('/characters/by_space', { spaceId, ...PORTRAYABLE_QUERY });

const resolveInDirectory = (
  identifier: string,
  directory: ReturnType<typeof createCharacterDirectory>,
): CharacterResolution => {
  const character = resolveCharacterIdentifier(identifier, directory);
  return character == null ? { status: 'NotFound' } : { status: 'Found', character };
};

export const createCharacterResolver = (
  characters: readonly Character[],
): ((identifier: string) => CharacterResolution) => {
  const directory = createCharacterDirectory(characters);
  return (identifier) => resolveInDirectory(identifier, directory);
};

export interface PortrayableCharacters {
  characters: Character[] | undefined;
  activeCharacters: Character[] | undefined;
  isLoading: boolean;
  error: ApiError | undefined;
  resolve: (identifier: string) => CharacterResolution;
  suggest: (name: string) => readonly Character[];
}

export const usePortrayableCharacters = (spaceId: string | undefined): PortrayableCharacters => {
  const query = useQueryCharacters({
    spaceId,
    ...PORTRAYABLE_QUERY,
  });
  const activeCharacters = useMemo(
    () => query.data?.filter((character) => character.archivedAt == null),
    [query.data],
  );
  const directory = useMemo(
    () => (query.data == null ? undefined : createCharacterDirectory(query.data)),
    [query.data],
  );
  const resolve = useCallback(
    (identifier: string): CharacterResolution => {
      if (directory == null) {
        return query.error == null ? { status: 'Loading' } : { status: 'Error' };
      }
      return resolveInDirectory(identifier, directory);
    },
    [directory, query.error],
  );
  const suggest = useCallback(
    (name: string) => (directory == null ? [] : suggestCharacters(name, directory)),
    [directory],
  );
  return {
    characters: query.data,
    activeCharacters,
    isLoading: query.isLoading,
    error: query.error,
    resolve,
    suggest,
  };
};
