import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { setThemeToDom, THEMES } from '@boluo/theme';
import { PRERENDERED_THEME_CLASS, setThemeBeforePaintScript } from './theme-script';

class FakeClassList {
  private readonly names = new Set(PRERENDERED_THEME_CLASS.split(' '));
  add = (name: string) => void this.names.add(name);
  remove = (name: string) => void this.names.delete(name);
  contains = (name: string) => this.names.has(name);
  toggle = (name: string, force: boolean) => (force ? this.add(name) : this.remove(name));
  toSorted = () => [...this.names].sort();
}

const fakePage = (cookie: string, prefersDark: boolean) => {
  const classList = new FakeClassList();
  const document = {
    cookie,
    documentElement: { classList, className: '' },
    querySelector: () => ({ content: '' }),
  };
  return { document, matchMedia: () => ({ matches: prefersDark }) };
};

const classesFromScript = (cookie: string, prefersDark: boolean) => {
  const page = fakePage(cookie, prefersDark);
  runInNewContext(setThemeBeforePaintScript, { window: page, document: page.document });
  return page.document.documentElement.className.split(' ').sort();
};

const classesFromSetThemeToDom = (theme: string, prefersDark: boolean) => {
  const page = fakePage('', prefersDark);
  Object.assign(globalThis, { window: page, document: page.document });
  setThemeToDom(theme);
  return page.document.documentElement.classList.toSorted();
};

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'window');
  Reflect.deleteProperty(globalThis, 'document');
});

for (const prefersDark of [false, true]) {
  const system = prefersDark ? 'dark' : 'light';

  for (const theme of THEMES) {
    test(`sets the same classes as setThemeToDom for ${theme} on a ${system} system`, () => {
      assert.deepEqual(
        classesFromScript(`a=1; boluo-theme=${theme}; b=2`, prefersDark),
        classesFromSetThemeToDom(theme, prefersDark),
      );
    });
  }

  test(`follows a ${system} system without a cookie`, () => {
    assert.deepEqual(
      classesFromScript('', prefersDark),
      classesFromSetThemeToDom('system', prefersDark),
    );
  });
}
