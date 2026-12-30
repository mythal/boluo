import 'server-only';
import { type IntlMessages, pickMessages } from '@boluo/locale';
import { loadMessages } from '@boluo/locale/dynamic';
import type { Locale } from '@boluo/types';
import siteMessages from '../generated/messages.json';

// Messages passed to client components are embedded in every page.
export const loadSiteMessages = async (locale: Locale): Promise<IntlMessages> =>
  pickMessages(await loadMessages(locale), siteMessages);
