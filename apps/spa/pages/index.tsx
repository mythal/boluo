import type { Locale } from '@boluo/types';
import Head from 'next/head';

const localeOf = (language: string): Locale => {
  if (/^ja/i.test(language)) return 'ja';
  if (/^zh-(tw|hk|mo|hant)/i.test(language)) return 'zh-TW';
  if (/^zh/i.test(language)) return 'zh-CN';
  return 'en';
};

const redirect = (toLocale: typeof localeOf) => {
  location.replace(`/${toLocale(navigator.language)}${location.hash}`);
};

// These functions run from their source text, so they cannot use imports or outer variables.
const inlineRedirectScript = `(${redirect.toString()})(${localeOf.toString()})`;

export default function Page() {
  return (
    <>
      <Head>
        <title>Boluo Chat</title>
        <link rel="icon" href="/favicon.ico" type="image/x-icon" />
        <meta
          name="description"
          content="A chat application designed specifically for playing RPGs."
        />
        <meta
          name="viewport"
          content="initial-scale=1, viewport-fit=cover, width=device-width"
        ></meta>
        <link rel="apple-touch-icon" href="/icons/app-180px.png"></link>
      </Head>
      <div className="animate-pulse p-8">Redirecting...</div>
      {/* eslint-disable-next-line @eslint-react/dom-no-dangerously-set-innerhtml */}
      <script dangerouslySetInnerHTML={{ __html: inlineRedirectScript }} />
    </>
  );
}
