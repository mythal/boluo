import { type StateEffectType, StateEffect, StateField } from '@codemirror/state';
import type { EditorView, ViewUpdate } from '@codemirror/view';
import { useLayoutEffect } from 'react';

/** A value that React gives to the editor. */
export interface Sent<T> {
  readonly field: StateField<T>;
  readonly effect: StateEffectType<T>;
  readonly isSame: (a: T, b: T) => boolean;
}

export const defineSent = <T>(initial: T, isSame: (a: T, b: T) => boolean = Object.is): Sent<T> => {
  const effect = StateEffect.define<T>();
  const field = StateField.define<T>({
    create: () => initial,
    update: (value, { effects }) =>
      effects.reduce((latest, it) => (it.is(effect) ? it.value : latest), value),
  });
  return { field, effect, isSame };
};

export const hasChanged = <T>({ startState, state }: ViewUpdate, { field }: Sent<T>): boolean =>
  startState.field(field) !== state.field(field);

export const useSend = <T>(
  view: EditorView | null,
  { field, effect, isSame }: Sent<T>,
  value: T,
): void => {
  useLayoutEffect(() => {
    if (view === null || isSame(view.state.field(field), value)) return;
    view.dispatch({ effects: effect.of(value) });
  }, [view, field, effect, isSame, value]);
};
