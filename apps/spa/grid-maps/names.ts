const NUMBERED = /^(.*) \((\d+)\)$/;

export const unusedName = (name: string, taken: Iterable<string>): string => {
  const used = new Set(taken);
  if (!used.has(name)) return name;
  const numbered = NUMBERED.exec(name);
  const base = numbered?.[1] ?? name;
  let n = numbered != null ? Number(numbered[2]) + 1 : 2;
  while (used.has(`${base} (${n})`)) n += 1;
  return `${base} (${n})`;
};
