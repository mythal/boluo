/**
 * A place in the note that stays with the text around it while anyone edits.
 * It is the Yjs id of the character it is in front of. Plain JSON.
 */
export type NotePosition = 'End' | { readonly client: number; readonly clock: number };

/** An empty selection is a caret. */
export type NoteCursor = {
  readonly anchor: NotePosition;
  readonly head: NotePosition;
};

const isId = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;

const parsePosition = (value: unknown): NotePosition | null => {
  if (value === 'End') return value;
  if (typeof value !== 'object' || value === null) return null;
  if (!('client' in value) || !('clock' in value)) return null;
  const { client, clock } = value;
  return isId(client) && isId(clock) ? { client, clock } : null;
};

/** Reads a cursor that came from someone else. */
export const parseNoteCursor = (value: unknown): NoteCursor | null => {
  if (typeof value !== 'object' || value === null) return null;
  if (!('anchor' in value) || !('head' in value)) return null;
  const anchor = parsePosition(value.anchor);
  const head = parsePosition(value.head);
  return anchor && head && { anchor, head };
};
