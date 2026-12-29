import type { Named, ReadingUnit, ReadName } from './nameUnits';
import { normalizeName } from './normalize';

const MAX_QUERY_LENGTH = 24;

const removeSyllableSeparators = (query: string): string => query.replace(/['’\s]/g, '');

const isAscii = (text: string): boolean => /^[\x20-\x7e]*$/.test(text);

/** Fewer are found in the middle of too many names. */
const MIN_LETTERS_FOR_MIDDLE = 3;
const MIN_CHARACTERS_FOR_MIDDLE = 2;
const canStartInMiddle = (query: string): boolean =>
  query.length >= (isAscii(query) ? MIN_LETTERS_FOR_MIDDLE : MIN_CHARACTERS_FOR_MIDDLE);

type IsStart = (unit: ReadingUnit) => boolean;
const startsWord: IsStart = (unit) => unit.startsWord;
const isHan: IsStart = (unit) => unit.script === 'han';

const isInitial = (typed: string): boolean => typed.length === 1 || !/[aeiou]/.test(typed);

const isTypedUpToLongVowel = (typed: string, reading: string): boolean =>
  [...reading.slice(typed.length)].every((letter) => letter === 'ー' || letter === typed.at(-1));

const NO_MATCH = Infinity;

const countInitials = (unit: ReadingUnit, typed: string, reading: string): number => {
  if (unit.script === 'word' || typed === reading) return 0;
  if (unit.script === 'kana' && isTypedUpToLongVowel(typed, reading)) return 0;
  return unit.allowsInitialOnly && isInitial(typed) ? 1 : NO_MATCH;
};

const fewestInitials = (
  units: readonly ReadingUnit[],
  query: string,
  isStart: IsStart,
  withHanReadings: boolean,
): number => {
  const fewestByState = new Map<string, number>();
  const fewestFrom = (index: number, typed: number): number => {
    if (typed === query.length) return 0;
    const unit = units[index];
    if (unit == null) return NO_MATCH;
    const state = `${index} ${typed}`;
    const knownFewest = fewestByState.get(state);
    if (knownFewest != null) return knownFewest;
    let fewest = unit.isOptional ? fewestFrom(index + 1, typed) : NO_MATCH;
    const read = (reading: string) => {
      for (let length = 1; length <= reading.length && typed + length <= query.length; length++) {
        if (reading[length - 1] !== query[typed + length - 1]) return;
        const isStillTyping = typed + length === query.length;
        const initials = isStillTyping ? 0 : countInitials(unit, reading.slice(0, length), reading);
        if (initials < fewest)
          fewest = Math.min(fewest, initials + fewestFrom(index + 1, typed + length));
      }
    };
    unit.spellings.forEach(read);
    if (withHanReadings) unit.hanReadings.forEach(read);
    fewestByState.set(state, fewest);
    return fewest;
  };
  return Math.min(...units.map((unit, index) => (isStart(unit) ? fewestFrom(index, 0) : NO_MATCH)));
};

const writtenForms = ({ name, key, aliases }: Named): string[] =>
  [name, key, ...aliases].map(normalizeName);

export const isSpelledOut = (named: Named, query: string): boolean =>
  writtenForms(named).includes(normalizeName(query));

const MatchRank = { Key: 0, Exact: 1, Spelling: 2, HanReading: 3, MiddleOfWord: 4 } as const;
type MatchRank = (typeof MatchRank)[keyof typeof MatchRank];

interface Match {
  rank: MatchRank;
  initials: number;
}

const compareMatches = (a: Match, b: Match): number => a.rank - b.rank || a.initials - b.initials;

const findMatch = (named: Named, query: string, readName: ReadName): Match | null => {
  if (normalizeName(named.key) === query) return { rank: MatchRank.Key, initials: 0 };
  const written = writtenForms(named);
  if (written.includes(query)) return { rank: MatchRank.Exact, initials: 0 };
  if (written.some((text) => text.startsWith(query)))
    return { rank: MatchRank.Spelling, initials: 0 };
  const syllables = removeSyllableSeparators(query);
  if (syllables === '') return null;
  const names = [named.name, named.key, ...named.aliases].map(readName);
  const fewestIn = (isStart: IsStart, withHanReadings: boolean) =>
    Math.min(...names.map((units) => fewestInitials(units, syllables, isStart, withHanReadings)));
  const initials = fewestIn(startsWord, true);
  if (initials < NO_MATCH) {
    const spellingInitials = fewestIn(startsWord, false);
    return spellingInitials < NO_MATCH
      ? { rank: MatchRank.Spelling, initials: spellingInitials }
      : { rank: MatchRank.HanReading, initials };
  }
  if (!canStartInMiddle(syllables)) return null;
  const middleInitials = fewestIn(isHan, true);
  return middleInitials < NO_MATCH
    ? { rank: MatchRank.MiddleOfWord, initials: middleInitials }
    : null;
};

export const matchNamed = <T extends Named>(
  rawQuery: string,
  items: readonly T[],
  readName: ReadName,
  compareEqualMatches: (a: T, b: T) => number = () => 0,
): T[] => {
  const query = normalizeName(rawQuery);
  if (query === '' || query.length > MAX_QUERY_LENGTH) return [];
  return items
    .flatMap((item) => {
      const match = findMatch(item, query, readName);
      return match == null ? [] : [{ item, match }];
    })
    .sort((a, b) => compareMatches(a.match, b.match) || compareEqualMatches(a.item, b.item))
    .map(({ item }) => item);
};

/** Whether `matchNamed` lists the item first. Much faster, as it stops at the first better match. */
export const isFirstMatch = <T extends Named>(
  item: T,
  rawQuery: string,
  items: readonly T[],
  readName: ReadName,
  compareEqualMatches: (a: T, b: T) => number = () => 0,
): boolean => {
  const query = normalizeName(rawQuery);
  if (query === '' || query.length > MAX_QUERY_LENGTH) return false;
  const itemIndex = items.indexOf(item);
  const match = itemIndex === -1 ? null : findMatch(item, query, readName);
  if (match == null) return false;
  return items.every((other, index) => {
    if (index === itemIndex) return true;
    const otherMatch = findMatch(other, query, readName);
    if (otherMatch == null) return true;
    const order =
      compareMatches(otherMatch, match) || compareEqualMatches(other, item) || index - itemIndex;
    return order > 0;
  });
};

const MAX_EXTRA_KEYS = 4;

function* abbreviationsFromShortest(
  units: readonly ReadingUnit[],
  query: string,
  isTypedInSameScript: (reading: string) => boolean,
): Generator<string> {
  interface Typed {
    text: string;
    index: number;
    reading: string;
    typedLength: number;
  }
  const maxLength = query.length + MAX_EXTRA_KEYS;
  const startUnit = (text: string, index: number): Typed[] => {
    const unit = units[index];
    if (unit == null) return [];
    const typed = [...unit.hanReadings, ...unit.spellings]
      .filter((reading) => reading !== '' && isTypedInSameScript(reading))
      .map((reading) => ({
        text: text + reading[0]!,
        index,
        reading,
        typedLength: 1,
      }));
    return unit.isOptional ? [...typed, ...startUnit(text, index + 1)] : typed;
  };
  const seen = new Set<string>();
  const yielded = new Set<string>();
  const isStart: IsStart = (unit) => startsWord(unit) || (canStartInMiddle(query) && isHan(unit));
  let typed = units.flatMap((unit, index) => (isStart(unit) ? startUnit('', index) : []));
  while (typed.length > 0) {
    const longer: Typed[] = [];
    for (const current of typed) {
      const { text, index, reading, typedLength } = current;
      const state = `${text} ${index} ${typedLength} ${reading}`;
      if (seen.has(state) || !(text.startsWith(query) || query.startsWith(text))) continue;
      seen.add(state);
      if (text.length >= query.length && !yielded.has(text)) {
        yielded.add(text);
        yield text;
      }
      if (text.length === maxLength) continue;
      const isEnough =
        countInitials(units[index]!, reading.slice(0, typedLength), reading) < NO_MATCH;
      if (isEnough) longer.push(...startUnit(text, index + 1));
      if (typedLength < reading.length) {
        longer.push({
          ...current,
          text: text + reading[typedLength]!,
          typedLength: typedLength + 1,
        });
      }
    }
    typed = longer;
  }
}

function* longerPrefixesOf(text: string, query: string): Generator<string> {
  if (!text.startsWith(query)) return;
  const maxLength = Math.min(text.length, query.length + MAX_EXTRA_KEYS);
  for (let length = query.length + 1; length <= maxLength; length++) yield text.slice(0, length);
}

export const shortestSelectingText = (
  named: Named,
  rawQuery: string,
  readName: ReadName,
  selects: (text: string) => boolean,
): string | null => {
  const query = normalizeName(rawQuery);
  if (query !== '' && selects(query)) return query;
  const syllables = removeSyllableSeparators(query);
  const isTypedInSameScript = (reading: string) => isAscii(reading) === isAscii(query);
  const found: string[] = [];
  const addFirst = (texts: Iterable<string>) => {
    for (const text of texts) {
      if (!selects(text)) continue;
      found.push(text);
      return;
    }
  };
  for (const text of [named.name, named.key, ...named.aliases]) {
    addFirst(abbreviationsFromShortest(readName(text), syllables, isTypedInSameScript));
  }
  for (const text of writtenForms(named)) {
    addFirst([...longerPrefixesOf(text, query)].filter(isTypedInSameScript));
  }
  return found.sort((a, b) => a.length - b.length)[0] ?? null;
};

/** Nothing if the text can be read off the key, which is shown anyway. */
export const shortestHiddenText = (
  named: Named,
  rawQuery: string,
  readName: ReadName,
  selects: (text: string) => boolean,
): string | null => {
  const text = shortestSelectingText(named, rawQuery, readName, selects);
  return text != null && named.key.toLowerCase().startsWith(text) ? null : text;
};

export const splitTyped = (
  abbreviation: string,
  rawQuery: string,
): [typed: string, untyped: string] => {
  const query = normalizeName(rawQuery);
  const { length } = abbreviation.startsWith(query) ? query : removeSyllableSeparators(query);
  return [abbreviation.slice(0, length), abbreviation.slice(length)];
};
