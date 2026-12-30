import type { HanMatching } from '@boluo/settings';
import { useAtomValue, useStore } from 'jotai';
import { useEffect } from 'react';
import { recordWarn } from '../error';
import type { ReadName } from '../names/nameUnits';
import { nameReaderAtom } from '../state/name-reader';
import { useHanMatching } from './useHanMatching';

const loadReadName = async (hanMatching: HanMatching): Promise<ReadName> => {
  if (hanMatching === 'off') return (await import('../names/kanaReading')).readKanaName;
  if (hanMatching === 'japanese') {
    return (await import('../names/japaneseReading')).readNameInJapanese;
  }
  const { createReadNameInDoublePinyin, readName } = await import('../names/reading');
  return hanMatching === 'pinyin' ? readName : createReadNameInDoublePinyin(hanMatching);
};

export const useLoadReadings = (isNeeded: boolean): void => {
  const store = useStore();
  const hanMatching = useHanMatching();
  const isLoaded = useAtomValue(nameReaderAtom).hanMatching === hanMatching;
  const shouldLoad = isNeeded && !isLoaded;
  useEffect(() => {
    if (!shouldLoad) return;
    let isOutdated = false;
    loadReadName(hanMatching).then(
      (readName) => {
        if (!isOutdated) store.set(nameReaderAtom, { readName, hanMatching });
      },
      (error: unknown) => recordWarn('Failed to load the readings of names', { error }),
    );
    return () => {
      isOutdated = true;
    };
  }, [hanMatching, shouldLoad, store]);
};
