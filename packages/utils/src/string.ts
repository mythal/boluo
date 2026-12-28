export const splitByLine = (text: string): string[] => text.split(/\r?\n/);

export const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
