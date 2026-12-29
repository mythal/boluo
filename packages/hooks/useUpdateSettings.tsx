import type { Settings } from '@boluo/settings';
import { neverMind } from '@boluo/utils/function';
import { useCallback } from 'react';
import { useMutateSettings } from './useMutateSettings';

export const useUpdateSettings = () => {
  const { trigger, isMutating } = useMutateSettings();
  const updateSettings = useCallback(
    (patch: Partial<Settings>): void => {
      void trigger(patch, {
        optimisticData: (current) => ({ ...current, ...patch }),
      }).catch(neverMind);
    },
    [trigger],
  );
  return { updateSettings, isMutating };
};
