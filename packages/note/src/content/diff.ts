import { isHighSurrogate, isLowSurrogate } from '@boluo/utils/string';
export interface TextChange {
  /** In the old text. */
  readonly from: number;
  readonly to: number;
  readonly insert: string;
}

interface LineRange {
  readonly from: number;
  readonly to: number;
}

type Match = readonly [oldLine: number, newLine: number];

/** Ends every line with a break, so that the last one can match one in the middle. */
const splitLines = (text: string): string[] => text.split('\n').map((line) => `${line}\n`);

const startsOf = (lines: readonly string[]): number[] => {
  const starts = [0];
  for (const line of lines) starts.push(starts.at(-1)! + line.length);
  return starts;
};

/** Lines that occur once in the range, with where they are. */
const uniqueLines = (lines: readonly string[], { from, to }: LineRange): Map<string, number> => {
  const unique = new Map<string, number>();
  const repeated = new Set<string>();
  for (let index = from; index < to; index += 1) {
    const line = lines[index]!;
    if (unique.delete(line)) repeated.add(line);
    else if (!repeated.has(line)) unique.set(line, index);
  }
  return unique;
};

/** The most matches that are in the same order in both texts. They come sorted by new line. */
const longestIncreasing = (matches: readonly Match[]): Match[] => {
  interface Chain {
    readonly match: Match;
    readonly previous: Chain | undefined;
  }
  // The chain of each length that ends the earliest.
  const chains: Chain[] = [];
  for (const match of matches) {
    let low = 0;
    let high = chains.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (chains[middle]!.match[0] < match[0]) low = middle + 1;
      else high = middle;
    }
    chains[low] = { match, previous: chains[low - 1] };
  }
  const longest: Match[] = [];
  for (let chain = chains.at(-1); chain; chain = chain.previous) longest.push(chain.match);
  return longest.reverse();
};

/** Leaves out what both texts start and end with. */
const narrow = (from: number, oldText: string, newText: string): TextChange => {
  const shortest = Math.min(oldText.length, newText.length);
  let start = 0;
  while (start < shortest && oldText[start] === newText[start]) start += 1;
  if (start > 0 && isHighSurrogate(oldText.charCodeAt(start - 1))) start -= 1;
  let end = 0;
  while (end < shortest - start && oldText.at(-1 - end) === newText.at(-1 - end)) end += 1;
  if (end > 0 && isLowSurrogate(oldText.charCodeAt(oldText.length - end))) end -= 1;
  return {
    from: from + start,
    to: from + oldText.length - end,
    insert: newText.slice(start, newText.length - end),
  };
};

/**
 * What to change to get from one text to the other, in order. This is a patience diff: it goes by
 * lines that occur once in both texts, which takes little time even if nothing is the same.
 */
export const diffTexts = (oldText: string, newText: string): TextChange[] => {
  const oldLines = splitLines(oldText);
  const newLines = splitLines(newText);
  const oldStarts = startsOf(oldLines);
  const changes: TextChange[] = [];

  const addChange = ({ from, to, insert }: TextChange): void => {
    // Lines added or removed at the end take the break before them instead of the one after.
    const isPastEnd = to > oldText.length;
    changes.push(
      isPastEnd
        ? { from: from - 1, to: to - 1, insert: insert && `\n${insert.slice(0, -1)}` }
        : { from, to, insert },
    );
  };

  const compare = (oldRange: LineRange, newRange: LineRange): void => {
    let { from: oldFrom, to: oldTo } = oldRange;
    let { from: newFrom, to: newTo } = newRange;
    while (oldFrom < oldTo && newFrom < newTo && oldLines[oldFrom] === newLines[newFrom]) {
      oldFrom += 1;
      newFrom += 1;
    }
    while (oldFrom < oldTo && newFrom < newTo && oldLines[oldTo - 1] === newLines[newTo - 1]) {
      oldTo -= 1;
      newTo -= 1;
    }
    if (oldFrom === oldTo && newFrom === newTo) return;

    const uniqueInOld = uniqueLines(oldLines, { from: oldFrom, to: oldTo });
    const matches: Match[] = [];
    for (const [line, newLine] of uniqueLines(newLines, { from: newFrom, to: newTo })) {
      const oldLine = uniqueInOld.get(line);
      if (oldLine !== undefined) matches.push([oldLine, newLine]);
    }
    if (matches.length === 0) {
      const from = oldStarts[oldFrom]!;
      const replaced = oldLines.slice(oldFrom, oldTo).join('');
      addChange(narrow(from, replaced, newLines.slice(newFrom, newTo).join('')));
      return;
    }
    for (const [oldLine, newLine] of longestIncreasing(matches)) {
      compare({ from: oldFrom, to: oldLine }, { from: newFrom, to: newLine });
      oldFrom = oldLine + 1;
      newFrom = newLine + 1;
    }
    compare({ from: oldFrom, to: oldTo }, { from: newFrom, to: newTo });
  };

  compare({ from: 0, to: oldLines.length }, { from: 0, to: newLines.length });
  return changes;
};
