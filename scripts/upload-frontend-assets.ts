import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const CACHE_CONTROL = 'public, max-age=15552000, immutable';
const DEFAULT_CONCURRENCY = 16;
const MAX_ATTEMPTS = 3;

type UploadOptions = {
  assets: string;
  bucket: string;
  concurrency: number;
  prefix: string;
};

const CONTENT_TYPES = new Map([
  ['.avif', 'image/avif'],
  ['.css', 'text/css; charset=utf-8'],
  ['.gif', 'image/gif'],
  ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.jpeg', 'image/jpeg'],
  ['.jpg', 'image/jpeg'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.map', 'application/json; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.ts', 'text/plain; charset=utf-8'],
  ['.ttf', 'font/ttf'],
  ['.wasm', 'application/wasm'],
  ['.webp', 'image/webp'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
]);

export const contentTypeFor = (filename: string): string =>
  CONTENT_TYPES.get(path.extname(filename).toLowerCase()) ?? 'application/octet-stream';

export const objectKeyFor = (prefix: string, assetRoot: string, filename: string): string => {
  const normalizedPrefix = prefix.replace(/^\/+|\/+$/g, '');
  if (!normalizedPrefix || normalizedPrefix.split('/').some((part) => part === '..')) {
    throw new Error(`Unsafe R2 object prefix: ${prefix}`);
  }
  const relativePath = path.relative(assetRoot, filename).split(path.sep).join('/');
  if (
    !relativePath ||
    path.isAbsolute(relativePath) ||
    relativePath.split('/').some((part) => part === '..')
  ) {
    throw new Error(`Asset is outside its root: ${filename}`);
  }
  return `${normalizedPrefix}/${relativePath}`;
};

export const listFiles = async (directory: string): Promise<string[]> => {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((entry) => {
      const filename = path.join(directory, entry.name);
      return entry.isDirectory() ? listFiles(filename) : [filename];
    }),
  );
  return files.flat().sort();
};

const parseArguments = (argv: string[]): UploadOptions => {
  const values = new Map<string, string>();
  for (let index = 2; index < argv.length; index += 2) {
    const name = argv[index];
    const value = argv[index + 1];
    if (!name?.startsWith('--') || value === undefined) {
      throw new Error(`Invalid argument near ${name ?? '<end>'}`);
    }
    values.set(name.slice(2), value);
  }

  const assets = values.get('assets');
  const bucket = values.get('bucket');
  const prefix = values.get('prefix');
  const concurrency = Number(values.get('concurrency') ?? DEFAULT_CONCURRENCY);
  if (!assets || !bucket || !prefix || !Number.isSafeInteger(concurrency) || concurrency < 1) {
    throw new Error(
      'Usage: --assets <directory> --bucket <R2-bucket> --prefix <object-prefix> [--concurrency <count>]',
    );
  }
  return { assets: path.resolve(assets), bucket, concurrency, prefix };
};

export const objectUrlFor = (accountId: string, bucket: string, key: string): string => {
  const encodedKey = key.split('/').map(encodeURIComponent).join('/');
  return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/r2/buckets/${encodeURIComponent(bucket)}/objects/${encodedKey}`;
};

const requiredEnv = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
};

const wait = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const upload = async ({
  accountId,
  apiToken,
  assets,
  bucket,
  filename,
  prefix,
}: UploadOptions & { accountId: string; apiToken: string; filename: string }) => {
  const key = objectKeyFor(prefix, assets, filename);
  const url = objectUrlFor(accountId, bucket, key);
  const body = await readFile(filename);

  let lastError: Error | undefined;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Cache-Control': CACHE_CONTROL,
          'Content-Type': contentTypeFor(filename),
        },
        body,
      });
      if (response.ok) return;
      const details = (await response.text()).trim();
      const message = details
        ? `HTTP ${response.status} ${response.statusText}: ${details}`
        : `HTTP ${response.status} ${response.statusText}`;
      if (response.status >= 400 && response.status < 500 && response.status !== 429) {
        throw new Error(`Failed to upload ${key}: ${message}`);
      }
      lastError = new Error(message);
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      if (err.message.startsWith(`Failed to upload ${key}:`)) throw err;
      lastError = err;
    }
    if (attempt < MAX_ATTEMPTS) await wait(attempt * 500);
  }
  throw new Error(`Failed to upload ${key}: ${lastError?.message ?? 'unknown error'}`);
};

const main = async (): Promise<void> => {
  const options = parseArguments(process.argv);
  const accountId = requiredEnv('CLOUDFLARE_ACCOUNT_ID');
  const apiToken = requiredEnv('CLOUDFLARE_API_TOKEN');
  const files = await listFiles(options.assets);
  if (files.length === 0) throw new Error(`No frontend assets found in ${options.assets}`);

  let nextIndex = 0;
  let uploaded = 0;
  const workers = Array.from({ length: Math.min(options.concurrency, files.length) }, async () => {
    while (nextIndex < files.length) {
      const filename = files[nextIndex];
      nextIndex += 1;
      if (!filename) return;
      await upload({ ...options, accountId, apiToken, filename });
      uploaded += 1;
      if (uploaded % 25 === 0 || uploaded === files.length) {
        process.stdout.write(`Uploaded ${uploaded}/${files.length} frontend history files\n`);
      }
    }
  });
  await Promise.all(workers);
};

const scriptPath = process.argv[1];
if (scriptPath && import.meta.url === pathToFileURL(scriptPath).href) {
  await main();
}
