import { useIsTouch } from '@boluo/ui/hooks/useIsTouch';
import {
  type FC,
  type ReactNode,
  type Ref,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from 'react';
import type * as Y from 'yjs';
import type { NoteCursor, NotePosition } from '../cursor';
import { sentUploads, type UploadPlace } from './embeds';
import { noteEditing } from './extensions';
import { formatCommands, type NoteFormat } from './formatting';
import { insertFiles } from './insertFiles';
import { insertPositionAt, reportCursor } from './localCursor';
import { NoteEmbeds, type RenderImage } from './NoteEmbeds';
import { redo, undo } from './noteUndo';
import { type RemoteCursor, sentRemoteCursors } from './remoteCursors';
import { useSend } from './sent';
import { useNoteView } from './useNoteView';

const NO_CURSORS: readonly RemoteCursor[] = [];
const NO_UPLOADS: readonly UploadPlace[] = [];
const renderNothing = () => null;

export interface NoteEditorHandle {
  focus: () => void;
  /** Buttons that call these should not take the focus, which would close the keyboard. */
  format: (format: NoteFormat) => void;
  undo: () => void;
  redo: () => void;
  /** Where an image chosen now belongs. */
  insertPosition: () => NotePosition;
}

export interface NoteEditorProps {
  ref?: Ref<NoteEditorHandle>;
  /** Uses `\n` for line breaks. */
  ytext: Y.Text;
  /** Names the text field for screen readers. */
  label: string;
  readOnly?: boolean;
  placeholder?: string;
  remoteCursors?: readonly RemoteCursor[];
  /** Null while the editor is not focused. */
  onCursorChange?: (cursor: NoteCursor | null) => void;
  renderImage: RenderImage;
  uploads?: readonly UploadPlace[];
  /** Shows an upload, such as with `UploadPlaceholder`. */
  renderUpload?: (id: string) => ReactNode;
  /** On paste and drop. Pass the position to `insertImage` of `@boluo/note/content` after the upload. */
  onInsertFiles?: (files: readonly File[], position: NotePosition) => void;
  className?: string;
}

export const NoteEditor: FC<NoteEditorProps> = ({
  ref,
  ytext,
  label,
  readOnly = false,
  placeholder = '',
  remoteCursors = NO_CURSORS,
  onCursorChange,
  renderImage,
  uploads = NO_UPLOADS,
  renderUpload = renderNothing,
  onInsertFiles,
  className,
}) => {
  const isTouch = useIsTouch();
  const callbacks = useRef({ onCursorChange, onInsertFiles });
  useLayoutEffect(() => {
    callbacks.current = { onCursorChange, onInsertFiles };
  }, [onCursorChange, onInsertFiles]);

  const setup = useCallback(
    () => ({
      text: ytext.toJSON(),
      extensions: [
        noteEditing(ytext),
        reportCursor((cursor) => callbacks.current.onCursorChange?.(cursor)),
        insertFiles((files, position) => {
          callbacks.current.onInsertFiles?.(files, position);
          return callbacks.current.onInsertFiles !== undefined;
        }),
      ],
    }),
    [ytext],
  );
  const { view, slots, mount } = useNoteView(setup, { label, readOnly, isTouch, placeholder });

  useSend(view, sentRemoteCursors, remoteCursors);
  useSend(view, sentUploads, uploads);

  useImperativeHandle(
    ref,
    () => ({
      focus: () => view?.focus(),
      format: (format) => {
        if (view === null || view.state.readOnly) return;
        view.focus();
        formatCommands[format](view);
      },
      undo: () => view && undo(view),
      redo: () => view && redo(view),
      insertPosition: () => (view ? insertPositionAt(view, view.state.selection.main.head) : 'End'),
    }),
    [view],
  );

  const editImage = (element: HTMLElement) => {
    if (view === null) return;
    view.dispatch({ selection: { anchor: view.posAtDOM(element) } });
    view.focus();
  };

  return (
    <>
      <div ref={mount} className={className} />
      <NoteEmbeds
        slots={slots}
        renderImage={renderImage}
        renderUpload={renderUpload}
        onEditImage={readOnly ? null : editImage}
      />
    </>
  );
};
