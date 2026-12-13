import type { ApiError, Character } from '@boluo/api';
import { get } from '@boluo/api-browser';
import { unwrap } from '@boluo/utils/result';
import useSWR, { type SWRConfiguration, type SWRResponse } from 'swr';

export const useQueryCharacter = (
  spaceId: string | null | undefined,
  characterId: string | null | undefined,
  config?: SWRConfiguration<Character, ApiError>,
): SWRResponse<Character, ApiError> => {
  const key =
    spaceId && characterId ? (['/characters/query', spaceId, characterId] as const) : null;
  return useSWR<Character, ApiError, typeof key>(
    key,
    ([, currentSpaceId, currentCharacterId]) =>
      get('/characters/query', { spaceId: currentSpaceId, characterId: currentCharacterId }).then(
        unwrap,
      ),
    config,
  );
};
