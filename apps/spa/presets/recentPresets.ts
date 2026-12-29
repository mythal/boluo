import { lookupVariable, presetCallNames, type Presets } from '@boluo/interpreter';
import { createRecentIdsAtomFamily } from '../state/recent-ids';

export const recentPresetKeysAtomFamily = createRecentIdsAtomFamily('boluo:recent-presets');

/** In the order they are written. */
export const calledPresetKeys = (source: string, presets: Presets): string[] => [
  ...new Set(
    presetCallNames(source, { presets }).flatMap(
      (name) => lookupVariable(presets, name)?.name ?? [],
    ),
  ),
];
