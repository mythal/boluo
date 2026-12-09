import { twemojiName } from '../text';

/** `baseUrl` is where Twemoji SVGs are served from, e.g. `/twemoji/svg/`. */
export const twemojiUrl = (baseUrl: string, emoji: string): string =>
  `${baseUrl}${twemojiName(emoji)}.svg`;

type Entry = HTMLImageElement | 'loading' | 'missing';

/**
 * Loads Twemoji images on demand for canvas drawing, as an external store: the version
 * changes whenever an image finishes loading, so that the canvas can redraw.
 * Without a base URL, and for emoji Twemoji does not have (yet), nothing is loaded and
 * the system font is used instead.
 */
export class TwemojiCache {
  private readonly entries = new Map<string, Entry>();
  private readonly listeners = new Set<() => void>();
  private version = 0;

  constructor(private readonly baseUrl: string | undefined) {}

  /** The loaded image, or `null` while loading or when unavailable. */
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
