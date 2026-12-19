import { isApple } from '@boluo/utils/browser';

const apple = isApple();

export const KEY = apple
  ? { mod: '⌘', alt: '⌥', shift: '⇧', enter: '↵' }
  : { mod: 'Ctrl', alt: 'Alt', shift: 'Shift', enter: 'Enter' };

export const keyCombo = (...keys: string[]): string => keys.join(apple ? '' : ' + ');

/** Ctrl+Y is not a redo shortcut on Apple platforms. */
export const REDO_COMBOS: readonly (readonly string[])[] = apple
  ? [[KEY.mod, KEY.shift, 'Z']]
  : [
      [KEY.mod, KEY.shift, 'Z'],
      [KEY.mod, 'Y'],
    ];
