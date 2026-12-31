import { insertNewlineAndIndent, standardKeymap } from '@codemirror/commands';
import {
  ChangeSet,
  type ChangeSpec,
  EditorState,
  type Extension,
  type Transaction,
  type TransactionSpec,
} from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { isApple } from '@boluo/utils/browser';
import type * as Y from 'yjs';
import { caretVisibility } from './caretVisibility';
import { composition } from './composition';
import { type EmbedSlots, embeds } from './embeds';
import { formatCommands, type NoteFormat } from './formatting';
import { continueLine, indentListItems, outdentListItems } from './lineCommands';
import { livePreview, showAllMarks } from './livePreview';
import { noteSync } from './noteSync';
import { undoable, undoKeymap } from './noteUndo';
import { remoteCursors } from './remoteCursors';
import { FORMAT_KEYS } from './shortcuts';
import { noteTheme } from './theme';

const openLinks = EditorView.domEventHandlers({
  mousedown(event) {
    const isModified = isApple() ? event.metaKey : event.ctrlKey;
    if (event.button !== 0 || !isModified || !(event.target instanceof Element)) return false;
    const href = event.target.closest('[data-href]')?.getAttribute('data-href');
    if (href == null) return false;
    event.preventDefault();
    window.open(href, '_blank', 'noopener,noreferrer');
    return true;
  },
});

/** Shows a note. `slots` receives the places of its images. */
export const noteDisplay = (slots: EmbedSlots): Extension => [
  // Offsets have to match the source, so a stray `\r` counts as a character.
  EditorState.lineSeparator.of('\n'),
  EditorView.lineWrapping,
  noteTheme,
  composition,
  livePreview,
  embeds(slots),
  keymap.of(standardKeymap),
];

const noteKeymap = keymap.of([
  ...Object.entries(FORMAT_KEYS).flatMap(([format, key]) =>
    key === undefined ? [] : [{ key, run: formatCommands[format as NoteFormat] }],
  ),
  { key: 'Enter', run: continueLine },
  { key: 'Shift-Enter', run: insertNewlineAndIndent },
  { key: 'Tab', run: indentListItems, shift: outdentListItems },
  ...undoKeymap,
]);

const stripNul = (transaction: Transaction): TransactionSpec | readonly TransactionSpec[] => {
  if (!transaction.docChanged) return transaction;
  const removals: ChangeSpec[] = [];
  transaction.changes.iterChanges((_fromA, _toA, fromB, _toB, inserted) => {
    const text = inserted.sliceString(0);
    for (let index = text.indexOf('\0'); index !== -1; index = text.indexOf('\0', index + 1)) {
      removals.push({ from: fromB + index, to: fromB + index + 1 });
    }
  });
  if (removals.length === 0) return transaction;
  return [
    transaction,
    { changes: ChangeSet.of(removals, transaction.newDoc.length), sequential: true },
  ];
};

/** PostgreSQL cannot store NUL characters in a text. */
export const stripNulInsertion: Extension = EditorState.transactionFilter.of(stripNul);

/** Edits a note with others. */
export const noteEditing = (ytext: Y.Text): Extension => [
  noteSync.of(ytext),
  undoable,
  remoteCursors,
  caretVisibility,
  noteKeymap,
  openLinks,
  EditorView.clipboardInputFilter.of((text) => text.replace(/\r\n?/g, '\n').replaceAll('\0', '')),
  stripNulInsertion,
];

export interface NoteOptions {
  readonly label: string;
  readonly readOnly: boolean;
  readonly isTouch: boolean;
  readonly placeholder: string;
}

export const noteOptions = (options: NoteOptions): Extension => [
  EditorState.readOnly.of(options.readOnly),
  EditorView.editable.of(!options.readOnly),
  showAllMarks.of(options.isTouch && !options.readOnly),
  placeholder(options.placeholder),
  EditorView.contentAttributes.of({
    'aria-label': options.label,
    ...(options.readOnly
      ? // Without focus, the browser would copy only the lines that are on the screen.
        { tabindex: '0', 'aria-readonly': 'true' }
      : { autocapitalize: 'sentences' }),
  }),
];
