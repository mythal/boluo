import { ChangeSet, type ChangeSpec, type Text } from '@codemirror/state';

const SURROGATE_PAIR = /^[\ud800-\udbff][\udc00-\udfff]$/;

const isInsideCharacter = (doc: Text, offset: number): boolean =>
  offset > 0 && SURROGATE_PAIR.test(doc.sliceString(offset - 1, offset + 1));

/**
 * The same changes, but without any that replace half of a surrogate pair. The editor makes such
 * changes when an input method turns 😀 into 😁, and Yjs would destroy both halves.
 */
export const changeWholeCharacters = (changes: ChangeSet, before: Text, after: Text): ChangeSet => {
  const whole: ChangeSpec[] = [];
  changes.iterChanges((from, to, fromAfter, toAfter) => {
    const start = isInsideCharacter(before, from) ? 1 : 0;
    const end = isInsideCharacter(before, to) ? 1 : 0;
    whole.push({
      from: from - start,
      to: to + end,
      insert: after.slice(fromAfter - start, toAfter + end),
    });
  });
  return ChangeSet.of(whole, before.length);
};
