import { setThemeBeforePaintScript } from './theme-script';

export const ThemeScript = () => (
  // eslint-disable-next-line @eslint-react/dom-no-dangerously-set-innerhtml -- a constant string
  <script dangerouslySetInnerHTML={{ __html: setThemeBeforePaintScript }} />
);
