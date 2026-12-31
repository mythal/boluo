import { Annotation, ChangeSet, type SelectionRange } from '@codemirror/state';
import { EditorView, type PluginValue, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import type * as Y from 'yjs';
import { toNotePosition, toOffset } from '../content/position';
import type { NoteCursor, NotePosition } from '../cursor';
import { composition, isCompositionOver } from './composition';
import { changeWholeCharacters } from './wholeCharacters';

/** Marks changes that came from the `Y.Text`. */
const received = Annotation.define<true>();

const toChanges = (delta: Y.YTextEvent['delta'], length: number): ChangeSet => {
  let from = 0;
  const changes = delta.map(({ insert, delete: deleted = 0, retain = 0 }) => {
    const change = { from, to: from + deleted, insert: typeof insert === 'string' ? insert : '' };
    from += deleted + retain;
    return change;
  });
  return ChangeSet.of(changes, length, '\n');
};

/** Whether whole lines went in, so that a caret at the start of a line stays with that line. */
const insertsLines = (changes: ChangeSet): boolean => {
  let result = true;
  changes.iterChanges((_fromBefore, _toBefore, _from, _to, inserted) => {
    result &&= inserted.lines > 1 && inserted.line(inserted.lines).length === 0;
  });
  return result;
};

/**
 * Keeps the editor and the `Y.Text` the same, except that what others change in the line being
 * composed is held back from the editor until the composition is over. As the origin of a
 * transaction, it stands for edits in this editor.
 */
export class NoteSync implements PluginValue {
  /** Turns the document of the editor into the `Y.Text`. */
  #held: ChangeSet | null = null;

  constructor(
    private readonly view: EditorView,
    readonly ytext: Y.Text,
  ) {
    this.ytext.observe(this.#receive);
  }

  positionAt(offset: number): NotePosition {
    return toNotePosition(this.ytext, this.#held?.mapPos(offset) ?? offset);
  }

  offsetOf(position: NotePosition): number | null {
    const offset = toOffset(this.ytext, position);
    return offset === null ? null : (this.#held?.invertedDesc.mapPos(offset) ?? offset);
  }

  cursorOf({ anchor, head, empty }: SelectionRange): NoteCursor {
    const position = this.positionAt(head);
    return { anchor: empty ? position : this.positionAt(anchor), head: position };
  }

  rangeOf({ anchor, head }: NoteCursor): { anchor: number; head: number } | null {
    const headOffset = this.offsetOf(head);
    const anchorOffset = anchor === head ? headOffset : this.offsetOf(anchor);
    return headOffset === null || anchorOffset === null
      ? null
      : { anchor: anchorOffset, head: headOffset };
  }

  update({ docChanged, changes: made, transactions, startState, state }: ViewUpdate): void {
    if (!docChanged || transactions.some((it) => it.annotation(received))) return;
    const changes = changeWholeCharacters(made, startState.doc, state.doc);
    const held = this.#held;
    this.#held = held && held.map(changes);
    this.#send(held ? changes.map(held, true) : changes);
  }

  destroy(): void {
    this.ytext.unobserve(this.#receive);
  }

  release(): void {
    const changes = this.#held;
    this.#held = null;
    if (changes !== null) this.#show(changes);
  }

  #send(changes: ChangeSet): void {
    this.ytext.doc!.transact(() => {
      changes.iterChanges((fromBefore, toBefore, from, _to, inserted) => {
        if (toBefore > fromBefore) this.ytext.delete(from, toBefore - fromBefore);
        if (inserted.length > 0) this.ytext.insert(from, inserted.sliceString(0));
      });
    }, this);
  }

  readonly #receive = ({ delta }: Y.YTextEvent, { origin }: Y.Transaction): void => {
    if (origin === this) return;
    if (this.#held !== null) {
      this.#held = this.#held.compose(toChanges(delta, this.#held.newLength));
      return;
    }
    const changes = toChanges(delta, this.view.state.doc.length);
    const line = this.view.plugin(composition)?.line;
    if (line && changes.touchesRange(line.from, line.to)) this.#held = changes;
    else this.#show(changes);
  };

  #show(changes: ChangeSet): void {
    const { selection } = this.view.state;
    this.view.dispatch({
      changes,
      selection: selection.map(changes, insertsLines(changes) ? 1 : -1),
      annotations: received.of(true),
      // What is in the `Y.Text` already cannot be refused.
      filter: false,
    });
  }
}

export const noteSync = ViewPlugin.define((view, ytext: Y.Text) => new NoteSync(view, ytext), {
  provide: () =>
    EditorView.updateListener.of((update) => {
      if (isCompositionOver(update)) update.view.plugin(noteSync)?.release();
    }),
});
