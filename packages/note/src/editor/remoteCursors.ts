import { EditorSelection, type Extension } from '@codemirror/state';
import {
  type EditorView,
  type LayerMarker,
  layer,
  type PluginValue,
  RectangleMarker,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view';
import clsx from 'clsx';
import type { NoteCursor } from '../cursor';
import { noteSync } from './noteSync';
import { defineSent, hasChanged } from './sent';

export interface RemoteCursor {
  /** Unique, since one user may have the note open more than once. */
  readonly id: string;
  readonly name: string;
  /** Any CSS color. */
  readonly color: string;
  readonly cursor: NoteCursor;
}

/** In pixels, at most. */
const NAME_WIDTH = 128;

export const sentRemoteCursors = defineSent<readonly RemoteCursor[]>([]);

class CaretMarker implements LayerMarker {
  constructor(
    private readonly rectangle: RectangleMarker,
    private readonly offset: number,
    private readonly cursor: RemoteCursor,
    private readonly isAtRightEdge: boolean,
  ) {}

  eq(other: CaretMarker): boolean {
    return (
      this.offset === other.offset &&
      this.isAtRightEdge === other.isAtRightEdge &&
      this.rectangle.eq(other.rectangle) &&
      this.cursor.name === other.cursor.name &&
      this.cursor.color === other.cursor.color
    );
  }

  draw(): HTMLElement {
    const caret = this.rectangle.draw();
    caret.style.borderColor = this.cursor.color;
    const label = document.createElement('span');
    label.className = clsx('note-remote-name', this.isAtRightEdge && 'note-remote-name-left');
    label.style.borderColor = this.cursor.color;
    label.textContent = this.cursor.name;
    caret.append(label);
    return caret;
  }
}

class SelectionMarker implements LayerMarker {
  constructor(
    private readonly rectangle: RectangleMarker,
    private readonly color: string,
  ) {}

  eq(other: SelectionMarker): boolean {
    return this.color === other.color && this.rectangle.eq(other.rectangle);
  }

  draw(): HTMLElement {
    const element = this.rectangle.draw();
    element.style.backgroundColor = this.color;
    return element;
  }
}

interface PlacedCursor {
  readonly cursor: RemoteCursor;
  readonly anchor: number;
  readonly head: number;
}

/** Finds the offsets of the cursors once for both layers. */
class PlacedCursors implements PluginValue {
  placed: readonly PlacedCursor[] = [];

  constructor(private readonly view: EditorView) {}

  update(update: ViewUpdate): void {
    if (!isMoved(update)) return;
    const sync = this.view.plugin(noteSync);
    this.placed = this.view.state.field(sentRemoteCursors.field).flatMap((cursor) => {
      const range = sync?.rangeOf(cursor.cursor);
      return range ? [{ cursor, ...range }] : [];
    });
  }
}

const placedCursors = ViewPlugin.fromClass(PlacedCursors);

const isMoved = (update: ViewUpdate): boolean =>
  update.docChanged || hasChanged(update, sentRemoteCursors);

const carets = layer({
  above: true,
  class: 'note-remote-carets',
  update: isMoved,
  markers: (view) =>
    (view.plugin(placedCursors)?.placed ?? []).flatMap(({ cursor, head }) =>
      RectangleMarker.forRange(view, 'note-remote-caret', EditorSelection.cursor(head)).map(
        (rectangle) => {
          const room = view.scrollDOM.clientWidth - rectangle.left;
          return new CaretMarker(rectangle, head, cursor, room < NAME_WIDTH);
        },
      ),
    ),
});

const selections = layer({
  above: false,
  class: 'note-remote-selections',
  update: isMoved,
  markers: (view) =>
    (view.plugin(placedCursors)?.placed ?? []).flatMap(({ cursor, anchor, head }) =>
      anchor === head
        ? []
        : RectangleMarker.forRange(view, '', EditorSelection.range(anchor, head)).map(
            (rectangle) => new SelectionMarker(rectangle, cursor.color),
          ),
    ),
});

/** Drawn in layers next to the text, since elements in the line being composed would interrupt it. */
export const remoteCursors: Extension = [
  sentRemoteCursors.field,
  placedCursors,
  carets,
  selections,
];
