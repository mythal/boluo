import { isApple } from './browser';

const apple = isApple();

export const KEY = apple
  ? { mod: '⌘', alt: '⌥', shift: '⇧', enter: '↵' }
  : { mod: 'Ctrl', alt: 'Alt', shift: 'Shift', enter: 'Enter' };

export const keyCombo = (...keys: string[]): string => keys.join(apple ? '' : ' + ');
