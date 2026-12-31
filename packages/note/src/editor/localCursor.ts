import type { Extension } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';
import { imagePlace } from '../content/insertImage';
import type { NoteCursor, NotePosition } from '../cursor';
import { noteSync } from './noteSync';

/** Where an image goes that is inserted at this offset. */
export const insertPositionAt = (view: EditorView, offset: number): NotePosition =>
  view.plugin(noteSync)?.positionAt(imagePlace(view.state.doc.lineAt(offset)).offset) ?? 'End';

const readCursor = (view: EditorView): NoteCursor | null => {
  const sync = view.plugin(noteSync);
  if (sync === null || !view.hasFocus || view.state.readOnly) return null;
  return sync.cursorOf(view.state.selection.main);
};

/** Reports null while the editor is not focused. */
export const reportCursor = (report: (cursor: NoteCursor | null) => void): Extension => {
  let reported = 'null';
  const reportChange = (cursor: NoteCursor | null) => {
    const serialized = JSON.stringify(cursor);
    if (serialized === reported) return;
    reported = serialized;
    report(cursor);
  };
  return [
    EditorView.updateListener.of((update) => {
      const { view, startState, state } = update;
      const mayMove = update.docChanged || update.selectionSet || update.focusChanged;
      if (mayMove || startState.readOnly !== state.readOnly) reportChange(readCursor(view));
    }),
    ViewPlugin.define(() => ({ destroy: () => reportChange(null) })),
  ];
};
