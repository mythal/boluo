import type { InGameKey } from '@boluo/settings';

export const DEFAULT_IN_GAME_KEY: InGameKey = 'escape';

type KeyPress = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

export const isInGameKeyPress = (
  inGameKey: InGameKey,
  { key, ctrlKey, metaKey, altKey, shiftKey }: KeyPress,
): boolean => {
  switch (inGameKey) {
    case 'escape':
      return key === 'Escape';
    case 'tab':
      // Shift+Tab stays available for leaving the text box with the keyboard.
      return key === 'Tab' && !ctrlKey && !metaKey && !altKey && !shiftKey;
    case 'mod-i':
      return key.toLowerCase() === 'i' && ctrlKey !== metaKey && !altKey && !shiftKey;
    case 'none':
      return false;
  }
};
