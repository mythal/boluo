import { useAtomValue } from 'jotai';
import { useMemo } from 'react';
import { needsReadings } from '../names/nameUnits';
import { quickSwitchEnabledAtom } from '../state/name-help';
import { useChannelAtoms } from './useChannelAtoms';
import { useLoadReadings } from './useLoadReadings';
import { useMember } from './useMember';
import { usePortrayableCharacters } from './usePortrayableCharacters';

export const useLoadCharacterReader = (): void => {
  const { activeCharacters } = usePortrayableCharacters(useMember()?.space.spaceId);
  const isEnabled = useAtomValue(quickSwitchEnabledAtom);
  const isFocused = useAtomValue(useChannelAtoms().composeFocusedAtom);
  const isUseful = useMemo(
    () => activeCharacters?.some(needsReadings) ?? false,
    [activeCharacters],
  );
  useLoadReadings(isEnabled && isFocused && isUseful);
};
