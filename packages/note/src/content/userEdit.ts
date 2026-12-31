import type * as Y from 'yjs';

/** The origin of what the user did outside of an editor. Open editors can undo it. */
export const USER_EDIT = Symbol('user edit');

export const editAsUser = (ytext: Y.Text, edit: () => void): void => {
  ytext.doc!.transact(edit, USER_EDIT);
};
