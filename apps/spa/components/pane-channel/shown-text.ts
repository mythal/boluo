import type { Message } from '@boluo/api';
import { messageToParsed, nodeToText, type ScriptNode, toSimpleText } from '@boluo/interpreter';
import { scriptCallText, scriptRollToText } from '@boluo/interpreter/script';
import { PENDING, type ScriptState } from '@boluo/ui/entities/script-outcome';
import type { IntlShape } from 'react-intl';
import { evaluateEntities, messageScripts } from '../../script-rolls/evaluate';
import { resolveEntities } from '../../script-rolls/state-changes';

export interface LoadedResults {
  readScript: (node: ScriptNode) => ScriptState;
  changes: string | null;
}

export const shownText = (
  intl: IntlShape,
  message: Pick<Message, 'text' | 'entities' | 'seed' | 'hasEntryEffects'>,
  loaded?: LoadedResults,
): string => {
  const { text: source, seed } = message;
  const { entities } = messageToParsed(source, message.entities);
  const scriptToText = (node: ScriptNode): string => {
    const state = loaded?.readScript(node) ?? PENDING;
    return state.type === 'Pending' ? scriptCallText(node) : scriptRollToText(intl, node, state);
  };
  const evaluated = loaded
    ? resolveEntities(entities, seed, loaded.readScript, Boolean(message.hasEntryEffects))
    : evaluateEntities(entities, seed);
  return evaluated
    .map((entity) => {
      const typed = source.slice(entity.start, entity.start + entity.len);
      switch (entity.type) {
        case 'Code':
        case 'CodeBlock':
        case 'Strong':
        case 'Emphasis':
        case 'StrongEmphasis':
        case 'Strike':
        case 'Link':
          return source.slice(entity.child.start, entity.child.start + entity.child.len);
        case 'Spoiler':
          return intl.formatMessage({ defaultMessage: '[Spoiler]' });
        case 'EvaluatedExpr':
          if (loaded === undefined && messageScripts([entity]).length > 0) return typed;
          return nodeToText(intl, entity.node, scriptToText) + (/\s+$/.exec(typed)?.[0] ?? '');
        case 'ComponentReport':
          if (entity.report.type === 'Snapshot') return toSimpleText(intl, source, [entity]);
          return loaded?.changes ?? typed;
        default:
          return typed;
      }
    })
    .join('');
};
