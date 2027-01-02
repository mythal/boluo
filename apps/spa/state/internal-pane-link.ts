import { decodePaneToken, type PaneData } from './pane-specs';

const SINGLE_PANE_KEYS = ['m', 's', 't'] as const;

const isBoluoMirrorHost = (hostname: string): boolean =>
  hostname === 'boluo.chat' ||
  hostname.endsWith('.boluo.chat') ||
  hostname === 'boluochat.com' ||
  hostname.endsWith('.boluochat.com');

const normalizeBoluoMirrorHost = (hostname: string): string => {
  if (hostname === 'boluochat.com') return 'boluo.chat';
  if (hostname.endsWith('.boluochat.com')) {
    return `${hostname.slice(0, -'.boluochat.com'.length)}.boluo.chat`;
  }
  return hostname;
};

const isEquivalentOrigin = (url: URL, currentOrigin: string): boolean => {
  if (url.origin === currentOrigin) return true;
  let current: URL;
  try {
    current = new URL(currentOrigin);
  } catch {
    return false;
  }
  if (url.protocol !== current.protocol || url.port !== current.port) return false;
  if (!isBoluoMirrorHost(url.hostname) || !isBoluoMirrorHost(current.hostname)) return false;
  return normalizeBoluoMirrorHost(url.hostname) === normalizeBoluoMirrorHost(current.hostname);
};

/**
 * Recognizes a same-origin (or Boluo mirror domain) URL pointing to a single valid pane inside
 * `currentSpaceId`. Returns `null` for external links, other spaces, multi-pane layouts, or
 * invalid tokens.
 */
export const parseInternalPaneLink = (
  href: string,
  currentOrigin: string,
  currentSpaceId: string | undefined,
): PaneData | null => {
  if (currentSpaceId == null) return null;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (!isEquivalentOrigin(url, currentOrigin)) return null;
  const hash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
  if (hash === '') return null;
  const params = new URLSearchParams(hash);
  if (params.get('route') !== currentSpaceId) return null;
  if (params.getAll('mb').some((value) => value !== '')) return null;

  const tokens: string[] = [];
  for (const key of SINGLE_PANE_KEYS) {
    for (const value of params.getAll(key)) {
      if (value !== '') tokens.push(value);
    }
  }
  if (tokens.length !== 1) return null;
  const pane = decodePaneToken(tokens[0], currentSpaceId);
  if (pane == null) return null;
  if ('spaceId' in pane && pane.spaceId !== currentSpaceId) return null;
  return pane;
};
