import type { Locale, Theme } from '@boluo/types';

export type MessageSize = 'message-size-normal' | 'message-size-large';
export type ChannelLayout = 'irc-layout' | 'compact-layout';
export type InGameFont = 'in-game-serif' | 'in-game-sans-serif';

export type InGameKey = 'escape' | 'tab' | 'mod-i' | 'none';

export type DoublePinyinName = 'xiaohe' | 'ziranma' | 'microsoft';
/** How names in Chinese characters can be typed when looking for them. */
export type HanMatching = 'off' | 'pinyin' | DoublePinyinName | 'japanese';

export interface Settings {
  locale?: Locale;
  theme?: Theme;
  enterSend?: boolean;
  inGameKey?: InGameKey;
  hanMatching?: HanMatching;
  expandDice?: boolean;
  alignToBottom?: boolean;
  messageSize?: MessageSize;
  layout?: ChannelLayout;
  inGameFont?: InGameFont;
  customThemeCss?: string;
  customThemeEnabled?: boolean;
}

export const defaultSettings: Settings = {};

export const toSettings = (rawSettings: unknown): Settings => {
  if (!rawSettings || typeof rawSettings !== 'object') {
    return defaultSettings;
  }
  return rawSettings;
};
