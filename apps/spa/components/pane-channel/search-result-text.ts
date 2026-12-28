import type { Message } from '@boluo/api';
import { messageToParsed, nodeToText, toSimpleText } from '@boluo/interpreter';
import type { IntlShape } from 'react-intl';
import { evaluateEntities, messageScripts } from '../../script-rolls/evaluate';

/** The server looks for each word on its own. */
export const searchTokens = (keyword: string): string[] =>
  keyword.split(/\s+/).filter((token) => token !== '');

const includesToken = (text: string, token: string): boolean =>
  text.toLowerCase().includes(token.toLowerCase());

const shownText = (
  intl: IntlShape,
  { text: source, entities: messageEntities, seed }: Pick<Message, 'text' | 'entities' | 'seed'>,
): string => {
  const { entities } = messageToParsed(source, messageEntities);
  return evaluateEntities(entities, seed)
    .map((entity) => {
      const typed = source.slice(entity.start, entity.start + entity.len);
      switch (entity.type) {
        case 'Code':
        case 'CodeBlock':
        case 'Strong':
        case 'Emphasis':
        case 'StrongEmphasis':
        case 'Link':
          return source.slice(entity.child.start, entity.child.start + entity.child.len);
        case 'EvaluatedExpr':
          // The result of a script would have to be loaded first.
          if (messageScripts([entity]).length > 0) return typed;
          return nodeToText(intl, entity.node) + (/\s+$/.exec(typed)?.[0] ?? '');
        case 'ComponentReport':
          // The values of a change would have to be loaded first.
          return entity.report.type === 'Snapshot' ? toSimpleText(intl, source, [entity]) : typed;
        default:
          return typed;
      }
    })
    .join('');
};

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
