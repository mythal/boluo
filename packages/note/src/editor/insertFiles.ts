import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { NotePosition } from '../cursor';
import { insertPositionAt } from './localCursor';

/** `insert` returns whether it takes the files. */
export const insertFiles = (
  insert: (files: readonly File[], position: NotePosition) => boolean,
): Extension => {
  const handle = (event: Event, view: EditorView, data: DataTransfer | null, offset: number) => {
    const files = [...(data?.files ?? [])];
    if (files.length === 0 || view.state.readOnly) return false;
    if (!insert(files, insertPositionAt(view, offset))) return false;
    event.preventDefault();
    return true;
  };
  return EditorView.domEventHandlers({
    paste(event, view) {
      // Office apps add a picture of the text they copy.
      if (event.clipboardData?.getData('text/plain')) return false;
      return handle(event, view, event.clipboardData, view.state.selection.main.head);
    },
    drop: (event, view) => handle(event, view, event.dataTransfer, view.posAtCoords(event, false)),
  });
};
