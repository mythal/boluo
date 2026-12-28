const ENCODED_CHARACTER =
  /%[CD][\dA-F]%[89AB][\dA-F]|%E[\dA-F](?:%[89AB][\dA-F]){2}|%F[0-7](?:%[89AB][\dA-F]){3}/gi;
const VISIBLE = /^[\p{L}\p{N}\p{M}\p{P}\p{S}]$/u;
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\u2800]/u;
// Right-to-left letters would change the order of what is around them.
const RIGHT_TO_LEFT =
  /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFE\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;
const DETACHED_MARKS = /(^|[^\p{L}\p{N}\p{M}])(\p{M}+)/gu;

const decodeCharacter = (encoded: string): string => {
  let character: string;
  try {
    character = decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
  const isReadable =
    VISIBLE.test(character) && !INVISIBLE.test(character) && !RIGHT_TO_LEFT.test(character);
  return isReadable ? character : encoded;
};

/** For display only. */
export const readableUrl = (url: string): string => {
  const origin = /^https?:\/\/[^/?#]*/i.exec(url)?.[0];
  if (origin === undefined) return url;
  const rest = url
    .slice(origin.length)
    .replace(ENCODED_CHARACTER, decodeCharacter)
    .replace(DETACHED_MARKS, (_, before: string, marks: string) => before + encodeURI(marks));
  return origin + rest;
};
