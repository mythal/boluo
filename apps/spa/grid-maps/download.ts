export const TWEMOJI_BASE_URL = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@v17.0.2/assets/svg/';

const REVOKE_DELAY_MS = 60_000;

export const downloadBlob = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Safari may still be reading the URL right after the click.
  window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
};
