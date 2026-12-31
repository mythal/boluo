import { lookupVariable, presetCallNames, type Presets, type Variables } from '@boluo/interpreter';
import { createRecentIdsAtomFamily } from '../state/recent-ids';

export const recentPresetKeysAtomFamily = createRecentIdsAtomFamily('boluo:recent-presets');

/** In the order they are written. */
export const calledPresetKeys = (
  source: string,
  presets: Presets,
  variables?: Variables,
): string[] => [
  ...new Set(
    presetCallNames(source, { presets, variables }).flatMap(
      (name) => lookupVariable(presets, name)?.name ?? [],
    ),
  ),
];
