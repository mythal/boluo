import type { MouseEvent } from 'react';

/** For `onMouseDown`: pressing the element does not take the focus, or the keyboard of a phone. */
export const keepTextBoxFocused = (event: MouseEvent): void => event.preventDefault();
