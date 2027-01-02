import type { DocumentMetadata, Entity, Span } from '@boluo/api';

export type KeywordDocument = Pick<DocumentMetadata, 'id' | 'title' | 'kind'>;

export interface KeywordIndex {
  readonly documentsByKeyword: ReadonlyMap<string, readonly KeywordDocument[]>;
  /** From long to short. The key is the first UTF-16 code unit of the keywords. */
  readonly lengthsByStart: ReadonlyMap<string, readonly number[]>;
}

interface KeywordHit extends Span {
  readonly documents: readonly KeywordDocument[];
}

/** `ς` and `σ` are both the lowercase of `Σ`. Which one it is depends on what follows. */
const fold = (text: string): string => text.toLowerCase().normalize('NFC').replaceAll('ς', 'σ');

/** Splits text where no composition of NFC reaches across, which only marks and Hangul do. */
const UNITS =
  /(?:[\u1100-\u1112][\u1161-\u1175]|[\uAC00-\uD7A3])[\u11A8-\u11C2]?\p{M}*|\P{M}\p{M}*|\p{M}+/gu;

const STARTS_WITH_LATIN_OR_DIGIT = /^[\p{Script=Latin}\p{Nd}]/u;

interface FoldedText {
  readonly folded: string;
  /** Has the end of the text as an additional last unit. */
  readonly units: readonly { readonly start: number; readonly isLatinOrDigit: boolean }[];
  /** Folding changes the length of text, so only some positions in it are the start of a unit. */
  readonly unitAt: ReadonlyMap<number, number>;
}

const foldText = (text: string): FoldedText => {
  let folded = '';
  const units: { start: number; isLatinOrDigit: boolean }[] = [];
  const unitAt = new Map<number, number>();
  for (const { 0: unit, index: start } of text.matchAll(UNITS)) {
    unitAt.set(folded.length, units.length);
    units.push({ start, isLatinOrDigit: STARTS_WITH_LATIN_OR_DIGIT.test(unit) });
    folded += fold(unit);
  }
  unitAt.set(folded.length, units.length);
  units.push({ start: text.length, isLatinOrDigit: false });
  return { folded, units, unitAt };
};

export type KeywordSource = Pick<DocumentMetadata, 'id' | 'title' | 'keywords' | 'kind'>;

export const keywordSources = (
  documents: readonly (KeywordSource & Pick<DocumentMetadata, 'archivedAt'>)[],
): readonly KeywordSource[] =>
  documents.filter(({ archivedAt, keywords }) => archivedAt == null && keywords.length > 0);

export const isSameSources = (
  a: readonly KeywordSource[],
  b: readonly KeywordSource[],
): boolean => {
  if (a.length !== b.length) return false;
  const known = new Map(a.map((source) => [source.id, source]));
  return b.every(({ id, title, keywords, kind }) => {
    const other = known.get(id);
    return (
      other?.title === title &&
      other.kind === kind &&
      other.keywords.length === keywords.length &&
      other.keywords.every((keyword, i) => keyword === keywords[i])
    );
  });
};

export const buildKeywordIndex = (sources: readonly KeywordSource[]): KeywordIndex => {
  const documentsByKeyword = new Map<string, KeywordDocument[]>();
  for (const { id, title, keywords, kind } of sources) {
    const document = { id, title, kind };
    for (const keyword of new Set(keywords.map(fold))) {
      const documents = documentsByKeyword.get(keyword);
      if (documents == null) documentsByKeyword.set(keyword, [document]);
      else documents.push(document);
    }
  }
  const lengthSets = new Map<string, Set<number>>();
  for (const [keyword, documents] of documentsByKeyword) {
    documents.sort((a, b) => a.title.localeCompare(b.title));
    const start = keyword.charAt(0);
    lengthSets.set(start, (lengthSets.get(start) ?? new Set()).add(keyword.length));
  }
  const lengthsByStart = new Map(
    Array.from(lengthSets, ([start, lengths]) => [start, [...lengths].sort((a, b) => b - a)]),
  );
  return { documentsByKeyword, lengthsByStart };
};

/** Finds the first mention of each keyword. The spans are searched on their own, in order. */
export const findKeywords = (
  { documentsByKeyword, lengthsByStart }: KeywordIndex,
  source: string,
  spans: readonly Span[],
): KeywordHit[] => {
  const hits: KeywordHit[] = [];
  if (documentsByKeyword.size === 0) return hits;
  const found = new Set<string>();

  for (const span of spans) {
    const { folded, units, unitAt } = foldText(source.slice(span.start, span.start + span.len));
    const isInsideWord = (unit: number): boolean =>
      units[unit - 1]?.isLatinOrDigit === true && units[unit]?.isLatinOrDigit === true;

    const longestAt = (position: number) => {
      for (const length of lengthsByStart.get(folded.charAt(position)) ?? []) {
        const endUnit = unitAt.get(position + length);
        if (endUnit === undefined || isInsideWord(endUnit)) continue;
        const keyword = folded.slice(position, position + length);
        const documents = documentsByKeyword.get(keyword);
        if (documents != null) return { keyword, documents, endUnit };
      }
      return null;
    };

    let nextUnit = 0;
    for (const [position, unit] of unitAt) {
      if (unit < nextUnit || isInsideWord(unit)) continue;
      const longest = longestAt(position);
      if (longest == null) continue;
      nextUnit = longest.endUnit;
      if (found.has(longest.keyword)) continue;
      found.add(longest.keyword);
      const start = units[unit]!.start;
      hits.push({
        start: span.start + start,
        len: units[longest.endUnit]!.start - start,
        documents: longest.documents,
      });
    }
  }
  return hits;
};

export const plainTextSpans = (entities: readonly Entity[]): Span[] =>
  entities.flatMap((entity) => {
    switch (entity.type) {
      case 'Text':
        return [entity];
      case 'Strong':
      case 'Emphasis':
      case 'StrongEmphasis':
      case 'Strike':
        return [entity.child];
      default:
        return [];
    }
  });
