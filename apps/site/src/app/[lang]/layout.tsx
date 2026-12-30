import { type Metadata, type Viewport } from 'next';
import type { ReactNode } from 'react';
import { ClientProviders } from '../../components/global/Providers';
import { ThemedDocument } from '../../components/global/ThemedDocument';
import '@boluo/tailwind-config';
import { isLocale, LOCALES } from '@boluo/locale';
import { notFound } from 'next/navigation';
import { getIntl } from '@boluo/locale/server';
import { loadSiteMessages } from '../../messages';
import { type Params } from '../../server';

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const intl = await getIntl(await params);
  const title = intl.formatMessage({ defaultMessage: 'Boluo' });

  return {
    title,
    description: intl.formatMessage({
      defaultMessage: 'A chat application designed specifically for playing RPGs.',
    }),
  };
}

export const viewport: Viewport = { colorScheme: 'light dark' };

export default async function RootLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<Params>;
}) {
  const { lang: locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }

  const messages = await loadSiteMessages(locale);
  return (
    <ThemedDocument lang={locale}>
      <ClientProviders locale={locale} messages={messages}>
        <div className="p-4 md:container md:mx-auto md:p-8">{children}</div>
        <div id="portal" />
      </ClientProviders>
    </ThemedDocument>
  );
}
export function generateStaticParams(): Params[] {
  return LOCALES.map((lang) => ({ lang }));
}
