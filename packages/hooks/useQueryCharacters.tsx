import type { ApiError, Character } from '@boluo/api';
import { get } from '@boluo/api-browser';
import { unwrap } from '@boluo/utils/result';
import useSWR, { type SWRConfiguration, type SWRResponse } from 'swr';

const CHARACTERS_BY_SPACE_KEY = '/characters/by_space' as const;

export const charactersBySpaceKey = (
  spaceId: string,
  includeArchived = false,
  portrayableOnly = false,
) => [CHARACTERS_BY_SPACE_KEY, spaceId, includeArchived, portrayableOnly] as const;

export const matchesCharactersBySpace =
  (spaceId: string) =>
  (key: unknown): boolean =>
    Array.isArray(key) && key[0] === CHARACTERS_BY_SPACE_KEY && key[1] === spaceId;

export interface UseQueryCharactersProps {
  spaceId: string | undefined;
  includeArchived?: boolean;
  portrayableOnly?: boolean;
  config?: SWRConfiguration<Character[], ApiError>;
}

export const useQueryCharacters = ({
  spaceId,
  includeArchived = false,
  portrayableOnly = false,
  config,
}: UseQueryCharactersProps): SWRResponse<Character[], ApiError> => {
  const key = spaceId ? charactersBySpaceKey(spaceId, includeArchived, portrayableOnly) : null;
  return useSWR<Character[], ApiError, typeof key>(
    key,
    ([, id, archived, portrayable]) =>
      get(CHARACTERS_BY_SPACE_KEY, {
        spaceId: id,
        includeArchived: archived,
        portrayableOnly: portrayable,
      }).then(unwrap),
    config,
  );
};
