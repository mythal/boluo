/** On a Japanese keyboard, the key labeled `[` has the code `BracketRight`. */
export const indentShortcutDelta = ({
  key,
  code,
}: Pick<KeyboardEvent, 'key' | 'code'>): -1 | 1 | null => {
  if (key === '[') return -1;
  if (key === ']') return 1;
  if (code === 'BracketLeft') return -1;
  if (code === 'BracketRight') return 1;
  return null;
};
