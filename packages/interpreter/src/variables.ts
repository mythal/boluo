declare const variableLookupKeyBrand: unique symbol;

export type VariableLookupKey = string & {
  readonly [variableLookupKeyBrand]: true;
};

export type NameTable<T> = Readonly<Partial<Record<VariableLookupKey, T>>>;

export type Variables = NameTable<number>;

const HALFWIDTH_PUNCTUATION: Record<string, string> = { '：': ':', '（': '(', '）': ')' };

// Normalize for matching; preserve the original spelling for display and creation.
export const normalizeVariableLookupKey = (name: string): VariableLookupKey =>
  name
    .trim()
    .normalize('NFC')
    .toLowerCase()
    .replace(/[：（）]/g, (char) => HALFWIDTH_PUNCTUATION[char]!) as VariableLookupKey;

interface Named {
  key: string;
  aliases: readonly string[];
}

export const findByVariableName = <T extends Named>(
  entries: readonly T[],
  name: string,
): T | undefined => {
  const lookupKey = normalizeVariableLookupKey(name);
  return entries.find((entry) =>
    [entry.key, ...entry.aliases].some((name) => normalizeVariableLookupKey(name) === lookupKey),
  );
};

/** The first entry with a name takes it, even if it has no value. */
export const buildVariables = <T extends Named, V>(
  entries: readonly T[],
  readValue: (entry: T) => V | undefined,
): NameTable<V> => {
  const variables = Object.create(null) as Partial<Record<VariableLookupKey, V>>;
  for (const entry of entries) {
    const value = readValue(entry);
    for (const name of [entry.key, ...entry.aliases]) {
      const key = normalizeVariableLookupKey(name);
      if (!(key in variables)) variables[key] = value;
    }
  }
  return variables;
};

export const lookupVariable = <V>(variables: NameTable<V>, name: string): V | undefined => {
  const key = normalizeVariableLookupKey(name);
  return Object.prototype.hasOwnProperty.call(variables, key) ? variables[key] : undefined;
};

export const readVariable = (variables: Variables, name: string): number | undefined => {
  const value = lookupVariable(variables, name);
  return Number.isFinite(value) ? value : undefined;
};

export const sameName = (a: string, b: string): boolean =>
  normalizeVariableLookupKey(a) === normalizeVariableLookupKey(b);
