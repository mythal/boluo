// Lists the messages an app may show, so it can leave the others out of its pages.
// Usage, from the directory of the app: extract-app-messages.ts [--ignore <glob>]...
import { spawnSync } from 'node:child_process';

const sources = ['**/*.{ts,tsx}', '../../packages/**/*.{ts,tsx}'];
const ignored = [
  '**/{node_modules,out,.next,.open-next,dist,.turbo}/**/*',
  '**/*.d.ts',
  '**/*.{test,spec}.{ts,tsx}',
].flatMap((glob) => [glob, `../../${glob}`]);
ignored.push('../../packages/icons/{src,generated}/**/*');

const { status, error } = spawnSync(
  'formatjs',
  [
    'extract',
    ...sources,
    ...ignored.flatMap((glob) => ['--ignore', glob]),
    ...process.argv.slice(2),
    '--out-file',
    'generated/messages.json',
    '--format',
    'simple',
  ],
  { stdio: 'inherit' },
);
if (error) throw error;
process.exit(status ?? 1);
