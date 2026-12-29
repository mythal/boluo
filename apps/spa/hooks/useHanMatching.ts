import { useLocale } from '@boluo/hooks/useLocale';
import type { HanMatching } from '@boluo/settings';
import { useSettings } from './useSettings';

export const useHanMatching = (): HanMatching => {
  const [locale] = useLocale();
  // Pinyin is of no use to most Japanese readers, and would only add unexpected matches.
  return useSettings().hanMatching ?? (locale === 'ja' ? 'off' : 'pinyin');
};
