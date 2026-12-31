import type * as Y from 'yjs';
import type { NotePosition } from '../cursor';
import { formatImageLine, type NoteImage } from '../image';
import { toOffset } from './position';
import { editAsUser } from './userEdit';

interface ImagePlace {
  readonly offset: number;
  readonly before: string;
  readonly after: string;
}

/** An image takes a blank line for itself, and goes below any other line. */
export const imagePlace = ({ from, to, text }: { from: number; to: number; text: string }) =>
  (text.trim() === ''
    ? { offset: from, before: '', after: '\n' }
    : { offset: to, before: '\n', after: '' }) satisfies ImagePlace;

const lineAt = (text: string, offset: number) => {
  const from = text.slice(0, offset).lastIndexOf('\n') + 1;
  const nextBreak = text.indexOf('\n', offset);
  const to = nextBreak === -1 ? text.length : nextBreak;
  return { from, to, text: text.slice(from, to) };
};

/** Needs no editor, so an upload may outlive the one it began in. */
export const insertImage = (ytext: Y.Text, position: NotePosition, image: NoteImage): void => {
  const text = ytext.toJSON();
  const { offset, before, after } = imagePlace(
    lineAt(text, toOffset(ytext, position) ?? text.length),
  );
  editAsUser(ytext, () => ytext.insert(offset, before + formatImageLine(image) + after));
};
