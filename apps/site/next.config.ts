/* eslint-disable no-restricted-globals */
import path from 'path';
import withBundleAnalyzer from '@next/bundle-analyzer';
import { type NextConfig } from 'next';
import dotenv from 'dotenv';

dotenv.config({
  path: ['.env.local', '.env'].flatMap((filename) => [
    path.join(__dirname, filename),
    path.join(__dirname, '../..', filename),
  ]),
  quiet: true,
});

const env = {
  APP_VERSION: process.env.APP_VERSION ?? process.env.GITHUB_SHA,
  ANALYZE: process.env.ANALYZE,
  DEV_ALLOWED_ORIGINS: process.env.DEV_ALLOWED_ORIGINS,
};

const root = path.join(__dirname, '../..');

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: 'standalone',
  productionBrowserSourceMaps: true,
  agentRules: false,
  // https://nextjs.org/docs/app/api-reference/config/next-config-js/allowedDevOrigins
  allowedDevOrigins: env.DEV_ALLOWED_ORIGINS?.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  turbopack: {
    // Workaround for https://github.com/vercel/next.js/issues/81628
    root,
    // `react-intl` without parser
    // https://formatjs.io/docs/guides/advanced-usage#react-intl-without-parser-40-smaller
    // https://github.com/vercel/next.js/issues/30434
    resolveAlias: {
      '@formatjs/icu-messageformat-parser': '@formatjs/icu-messageformat-parser/no-parser',
    },
  },
  experimental: {
    agentUpgrade: false,
    agentFeedback: false,
    swcPlugins: [
      [
        '@swc/plugin-formatjs',
        {
          idInterpolationPattern: '[sha512:contenthash:base64:6]',
          ast: true,
        },
      ],
    ],
  },
  outputFileTracingRoot: root,
  env: {
    APP_VERSION: env.APP_VERSION,
  },
};

if (env.ANALYZE === 'true') {
  module.exports = withBundleAnalyzer()(config);
} else {
  module.exports = config;
}
