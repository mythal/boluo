import { KEY, keyCombo } from '@boluo/utils/keys';

const MODIFIERS = new Map([
  ['Mod', KEY.mod],
  ['Alt', KEY.alt],
  ['Shift', KEY.shift],
]);

/** Shows a key as CodeMirror names it, such as `Mod-Shift-z`. */
export const describeShortcut = (key: string): string =>
  keyCombo(...key.split('-').map((part) => MODIFIERS.get(part) ?? part.toUpperCase()));
