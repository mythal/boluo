import { spriteContext } from './canvas';

const ZWJ = '\u{200D}';
const VARIATION_SELECTOR_16 = /\u{FE0F}/gu;

/** Like Twemoji, FE0F is dropped unless the sequence contains a ZWJ. */
export const twemojiName = (emoji: string): string => {
  const source = emoji.includes(ZWJ) ? emoji : emoji.replace(VARIATION_SELECTOR_16, '');
  return Array.from(source, (char) => char.codePointAt(0)!.toString(16)).join('-');
};

export const twemojiUrl = (baseUrl: string, emoji: string): string =>
  `${baseUrl}${twemojiName(emoji)}.svg`;

const TWEMOJI_BITMAP_SIZE = 128;

const loadTwemoji = async (url: string): Promise<HTMLCanvasElement> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Twemoji request failed: ${response.status}`);
  // Firefox 162 draws viewBox-only SVGs at half width on canvas.
  const svg = new DOMParser().parseFromString(
    await response.text(),
    'image/svg+xml',
  ).documentElement;
  if (!(svg instanceof SVGSVGElement)) throw new Error('Expected a Twemoji SVG');
  svg.setAttribute('width', String(TWEMOJI_BITMAP_SIZE));
  svg.setAttribute('height', String(TWEMOJI_BITMAP_SIZE));
  const source = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
  const image = new Image();
  const objectUrl = URL.createObjectURL(source);
  try {
    image.src = objectUrl;
    await image.decode();
    // Pre-rasterize the SVG once so pan/zoom blits a bitmap instead of re-rasterizing vectors.
    const canvas = document.createElement('canvas');
    canvas.width = TWEMOJI_BITMAP_SIZE;
    canvas.height = TWEMOJI_BITMAP_SIZE;
    const ctx = spriteContext(canvas);
    if (ctx == null) throw new Error('Could not create 2D context for Twemoji');
    ctx.drawImage(image, 0, 0, TWEMOJI_BITMAP_SIZE, TWEMOJI_BITMAP_SIZE);
    return canvas;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};

type Entry = HTMLCanvasElement | 'loading' | 'missing';

export class TwemojiCache {
  private readonly entries = new Map<string, Entry>();
  private readonly listeners = new Set<() => void>();
  private version = 0;

  constructor(private readonly baseUrl: string | undefined) {}

  get(emoji: string): HTMLCanvasElement | null {
    if (this.baseUrl == null) return null;
    const entry = this.entries.get(emoji);
    if (entry != null && entry !== 'loading' && entry !== 'missing') return entry;
    if (entry == null) this.load(this.baseUrl, emoji);
    return null;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getVersion = (): number => this.version;

  /** Resolves once nothing is loading, or after `timeoutMs`, whichever comes first. */
  settled(timeoutMs: number): Promise<void> {
    const loading = () => [...this.entries.values()].includes('loading');
    if (!loading()) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        unsubscribe();
        resolve();
      };
      const timer = setTimeout(done, timeoutMs);
      const unsubscribe = this.subscribe(() => {
        if (!loading()) done();
      });
    });
  }

  private load(baseUrl: string, emoji: string) {
    this.entries.set(emoji, 'loading');
    const settle = (entry: Entry) => {
      this.entries.set(emoji, entry);
      this.version += 1;
      for (const listener of this.listeners) listener();
    };
    void loadTwemoji(twemojiUrl(baseUrl, emoji)).then(settle, () => settle('missing'));
  }
}
