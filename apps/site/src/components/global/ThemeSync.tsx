'use client';
import {
  clearWatchSystemTheme,
  getThemeFromCookie,
  setThemeToDom,
  watchSystemTheme,
} from '@boluo/theme';
import { useEffect } from 'react';

export const ThemeSync = () => {
  useEffect(() => {
    // Next.js renders pages that call `notFound()` in the browser, where `ThemeScript` does not run.
    const theme = getThemeFromCookie();
    if (theme != null) {
      setThemeToDom(theme);
    }
    watchSystemTheme();
    return clearWatchSystemTheme;
  }, []);
  return null;
};
