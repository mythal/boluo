import { type FC } from 'react';
import type { ChildrenProps } from '@boluo/types';
import { PRERENDERED_THEME_CLASS } from './theme-script';
import { ThemeScript } from './ThemeScript';
import { ThemeSync } from './ThemeSync';

interface Props extends ChildrenProps {
  lang: string;
}

export const ThemedDocument: FC<Props> = ({ lang, children }) => (
  <html lang={lang} className={PRERENDERED_THEME_CLASS} suppressHydrationWarning>
    <head>
      <ThemeScript />
    </head>
    <body className="bg-surface-canvas text-text-primary">
      <ThemeSync />
      {children}
    </body>
  </html>
);
