import { useLocale } from '@boluo/hooks/useLocale';
import { useAtomValue, useStore } from 'jotai';
import { useEffect } from 'react';
import { recordWarn } from '../error';
import type { ReadName } from '../names/nameUnits';
import { type NameDictionary, nameReaderAtom } from '../state/name-reader';

const loadDictionary = async (dictionary: NameDictionary): Promise<ReadName> =>
  dictionary === 'Kana'
    ? (await import('../names/kanaReading')).readKanaName
    : (await import('../names/reading')).readName;

export const useLoadReadings = (isNeeded: boolean): void => {
  const store = useStore();
  const [locale] = useLocale();
  // Pinyin is of no use to Japanese readers, and would only add unexpected matches.
  const dictionary: NameDictionary = locale === 'ja' ? 'Kana' : 'KanaAndPinyin';
  const isLoaded = useAtomValue(nameReaderAtom).dictionary === dictionary;
  const shouldLoad = isNeeded && !isLoaded;
  useEffect(() => {
    if (!shouldLoad) return;
    loadDictionary(dictionary).then(
      (readName) => store.set(nameReaderAtom, { readName, dictionary }),
      (error: unknown) => recordWarn('Failed to load the readings of names', { error }),
    );
  }, [dictionary, shouldLoad, store]);
};
