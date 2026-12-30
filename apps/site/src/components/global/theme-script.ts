import { classifyLightOrDark, CONCRETE_THEMES } from '@boluo/theme';

export const PRERENDERED_THEME_CLASS = 'system light mode-light';

const lightThemes = CONCRETE_THEMES.filter((theme) => classifyLightOrDark(theme) === 'light');

export const setThemeBeforePaintScript = `(() => {
  const saved = /boluo-theme=(${CONCRETE_THEMES.join('|')})\\b/.exec(document.cookie)?.[1];
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = saved ?? (prefersDark ? 'dark' : 'light');
  const mode = ${JSON.stringify(lightThemes)}.includes(theme) ? 'mode-light' : 'mode-dark';
  document.documentElement.className = (saved ? '' : 'system ') + theme + ' ' + mode;
})()`;
