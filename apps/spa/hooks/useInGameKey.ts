import { useMutateSettings } from '@boluo/hooks/useMutateSettings';
import type { InGameKey } from '@boluo/settings';
import { neverMind } from '@boluo/utils/function';
import { DEFAULT_IN_GAME_KEY } from '../in-game-key';
import { useSettings } from './useSettings';

export const useInGameKey = (): InGameKey => useSettings().inGameKey ?? DEFAULT_IN_GAME_KEY;

export const useSetInGameKey = () => {
  const { trigger: updateSettings } = useMutateSettings();
  return (inGameKey: InGameKey) => {
    void updateSettings(
      { inGameKey },
      { optimisticData: (current) => ({ ...current, inGameKey }) },
    ).catch(neverMind);
  };
};
