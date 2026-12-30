import type { Character } from '@boluo/api';
import { isFirstMatch, matchNamed, shortestSelectingText } from '../names/match';
import type { ReadName } from '../names/nameUnits';
import { normalizeCharacterIdentifier } from './directory';

type MatchableCharacter = Pick<Character, 'name' | 'key' | 'aliases' | 'created'>;

const oldestFirst = (a: MatchableCharacter, b: MatchableCharacter): number =>
  Date.parse(a.created) - Date.parse(b.created);

export const matchCharacters = <T extends MatchableCharacter>(
  rawQuery: string,
  characters: readonly T[],
  readName: ReadName,
): T[] => matchNamed(rawQuery, characters, readName, oldestFirst);

export const isFirstCharacterMatch = <T extends MatchableCharacter>(
  character: T,
  rawQuery: string,
  characters: readonly T[],
  readName: ReadName,
): boolean => isFirstMatch(character, rawQuery, characters, readName, oldestFirst);

export const shortestAbbreviation = <T extends MatchableCharacter>(
  character: T,
  rawQuery: string,
  queryMatches: readonly T[],
  readName: ReadName,
  canBeTyped: (text: string) => boolean,
): string | null => {
  const query = normalizeCharacterIdentifier(rawQuery);
  return shortestSelectingText(
    character,
    rawQuery,
    readName,
    (text) =>
      (text === query || canBeTyped(text)) &&
      isFirstCharacterMatch(character, text, queryMatches, readName),
  );
};
