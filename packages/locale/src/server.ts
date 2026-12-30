import { cache } from 'react';
import { createIntl, type IntlShape } from 'react-intl/server';
import type { Locale } from '@boluo/types';
import { onIntlError, toLocale } from '.';
import { loadMessages } from './dynamic';

const getLocaleIntl = cache(async (locale: Locale): Promise<IntlShape> => {
  const messages = await loadMessages(locale);
  return createIntl({ locale, messages, onError: onIntlError });
});

export const getIntl = ({ lang }: { lang: string }): Promise<IntlShape> =>
  getLocaleIntl(toLocale(lang));
