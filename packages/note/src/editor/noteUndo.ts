import type { Extension } from '@codemirror/state';
import {
  type Command,
  EditorView,
  type KeyBinding,
  type PluginValue,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view';
import * as Y from 'yjs';
import { USER_EDIT } from '../content/userEdit';
import type { NoteCursor } from '../cursor';
import { type NoteSync, noteSync } from './noteSync';
import { REDO_KEY, UNDO_KEY } from './shortcuts';

interface UndoCursors {
  before: NoteCursor | null;
  after: NoteCursor | null;
}

interface StackItemEvent {
  readonly stackItem: { readonly meta: Map<unknown, unknown> };
  readonly type: 'undo' | 'redo';
}

/** Undoes what the user did in this editor or outside of any, but not what others did. */
class NoteUndo implements PluginValue {
  readonly #sync: NoteSync;
  readonly #manager: Y.UndoManager;
  readonly #doc: Y.Doc;
  /** The selection that the next change starts from. */
  #cursor: NoteCursor | null = null;
  /** The cursors of the step being undone or redone, for the opposite step that Yjs creates from it. */
  #transferring: UndoCursors | null = null;

  constructor(private readonly view: EditorView) {
    const sync = view.plugin(noteSync)!;
    this.#sync = sync;
    this.#doc = sync.ytext.doc!;
    this.#manager = new Y.UndoManager(sync.ytext, {
      trackedOrigins: new Set<unknown>([sync, USER_EDIT]),
    });
    this.#manager.on('stack-item-added', this.#remember);
    this.#manager.on('stack-item-popped', this.#restore);
    this.#doc.on('beforeTransaction', this.#beforeTransaction);
    this.#doc.on('afterTransaction', this.#afterTransaction);
    this.#readCursor();
  }

  move(type: 'undo' | 'redo'): boolean {
    const stack = type === 'undo' ? this.#manager.undoStack : this.#manager.redoStack;
    this.#transferring = (stack.at(-1)?.meta.get(this) as UndoCursors | undefined) ?? null;
    try {
      return this.#manager[type]() !== null;
    } finally {
      this.#transferring = null;
    }
  }

  update({ docChanged, selectionSet }: ViewUpdate): void {
    if (docChanged || selectionSet) this.#readCursor();
  }

  destroy(): void {
    this.#doc.off('beforeTransaction', this.#beforeTransaction);
    this.#doc.off('afterTransaction', this.#afterTransaction);
    this.#manager.destroy();
  }

  #readCursor(): void {
    this.#cursor = this.#sync.cursorOf(this.view.state.selection.main);
  }

  /** Text typed right before or after an image is a step of its own. */
  readonly #beforeTransaction = ({ origin }: Y.Transaction): void => {
    if (origin === USER_EDIT) this.#manager.stopCapturing();
  };

  readonly #afterTransaction = ({ origin }: Y.Transaction): void => {
    if (origin === this.#sync || origin === USER_EDIT) {
      const top = this.#manager.undoStack.at(-1);
      const cursors = top?.meta.get(this) as UndoCursors | undefined;
      if (cursors) cursors.after = this.#sync.cursorOf(this.view.state.selection.main);
    }
    if (origin === USER_EDIT) this.#manager.stopCapturing();
  };

  readonly #remember = ({ stackItem }: StackItemEvent): void => {
    stackItem.meta.set(this, this.#transferring ?? { before: this.#cursor, after: null });
  };

  readonly #restore = ({ stackItem, type }: StackItemEvent): void => {
    const cursors = stackItem.meta.get(this) as UndoCursors | undefined;
    const cursor = type === 'undo' ? cursors?.before : cursors?.after;
    const selection = cursor && this.#sync.rangeOf(cursor);
    if (selection) this.view.dispatch({ selection, scrollIntoView: true });
  };
}

const noteUndo = ViewPlugin.fromClass(NoteUndo);

export const undo: Command = (view) =>
  !view.state.readOnly && (view.plugin(noteUndo)?.move('undo') ?? false);

export const redo: Command = (view) =>
  !view.state.readOnly && (view.plugin(noteUndo)?.move('redo') ?? false);

export const undoKeymap: readonly KeyBinding[] = [
  { key: UNDO_KEY, run: undo, preventDefault: true },
  { key: 'Mod-y', mac: 'Mod-Shift-z', run: redo, preventDefault: true },
  { key: REDO_KEY, run: redo, preventDefault: true },
];

/** The browser has its own menu items and gestures for these. */
const browserUndo = EditorView.domEventHandlers({
  beforeinput({ inputType }, view) {
    if (inputType === 'historyUndo') undo(view);
    else if (inputType === 'historyRedo') redo(view);
    else return false;
    return true;
  },
});

export const undoable: Extension = [noteUndo, browserUndo];
