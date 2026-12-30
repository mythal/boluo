/* eslint-disable no-restricted-globals */
import generateWithBundleAnalyzer from '@next/bundle-analyzer';
import { type NextConfig } from 'next';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({
  path: ['.env.local', '.env'].flatMap((filename) => [
    path.join(__dirname, filename),
    path.join(__dirname, '../..', filename),
  ]),
  quiet: true,
});

const env = {
  BACKEND_URL: process.env.BACKEND_URL,
  APP_VERSION: process.env.APP_VERSION ?? process.env.GITHUB_SHA,
  ANALYZE: process.env.ANALYZE,
  DEV_ALLOWED_ORIGINS: process.env.DEV_ALLOWED_ORIGINS,
};

const withBundleAnalyzer = generateWithBundleAnalyzer({
  enabled: env.ANALYZE === 'true',
});

const rewrites = () => {
  return [
    {
      source: '/api/:path*',
      destination: `${env.BACKEND_URL}/api/:path*`,
    },
  ];
};

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: 'export',
  productionBrowserSourceMaps: true,
  rewrites: process.env.NODE_ENV === 'development' ? rewrites : undefined,
  turbopack: {
    // Remove the parser from `react-intl` to reduce the bundle size
    // https://formatjs.github.io/docs/guides/advanced-usage#react-intl-without-parser-40-smaller
    // https://github.com/vercel/next.js/issues/30434
    resolveAlias: {
      '@formatjs/icu-messageformat-parser': '@formatjs/icu-messageformat-parser/no-parser',
    },
  },
  devIndicators: false,
  agentRules: false,
  // https://nextjs.org/docs/app/api-reference/config/next-config-js/allowedDevOrigins
  allowedDevOrigins: env.DEV_ALLOWED_ORIGINS?.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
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
  env: {
    APP_VERSION: env.APP_VERSION,
  },
};
module.exports = withBundleAnalyzer(config);
