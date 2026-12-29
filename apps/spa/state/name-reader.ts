import { atom } from 'jotai';
import { type ReadName, readWrittenName } from '../names/nameUnits';

export type NameDictionary = 'Kana' | 'KanaAndPinyin';

export const nameReaderAtom = atom<{ readName: ReadName; dictionary: NameDictionary | null }>({
  readName: readWrittenName,
  dictionary: null,
});
