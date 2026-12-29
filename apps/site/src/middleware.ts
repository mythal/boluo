import { narrowLocale, LOCALES } from '@boluo/locale';
import { type Locale } from '@boluo/types';
import Negotiator from 'negotiator';
import { type NextRequest, NextResponse } from 'next/server';

function getLocale(request: NextRequest): Locale {
  // From cookie
  const langCookieItem = request.cookies.get('boluo-locale');
  if (langCookieItem != null) {
    const locale = narrowLocale(langCookieItem.value);
    if (locale != null) {
      return locale;
    }
  }

  // From accept-language header
  const accptLanguage = request.headers.get('accept-language') ?? 'en';
  const negotiator = new Negotiator({ headers: { 'accept-language': accptLanguage } });
  for (const language of negotiator.languages()) {
    const locale = narrowLocale(language);
    if (locale != null) {
      return locale;
    }
  }
  // Default to English
  return 'en';
}

const isLocale = (locale: string = ''): locale is Locale =>
  (LOCALES as readonly string[]).includes(locale);

const IS_STATIC_FILES = /^\/\w+\.(png|ico|svg)/;
const PRODUCTION_WORKER_HOSTNAME = 'boluo-site.mythal.workers.dev';
const WORKERS_DEV_SUFFIX = '.workers.dev';
const PRODUCTION_BACKEND_URL = 'https://production.boluochat.com';
const STAGING_BACKEND_URL = 'https://boluo-server-staging.fly.dev';

function getBackendUrl(request: NextRequest): string {
  // Fly.io and local development explicitly provide their backend URL.
  // Cloudflare does not, so preview versions can be selected by hostname.
  // eslint-disable-next-line no-restricted-globals
  const configuredBackendUrl = process.env.BACKEND_URL;
  if (configuredBackendUrl) {
    return configuredBackendUrl;
  }

  const hostname = request.nextUrl.hostname;
  if (hostname === PRODUCTION_WORKER_HOSTNAME || !hostname.endsWith(WORKERS_DEV_SUFFIX)) {
    return PRODUCTION_BACKEND_URL;
  }
  return STAGING_BACKEND_URL;
}

// Keep the Edge Middleware convention until OpenNext supports Next.js' Node.js Proxy runtime.
export function middleware(request: NextRequest): NextResponse | void {
  const pathname = request.nextUrl.pathname;
  if (pathname.startsWith('/api')) {
    const backendUrl = getBackendUrl(request);
    const url = new URL(backendUrl + pathname + request.nextUrl.search, request.url);

    // eslint-disable-next-line no-restricted-globals, turbo/no-undeclared-env-vars
    const backEndApp = process.env.FLY_BACKEND_APP_NAME;
    const hostInHeader = request.headers.get('host');
    if (backEndApp && hostInHeader) {
      // fly-replay
      // https://fly.io/docs/networking/dynamic-request-routing/
      // https://community.fly.io/t/cacheable-fly-replay-and-better-subdomain-routing/24665
      const response = NextResponse.redirect(url);
      response.headers.set('fly-replay', `app=${backEndApp}`);
      response.headers.set('fly-replay-cache', `${hostInHeader}/api/*`);
      response.headers.set('fly-replay-cache-ttl-secs', '60');
      return response;
    }
    return NextResponse.rewrite(url);
  }
  if (IS_STATIC_FILES.test(pathname) || pathname.startsWith('/docs/')) {
    return;
  }
  const firstSegment = pathname.split('/')[1];
  if (isLocale(firstSegment)) {
    return;
  }
  const url = new URL(`/${getLocale(request)}${pathname}`, request.url);
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ['/((?!_next).*)'],
};
