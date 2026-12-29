export const normalizeName = (value: string): string => value.trim().normalize('NFC').toLowerCase();
