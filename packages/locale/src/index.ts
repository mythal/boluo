import { type IntlConfig, IntlErrorCode, type OnErrorFn } from '@formatjs/intl';
import type { Locale } from '@boluo/types';

export type IntlMessages = IntlConfig['messages'];
export const LOCALES: Locale[] = ['en', 'ja', 'zh-CN', 'zh-TW'] as const;
export const defaultLocale = 'en';

export const isLocale = (value: string): value is Locale =>
  (LOCALES as readonly string[]).includes(value);

export const narrowLocale = (locale: string): Locale | null => {
  let withLikelyScript: Intl.Locale;
  try {
    withLikelyScript = new Intl.Locale(locale).maximize();
  } catch {
    return null;
  }
  switch (withLikelyScript.language) {
    case 'zh':
      return withLikelyScript.script === 'Hant' ? 'zh-TW' : 'zh-CN';
    case 'ja':
      return 'ja';
    case 'en':
      return 'en';
    default:
      return null;
  }
};

export const toLocale = (data: unknown): Locale => {
  if (typeof data !== 'string') {
    return defaultLocale;
  }
  return narrowLocale(data.trim()) ?? defaultLocale;
};

export const pickMessages = (
  messages: IntlMessages,
  appMessages: Record<string, string>,
): NonNullable<IntlMessages> =>
  Object.fromEntries(
    Object.entries(messages ?? {}).filter(([id]) => Object.hasOwn(appMessages, id)),
  );

export const onIntlError: OnErrorFn = (e) => {
  if (e.code === IntlErrorCode.MISSING_TRANSLATION) {
    if (typeof window === 'undefined' /* SSR */) {
      // do noting
    } else {
      console.debug('Missing Translation: ', e.message);
    }
  } else {
    console.error(e);
  }
};
