import { shallowEqual } from '@boluo/utils/equal';
import type { Extension, Text } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  type EditorView,
  type PluginValue,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view';
import type { NotePosition } from '../cursor';
import type { NoteImage } from '../image';
import { isCompositionOver, keepComposedLine } from './composition';
import { blocksTouching } from './noteBlocks';
import { noteSync } from './noteSync';
import { defineSent, hasChanged } from './sent';

/** What React shows between the lines of the editor. */
export type Embed =
  | { readonly type: 'Image'; readonly image: NoteImage }
  | { readonly type: 'Upload'; readonly id: string };

export interface EmbedSlot {
  readonly key: string;
  readonly element: HTMLElement;
  readonly embed: Embed;
}

/** The elements that CodeMirror made for embeds, for React to render into. */
export class EmbedSlots {
  #slots: readonly EmbedSlot[] = [];
  #nextKey = 0;
  readonly #listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  readonly get = (): readonly EmbedSlot[] => this.#slots;

  put(element: HTMLElement, embed: Embed): void {
    const isNew = !this.#slots.some((slot) => slot.element === element);
    this.#change(
      isNew
        ? [...this.#slots, { key: String(this.#nextKey++), element, embed }]
        : this.#slots.map((slot) => (slot.element === element ? { ...slot, embed } : slot)),
    );
  }

  remove(element: HTMLElement): void {
    this.#change(this.#slots.filter((it) => it.element !== element));
  }

  #change(slots: readonly EmbedSlot[]): void {
    this.#slots = slots;
    this.#listeners.forEach((listener) => listener());
  }
}

const isSameEmbed = (a: Embed, b: Embed): boolean =>
  a.type === 'Image'
    ? b.type === 'Image' && shallowEqual(a.image, b.image)
    : b.type === 'Upload' && a.id === b.id;

class EmbedWidget extends WidgetType {
  constructor(
    private readonly slots: EmbedSlots,
    private readonly embed: Embed,
  ) {
    super();
  }

  override eq(other: EmbedWidget): boolean {
    return isSameEmbed(this.embed, other.embed);
  }

  toDOM(view: EditorView): HTMLElement {
    const element = document.createElement('div');
    element.className = 'note-embed';
    this.slots.put(element, this.embed);
    resizeObservers.set(element, observeSize(view, element));
    return element;
  }

  /** Keeps the element, so that an image does not load again while its description is edited. */
  override updateDOM(element: HTMLElement): boolean {
    this.slots.put(element, this.embed);
    return true;
  }

  override destroy(element: HTMLElement): void {
    resizeObservers.get(element)?.disconnect();
    this.slots.remove(element);
  }
}

const resizeObservers = new WeakMap<HTMLElement, ResizeObserver>();

const observeSize = (view: EditorView, element: HTMLElement): ResizeObserver => {
  const observer = new ResizeObserver(() => view.requestMeasure());
  observer.observe(element);
  return observer;
};

/** Something being uploaded, and where it is going to be. Only this user sees it. */
export interface UploadPlace {
  readonly id: string;
  readonly position: NotePosition;
}

const isSamePlace = (a: UploadPlace, b: UploadPlace | undefined): boolean => {
  if (a.id !== b?.id) return false;
  if (a.position === 'End' || b.position === 'End') return a.position === b.position;
  return shallowEqual(a.position, b.position);
};

export const sentUploads = defineSent<readonly UploadPlace[]>(
  [],
  (a, b) => a.length === b.length && a.every((place, index) => isSamePlace(place, b[index])),
);

const afterLine = (doc: Text, offset: number, slots: EmbedSlots, embed: Embed) =>
  Decoration.widget({ widget: new EmbedWidget(slots, embed), side: 1 }).range(
    doc.lineAt(offset).to,
  );

class Embeds implements PluginValue {
  decorations: DecorationSet;

  constructor(
    private readonly view: EditorView,
    private readonly slots: EmbedSlots,
  ) {
    this.decorations = this.#place();
  }

  update(update: ViewUpdate): void {
    const mayMove = update.docChanged || update.viewportChanged || hasChanged(update, sentUploads);
    if (!mayMove && !isCompositionOver(update)) return;
    this.decorations = keepComposedLine(update, this.decorations, this.#place());
  }

  #place(): DecorationSet {
    const { state, viewport } = this.view;
    const { doc } = state;
    const sync = this.view.plugin(noteSync);
    const images = blocksTouching(state, viewport).flatMap((block) =>
      block.type === 'Image'
        ? afterLine(doc, block.to, this.slots, { type: 'Image', image: block.image })
        : [],
    );
    const uploads = state.field(sentUploads.field).flatMap(({ id, position }) => {
      const offset = sync?.offsetOf(position) ?? null;
      if (offset === null || offset < viewport.from || offset > viewport.to) return [];
      return afterLine(doc, offset, this.slots, { type: 'Upload', id });
    });
    return Decoration.set([...images, ...uploads], true);
  }
}

export const embeds = (slots: EmbedSlots): Extension => [
  sentUploads.field,
  ViewPlugin.define((view) => new Embeds(view, slots), {
    decorations: (plugin) => plugin.decorations,
  }),
];
