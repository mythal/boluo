import { type Line, StateEffect } from '@codemirror/state';
import {
  type Decoration,
  type DecorationSet,
  type EditorView,
  type PluginValue,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view';

const POLL_MS = 40;

/** Dispatched once after each composition, when the line may change again. */
export const compositionOver = StateEffect.define();

export const isCompositionOver = ({ transactions }: ViewUpdate): boolean =>
  transactions.some(({ effects }) => effects.some((effect) => effect.is(compositionOver)));

/**
 * Knows when an input method is at work. Changing the elements of the line it composes in would
 * interrupt it.
 */
class Composition implements PluginValue {
  #timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly view: EditorView) {}

  /** The line being composed, until `compositionOver`. */
  get line(): Line | null {
    this.#watch();
    const { doc, selection } = this.view.state;
    return this.#timer === null ? null : doc.lineAt(selection.main.head);
  }

  update(): void {
    this.#watch();
  }

  destroy(): void {
    this.#stop();
  }

  /**
   * Polls, since browsers disagree on when a composition ends and CodeMirror may still be reading
   * its last change then, so it has to be over twice in a row.
   */
  #watch(): void {
    if (this.#timer !== null || !this.view.compositionStarted) return;
    let wasOver = false;
    this.#timer = setInterval(() => {
      const isOver = !this.view.compositionStarted;
      if (isOver && wasOver) {
        this.#stop();
        this.view.dispatch({ effects: compositionOver.of(null) });
      }
      wasOver = isOver;
    }, POLL_MS);
  }

  #stop(): void {
    if (this.#timer !== null) clearInterval(this.#timer);
    this.#timer = null;
  }
}

export const composition = ViewPlugin.fromClass(Composition);

const rangesIn = (set: DecorationSet, line: Line) => {
  const ranges: ReturnType<Decoration['range']>[] = [];
  set.between(line.from, line.to, (from, to, decoration) => {
    // A line break may have gone into it, and CodeMirror fails on a hidden line break.
    if (from >= line.from && to <= line.to) ranges.push(decoration.range(from, to));
  });
  return ranges;
};

/** Takes the decorations of the line being composed from `before`, and all others from `fresh`. */
export const keepComposedLine = (
  { view, changes }: ViewUpdate,
  before: DecorationSet,
  fresh: DecorationSet,
): DecorationSet => {
  const line = view.plugin(composition)?.line;
  if (line == null) return fresh;
  return fresh.update({
    filter: (from, to) => to < line.from || from > line.to,
    add: rangesIn(before.map(changes), line),
    sort: true,
  });
};
