export const newSeed = (): number[] =>
  Array.from({ length: 4 }, () => Math.floor(Math.random() * 256));

export const readNumber = (text: string): number | null =>
  /^\s*-?\d{1,6}\s*$/.test(text) ? Number(text) : null;
