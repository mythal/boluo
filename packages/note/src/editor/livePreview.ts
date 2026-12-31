import { type Extension, Facet, StateEffect } from '@codemirror/state';
import {
  type DecorationSet,
  type EditorView,
  type PluginValue,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view';
import type { Span } from '../span';
import { composition, isCompositionOver, keepComposedLine } from './composition';
import { decorate } from './decorate';
import { blocksTouching, noteBlocks } from './noteBlocks';

/** Keeps marks visible, only paler, so that text does not move away from the finger. */
export const showAllMarks = Facet.define<boolean, boolean>({
  combine: (values) => values.some(Boolean),
});

/** Dispatched when the mouse is released. */
const mouseReleased = StateEffect.define();

const RELEASE_EVENTS = ['mouseup', 'dragend'];

const isRelevant = (update: ViewUpdate): boolean => {
  const { startState, state, transactions } = update;
  return (
    update.docChanged ||
    update.selectionSet ||
    update.viewportChanged ||
    update.focusChanged ||
    startState.readOnly !== state.readOnly ||
    startState.facet(showAllMarks) !== state.facet(showAllMarks) ||
    isCompositionOver(update) ||
    transactions.some(({ effects }) => effects.some((effect) => effect.is(mouseReleased)))
  );
};

class LivePreview implements PluginValue {
  decorations: DecorationSet;
  #touched: readonly Span[] = [];
  #isPressing = false;

  constructor(private readonly view: EditorView) {
    this.decorations = this.#decorate();
  }

  update(update: ViewUpdate): void {
    if (!isRelevant(update)) return;
    const { state, changes } = update;
    if (this.view.plugin(composition)?.line != null) {
      this.#touched = this.#touched.map(({ from, to }) => ({
        from: changes.mapPos(from, -1),
        to: changes.mapPos(to, 1),
      }));
    } else if (!this.#isPressing) {
      this.#touched = this.view.hasFocus && !state.readOnly ? state.selection.ranges : [];
    }
    this.decorations = keepComposedLine(update, this.decorations, this.#decorate());
  }

  destroy(): void {
    this.#stopListening();
  }

  /** Marks that appear under a pressed mouse would move the text and so select some of it. */
  press(): void {
    const { state } = this.view;
    // Updating the editor after a tap would undo it, since browsers report its selection late.
    if (state.readOnly || state.facet(showAllMarks)) return;
    this.#isPressing = true;
    for (const type of RELEASE_EVENTS) window.addEventListener(type, this.#release);
  }

  readonly #release = (): void => {
    this.#stopListening();
    this.#isPressing = false;
    this.view.dispatch({ effects: mouseReleased.of(null) });
  };

  #stopListening(): void {
    for (const type of RELEASE_EVENTS) window.removeEventListener(type, this.#release);
  }

  #decorate(): DecorationSet {
    const { state, viewport } = this.view;
    return decorate(state.doc, blocksTouching(state, viewport), viewport, {
      touched: this.#touched,
      showsAllMarks: state.facet(showAllMarks),
      readOnly: state.readOnly,
    });
  }
}

export const livePreview: Extension = [
  noteBlocks,
  ViewPlugin.fromClass(LivePreview, {
    decorations: (plugin) => plugin.decorations,
    eventHandlers: {
      mousedown({ button }) {
        if (button === 0) this.press();
      },
    },
  }),
];
