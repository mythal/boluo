import type { DoublePinyinName } from '@boluo/settings';

interface Scheme {
  /** Finals by key. `ü` is written as `v`, and a final with the key of its own letter is left out. */
  finals: Readonly<Record<string, string>>;
  /** Whether `an` is typed as `o` or `a` and the key of `an`, instead of being spelled out. */
  usesKeysAfterVowel: boolean;
}

const SCHEMES: Record<DoublePinyinName, Scheme> = {
  xiaohe: {
    // prettier-ignore
    finals: {
      q: 'iu', w: 'ei', r: 'uan', t: 'ue ve', y: 'un', o: 'uo', p: 'ie',
      s: 'ong iong', d: 'ai', f: 'en', g: 'eng', h: 'ang', j: 'an', k: 'ing uai', l: 'iang uang',
      z: 'ou', x: 'ia ua', c: 'ao', v: 'ui', b: 'in', n: 'iao', m: 'ian',
    },
    usesKeysAfterVowel: false,
  },
  ziranma: {
    // prettier-ignore
    finals: {
      q: 'iu', w: 'ia ua', r: 'uan', t: 'ue ve', y: 'ing uai', o: 'uo', p: 'un',
      s: 'ong iong', d: 'iang uang', f: 'en', g: 'eng', h: 'ang', j: 'an', k: 'ao', l: 'ai',
      z: 'ei', x: 'ie', c: 'iao', v: 'ui', b: 'ou', n: 'in', m: 'ian',
    },
    usesKeysAfterVowel: false,
  },
  microsoft: {
    // prettier-ignore
    finals: {
      q: 'iu', w: 'ia ua', r: 'uan er', t: 'ue ve', y: 'uai v', o: 'uo', p: 'un',
      s: 'ong iong', d: 'iang uang', f: 'en', g: 'eng', h: 'ang', j: 'an', k: 'ao', l: 'ai', ';': 'ing',
      z: 'ei', x: 'ie', c: 'iao', v: 'ui ue ve', b: 'ou', n: 'in', m: 'ian',
    },
    usesKeysAfterVowel: true,
  },
};

const INITIAL_KEYS: Partial<Record<string, string>> = { zh: 'v', ch: 'i', sh: 'u' };

const SYLLABLE_WITHOUT_INITIAL = /^(ai?|ang?|ao|e[inr]?|eng|ou?)$/;

export const createDoublePinyin = (name: DoublePinyinName) => {
  const { finals, usesKeysAfterVowel } = SCHEMES[name];
  const keysByFinal = new Map<string, string[]>();
  for (const [key, typedFinals] of Object.entries(finals)) {
    for (const final of typedFinals.split(' ')) {
      keysByFinal.set(final, [...(keysByFinal.get(final) ?? []), key]);
    }
  }
  const keysOf = (final: string): string[] =>
    keysByFinal.get(final) ?? (/^[aeiouv]$/.test(final) ? [final] : []);

  const typeWithoutInitial = (final: string): string[] => {
    const vowel = final[0]!;
    if (!usesKeysAfterVowel && final.length === 2) return [final];
    const prefixes = usesKeysAfterVowel ? ['o', vowel] : [vowel];
    return prefixes.flatMap((prefix) => keysOf(final).map((key) => prefix + key));
  };

  const typeSyllable = (syllable: string): string[] => {
    if (SYLLABLE_WITHOUT_INITIAL.test(syllable)) return typeWithoutInitial(syllable);
    const [, initial = '', final = ''] = /^([zcs]h|[^aeiouv])(.+)$/.exec(syllable) ?? [];
    return keysOf(final).map((key) => (INITIAL_KEYS[initial] ?? initial) + key);
  };

  return (syllable: string): string[] => {
    // A semicolon confirms what is typed so far, so only the initial is left of `ing` on that key.
    const typed = typeSyllable(syllable).map((keys) => keys.replace(';', ''));
    // Interjections like `hng` cannot be typed in these schemes.
    return typed.length > 0 ? [...new Set(typed)] : [syllable];
  };
};
