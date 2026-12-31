import type * as Y from 'yjs';
import { diffTexts } from './diff';
import { editAsUser } from './userEdit';

/** Changes only what differs, so that cursors and the edits of others elsewhere stay in place. */
export const replaceText = (ytext: Y.Text, text: string): void => {
  const changes = diffTexts(ytext.toJSON(), text);
  if (changes.length === 0) return;
  editAsUser(ytext, () => {
    // From the end, since each change moves what comes after it.
    for (const { from, to, insert } of changes.reverse()) {
      if (to > from) ytext.delete(from, to - from);
      if (insert !== '') ytext.insert(from, insert);
    }
  });
};
