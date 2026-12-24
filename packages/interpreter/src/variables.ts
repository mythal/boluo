declare const variableLookupKeyBrand: unique symbol;

export type VariableLookupKey = string & {
  readonly [variableLookupKeyBrand]: true;
};

export type Variables = Readonly<Partial<Record<VariableLookupKey, number>>>;

const HALFWIDTH_PUNCTUATION: Record<string, string> = { '：': ':', '（': '(', '）': ')' };

// Tells apart names that differ only in fullwidth or halfwidth punctuation.
export const normalizeVariableSpelling = (name: string): VariableLookupKey =>
  name.trim().normalize('NFC').toLowerCase() as VariableLookupKey;

// Normalize for matching; preserve the original spelling for display and creation.
export const normalizeVariableLookupKey = (name: string): VariableLookupKey =>
  normalizeVariableSpelling(name).replace(
    /[：（）]/g,
    (char) => HALFWIDTH_PUNCTUATION[char]!,
  ) as VariableLookupKey;

export const lookupVariable = (variables: Variables, name: string): number | undefined => {
  for (const key of [normalizeVariableSpelling(name), normalizeVariableLookupKey(name)]) {
    if (Object.prototype.hasOwnProperty.call(variables, key)) return variables[key];
  }
  return undefined;
};
