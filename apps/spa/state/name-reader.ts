import type { HanMatching } from '@boluo/settings';
import { atom } from 'jotai';
import { type ReadName, readWrittenName } from '../names/nameUnits';

export const nameReaderAtom = atom<{ readName: ReadName; hanMatching: HanMatching | null }>({
  readName: readWrittenName,
  hanMatching: null,
});
