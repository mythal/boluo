declare const variableLookupKeyBrand: unique symbol;

export type VariableLookupKey = string & {
  readonly [variableLookupKeyBrand]: true;
};

export type Variables = Readonly<Partial<Record<VariableLookupKey, number>>>;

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

export const buildVariables = <T extends Named>(
  entries: readonly T[],
  readValue: (entry: T) => number | undefined,
): Variables => {
  const variables: Partial<Record<VariableLookupKey, number>> = Object.create(null) as Partial<
    Record<VariableLookupKey, number>
  >;
  for (const entry of entries) {
    const value = readValue(entry);
    if (value === undefined) continue;
    for (const name of [entry.key, ...entry.aliases])
      variables[normalizeVariableLookupKey(name)] ??= value;
  }
  return variables;
};

export const lookupVariable = (variables: Variables, name: string): number | undefined => {
  const key = normalizeVariableLookupKey(name);
  return Object.prototype.hasOwnProperty.call(variables, key) ? variables[key] : undefined;
};
