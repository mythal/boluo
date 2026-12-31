import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { useCallback, useLayoutEffect, useState } from 'react';
import { EmbedSlots } from './embeds';
import { noteDisplay, noteOptions, type NoteOptions } from './extensions';

export interface NoteSetup {
  readonly text: string;
  readonly extensions: Extension;
}

const optionsCompartment = new Compartment();

/** Creates an editor in the element that gets `mount` as its ref, and again when `setup` changes. */
export const useNoteView = (
  setup: () => NoteSetup,
  { label, readOnly, isTouch, placeholder }: NoteOptions,
) => {
  const [slots] = useState(() => new EmbedSlots());
  const [view, setView] = useState<EditorView | null>(null);

  const mount = useCallback(
    (parent: HTMLElement | null) => {
      if (parent === null) return undefined;
      const { text, extensions } = setup();
      const created = new EditorView({
        parent,
        state: EditorState.create({
          doc: text,
          extensions: [optionsCompartment.of([]), extensions, noteDisplay(slots)],
        }),
      });
      setView(created);
      return () => {
        created.destroy();
        setView(null);
      };
    },
    [setup, slots],
  );

  useLayoutEffect(() => {
    view?.dispatch({
      effects: optionsCompartment.reconfigure(
        noteOptions({ label, readOnly, isTouch, placeholder }),
      ),
    });
  }, [view, label, readOnly, isTouch, placeholder]);

  return { view, slots, mount };
};
