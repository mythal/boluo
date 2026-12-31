import { useState } from 'react';
import type { ApiError } from '@boluo/api';
import type { Result } from '@boluo/utils/result';

interface FieldDraft<T> {
  /** What was there when the user began to edit. */
  readonly base: T;
  readonly value: T;
}

export const isOvertaken = <T>(
  draft: FieldDraft<T> | null,
  current: T,
  isSame: (a: T, b: T) => boolean,
): boolean => draft != null && !isSame(current, draft.base) && !isSame(current, draft.value);

type Phase =
  | { readonly type: 'Idle' }
  | { readonly type: 'Saving' }
  | { readonly type: 'Failed'; readonly error: ApiError };

const IDLE: Phase = { type: 'Idle' };

interface Options<T> {
  current: T;
  isSame: (a: T, b: T) => boolean;
  /** Answers CONFLICT if the field no longer is what `base` says, once `current` is up to date. */
  save: (value: T, base: T) => Promise<Result<unknown, ApiError>>;
}

/** Edits one field while others may change it, too. Their changes neither get lost nor touch the draft. */
export const useFieldDraft = <T>({ current, isSame, save }: Options<T>) => {
  const [draft, setDraft] = useState<FieldDraft<T> | null>(null);
  const [phase, setPhase] = useState<Phase>(IDLE);

  const discard = () => {
    setDraft(null);
    setPhase(IDLE);
  };
  const saveOnto = async (base: T) => {
    if (draft == null || phase.type === 'Saving') return;
    if (isSame(draft.value, current)) {
      discard();
      return;
    }
    setPhase({ type: 'Saving' });
    const result = await save(draft.value, base);
    if (result.isOk) discard();
    else setPhase({ type: 'Failed', error: result.err });
  };

  const overtaken = isOvertaken(draft, current, isSame);
  const isExplained = overtaken && phase.type === 'Failed' && phase.error.code === 'CONFLICT';
  return {
    value: draft == null ? current : draft.value,
    isEdited: draft != null && !isSame(draft.value, current),
    isOvertaken: overtaken,
    phase: isExplained ? IDLE : phase,
    change: (value: T) => {
      setDraft({ base: draft == null ? current : draft.base, value });
      if (phase.type === 'Failed') setPhase(IDLE);
    },
    commit: async () => {
      if (draft != null && !overtaken) await saveOnto(draft.base);
    },
    /** Replaces what the others wrote, now that the user has seen it. */
    overwrite: () => saveOnto(current),
    discard,
  };
};
