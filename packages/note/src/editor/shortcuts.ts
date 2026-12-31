import type { NoteFormat } from './formatting';

/** As CodeMirror names keys. */
export const FORMAT_KEYS: Partial<Record<NoteFormat, string>> = {
  Bold: 'Mod-b',
  Italic: 'Mod-i',
  Strikethrough: 'Mod-Shift-x',
  Code: 'Mod-e',
  Link: 'Mod-k',
  Heading1: 'Mod-Alt-1',
  Heading2: 'Mod-Alt-2',
  Heading3: 'Mod-Alt-3',
  OrderedList: 'Mod-Shift-7',
  BulletList: 'Mod-Shift-8',
  Quote: 'Mod-Shift-9',
};

export const UNDO_KEY = 'Mod-z';
export const REDO_KEY = 'Mod-Shift-z';
