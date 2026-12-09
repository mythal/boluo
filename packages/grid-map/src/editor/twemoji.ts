const ZWJ = '\u{200D}';
const VARIATION_SELECTOR_16 = /\u{FE0F}/gu;

/** Like Twemoji, FE0F is dropped unless the sequence contains a ZWJ. */
export const twemojiName = (emoji: string): string => {
  const source = emoji.includes(ZWJ) ? emoji : emoji.replace(VARIATION_SELECTOR_16, '');
  return Array.from(source, (char) => char.codePointAt(0)!.toString(16)).join('-');
};

export const twemojiUrl = (baseUrl: string, emoji: string): string =>
  `${baseUrl}${twemojiName(emoji)}.svg`;

type Entry = HTMLImageElement | 'loading' | 'missing';

export class TwemojiCache {
  private readonly entries = new Map<string, Entry>();
  private readonly listeners = new Set<() => void>();
  private version = 0;

  constructor(private readonly baseUrl: string | undefined) {}

  get(emoji: string): HTMLImageElement | null {
    if (this.baseUrl == null) return null;
    const entry = this.entries.get(emoji);
    if (entry instanceof HTMLImageElement) return entry;
    if (entry == null) this.load(this.baseUrl, emoji);
    return null;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getVersion = (): number => this.version;

  private load(baseUrl: string, emoji: string) {
    this.entries.set(emoji, 'loading');
    const image = new Image();
    image.decoding = 'async';
    const settle = (entry: Entry) => {
      this.entries.set(emoji, entry);
      this.version += 1;
      for (const listener of this.listeners) listener();
    };
    image.onload = () => settle(image);
    image.onerror = () => settle('missing');
    image.src = twemojiUrl(baseUrl, emoji);
  }
}
