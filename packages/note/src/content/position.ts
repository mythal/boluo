import * as Y from 'yjs';
import type { NotePosition } from '../cursor';

export const toNotePosition = (ytext: Y.Text, offset: number): NotePosition => {
  const { item } = Y.createRelativePositionFromTypeIndex(ytext, offset);
  return item === null ? 'End' : { client: item.client, clock: item.clock };
};

/** Null if the text around it has not arrived yet. */
export const toOffset = (ytext: Y.Text, position: NotePosition): number | null => {
  if (position === 'End') return ytext.length;
  const relative = Y.createRelativePositionFromJSON({ item: position, assoc: 0 });
  const absolute = Y.createAbsolutePositionFromRelativePosition(relative, ytext.doc!);
  return absolute?.type === ytext ? absolute.index : null;
};
