import type { Named, ReadingUnit, ReadName } from './nameUnits';
import { normalizeName } from './normalize';

const MAX_QUERY_LENGTH = 24;

const removeSyllableSeparators = (query: string): string => query.replace(/['’\s]/g, '');

const matchesUnits = (
  units: readonly ReadingUnit[],
  query: string,
  withPinyin: boolean,
): boolean => {
  const failed = new Set<string>();
  const matchesFrom = (index: number, typed: number): boolean => {
    if (typed === query.length) return true;
    const unit = units[index];
    const state = `${index} ${typed}`;
    if (unit == null || failed.has(state)) return false;
    const matchesReading = (reading: string): boolean => {
      for (let length = 1; length <= reading.length && typed + length <= query.length; length++) {
        if (reading[length - 1] !== query[typed + length - 1]) return false;
        if (matchesFrom(index + 1, typed + length)) return true;
      }
      return false;
    };
    const isMatch =
      (unit.isOptional && matchesFrom(index + 1, typed)) ||
      unit.spellings.some(matchesReading) ||
      (withPinyin && unit.pinyin.some(matchesReading));
    if (!isMatch) failed.add(state);
    return isMatch;
  };
  return units.some((unit, index) => unit.startsWord && matchesFrom(index, 0));
};

const writtenForms = ({ name, key, aliases }: Named): string[] =>
  [name, key, ...aliases].map(normalizeName);

export const isSpelledOut = (named: Named, query: string): boolean =>
  writtenForms(named).includes(normalizeName(query));

const MatchRank = { Key: 0, Exact: 1, Spelling: 2, Pinyin: 3 } as const;
type MatchRank = (typeof MatchRank)[keyof typeof MatchRank];

const rankMatch = (named: Named, query: string, readName: ReadName): MatchRank | null => {
  if (normalizeName(named.key) === query) return MatchRank.Key;
  const written = writtenForms(named);
  if (written.includes(query)) return MatchRank.Exact;
  if (written.some((text) => text.startsWith(query))) return MatchRank.Spelling;
  const syllables = removeSyllableSeparators(query);
  if (syllables === '') return null;
  const names = [named.name, named.key, ...named.aliases].map(readName);
  const matches = (withPinyin: boolean) =>
    names.some((units) => matchesUnits(units, syllables, withPinyin));
  if (!matches(true)) return null;
  return matches(false) ? MatchRank.Spelling : MatchRank.Pinyin;
};

export const matchNamed = <T extends Named>(
  rawQuery: string,
  items: readonly T[],
  readName: ReadName,
  compareSameRank: (a: T, b: T) => number = () => 0,
): T[] => {
  const query = normalizeName(rawQuery);
  if (query === '' || query.length > MAX_QUERY_LENGTH) return [];
  return items
    .flatMap((item) => {
      const rank = rankMatch(item, query, readName);
      return rank == null ? [] : [{ item, rank }];
    })
    .sort((a, b) => a.rank - b.rank || compareSameRank(a.item, b.item))
    .map(({ item }) => item);
};

/** Whether `matchNamed` lists the item first. Much faster, as it stops at the first better match. */
export const isFirstMatch = <T extends Named>(
  item: T,
  rawQuery: string,
  items: readonly T[],
  readName: ReadName,
  compareSameRank: (a: T, b: T) => number = () => 0,
): boolean => {
  const query = normalizeName(rawQuery);
  if (query === '' || query.length > MAX_QUERY_LENGTH) return false;
  const itemIndex = items.indexOf(item);
  const rank = itemIndex === -1 ? null : rankMatch(item, query, readName);
  if (rank == null) return false;
  return items.every((other, index) => {
    if (index === itemIndex) return true;
    const otherRank = rankMatch(other, query, readName);
    if (otherRank == null) return true;
    const order = otherRank - rank || compareSameRank(other, item) || index - itemIndex;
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
    next: number;
    untypedReading: string;
  }
  const maxLength = query.length + MAX_EXTRA_KEYS;
  const startUnit = (text: string, index: number): Typed[] => {
    const unit = units[index];
    if (unit == null) return [];
    const typed = [...unit.pinyin, ...unit.spellings]
      .filter((reading) => reading !== '' && isTypedInSameScript(reading))
      .map((reading) => ({
        text: text + reading[0]!,
        next: index + 1,
        untypedReading: reading.slice(1),
      }));
    return unit.isOptional ? [...typed, ...startUnit(text, index + 1)] : typed;
  };
  const seen = new Set<string>();
  const yielded = new Set<string>();
  let typed = units.flatMap((unit, index) => (unit.startsWord ? startUnit('', index) : []));
  while (typed.length > 0) {
    const longer: Typed[] = [];
    for (const { text, next, untypedReading } of typed) {
      const state = `${text} ${next} ${untypedReading}`;
      if (seen.has(state) || !(text.startsWith(query) || query.startsWith(text))) continue;
      seen.add(state);
      if (text.length >= query.length && !yielded.has(text)) {
        yielded.add(text);
        yield text;
      }
      if (text.length === maxLength) continue;
      longer.push(...startUnit(text, next));
      if (untypedReading !== '') {
        longer.push({
          text: text + untypedReading[0]!,
          next,
          untypedReading: untypedReading.slice(1),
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
  const isAscii = (text: string) => /^[\x20-\x7e]*$/.test(text);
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
