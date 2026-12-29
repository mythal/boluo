const FORUM_ORIGIN = 'https://zh.mythal.net';

export const resolveTrustedNextUrl = (next: string | null, siteOrigin: string): string | null => {
  if (next == null || next.trim() === '') return null;
  let url: URL;
  try {
    url = new URL(next, siteOrigin);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  return url.origin === siteOrigin || url.origin === FORUM_ORIGIN ? url.href : null;
};
