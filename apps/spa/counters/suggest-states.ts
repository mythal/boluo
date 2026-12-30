import type { ComposeIssue } from '../state/compose-issues';
import { readCounterPayload, COUNTER_COMPONENT_TYPE } from '@boluo/components/counter';
import {
  formatVariableReference,
  normalizeVariableLookupKey,
  parseModifiers,
} from '@boluo/interpreter';
import { escapeRegExp } from '@boluo/utils/string';
import { sortEntries } from '../entries/metadata';
import type { ScopeEntry } from '../entries/scope-entries';

export const unknownStateName = (issue: ComposeIssue): string | null => {
  switch (issue.type) {
    case 'UnknownCounter':
    case 'UnknownShownCounter':
    case 'NewCounterNamedLikeDisplayName':
      return issue.counterName;
    case 'MissingPresetState':
      // Without a parameter, the preset itself asks for the state.
      return issue.parameter === null ? null : issue.state;
    default:
      return null;
  }
};

export const stateKeysByDisplayName = (name: string, entries: readonly ScopeEntry[]): string[] => {
  const lookupKey = normalizeVariableLookupKey(name);
  return sortEntries(entries)
    .filter(
      ({ displayName, components }) =>
        normalizeVariableLookupKey(displayName) === lookupKey &&
        readCounterPayload(components[COUNTER_COMPONENT_TYPE]) != null,
    )
    .map(({ key }) => key);
};

const formatStateReference = (key: string): string =>
  /\p{N}/u.test(key) ? `$[${key}]` : formatVariableReference(key);

export const replaceFirstStateName = (source: string, name: string, key: string): string | null => {
  const escaped = escapeRegExp(name);
  // Captures the text before the name because older Safari does not support lookbehind.
  const before = String.raw`(^|[^\p{L}\p{M}_]|[.。][a-z]+)`;
  const bracketed = String.raw`\$\[\s*${escaped}\s*\]`;
  const quoted = String.raw`['‘’]\s*${escaped}\s*['‘’]`;
  const continuesName = String.raw`[\p{L}\p{M}_]|\p{N}+\s*[\]'‘’]`;
  const pattern = new RegExp(
    `${before}(?:${bracketed}|${quoted}|${escaped})(?!${continuesName})`,
    'iu',
  );
  const modifiersEnd = parseModifiers(source).text.length;
  const match = pattern.exec(source.slice(modifiersEnd));
  if (match == null) return null;
  const start = modifiersEnd + match.index + match[1]!.length;
  const end = modifiersEnd + match.index + match[0].length;
  const reference = formatStateReference(key);
  const rest = source.slice(end);
  const needsEqualsSign = reference.endsWith(']') && /^\p{N}/u.test(rest);
  return source.slice(0, start) + reference + (needsEqualsSign ? '=' : '') + rest;
};
