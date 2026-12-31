const isUnsafeInFileName = (char: string) =>
  char.charCodeAt(0) < 0x20 || '\\/:*?"<>|'.includes(char);

/** Replaces what some file systems refuse. */
export const safeFileName = (name: string, fallback: string): string =>
  Array.from(name, (char) => (isUnsafeInFileName(char) ? '_' : char))
    .join('')
    .trim() || fallback;

export const showFileSize = (size: number): string => {
  if (size < 1024) return `${size} Byte`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KiB`;
  if (size < 1024 * 1024 * 1024) return `${Math.round(size / 1024 / 1024)} MiB`;
  return `${Math.round(size / 1024 / 1024 / 1024)} GB`;
};
