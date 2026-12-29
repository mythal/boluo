import { atom, type Atom } from 'jotai';
import { selectAtom } from 'jotai/utils';
import type { SpeakerCountersState } from '../counters/types';
import { loadedEntries } from '../entries/scope-entries';
import { type CallablePresets, readCallablePresets } from '../presets/lookup';
import type { SpacePresetsState } from '../presets/types';

export const createCallablePresetsAtom = (
  speakerCountersAtom: Atom<SpeakerCountersState>,
  spacePresetsAtom: Atom<SpacePresetsState>,
): Atom<CallablePresets> => {
  // Avoids reading the presets again whenever a refresh starts or ends.
  const characterEntriesAtom = selectAtom(speakerCountersAtom, loadedEntries);
  const spaceEntriesAtom = selectAtom(spacePresetsAtom, loadedEntries);
  const isIncompleteAtom = atom((get) =>
    [get(speakerCountersAtom), get(spacePresetsAtom)].some(
      ({ type }) => type === 'Loading' || type === 'Error',
    ),
  );
  return atom((get) => ({
    ...readCallablePresets(get(characterEntriesAtom), get(spaceEntriesAtom)),
    isIncomplete: get(isIncompleteAtom),
  }));
};
