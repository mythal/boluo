import type { Message } from '@boluo/api';
import type { IntlShape } from 'react-intl';
import { shownText } from './shown-text';

/** The server looks for each word on its own. */
export const searchTokens = (keyword: string): string[] =>
  keyword.split(/\s+/).filter((token) => token !== '');

const includesToken = (text: string, token: string): boolean =>
  text.toLowerCase().includes(token.toLowerCase());

export const searchResultText = (
  intl: IntlShape,
  message: Pick<Message, 'text' | 'entities' | 'seed' | 'name'>,
  keyword: string,
): string => {
  const shown = shownText(intl, message);
  const isExplained = searchTokens(keyword).every(
    (token) => includesToken(shown, token) || includesToken(message.name, token),
  );
  return isExplained ? shown : message.text;
};
