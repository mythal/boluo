import type { EntryMetadata } from '@boluo/api';
import { normalizeVariableLookupKey } from '@boluo/interpreter';
import type { IntlShape } from 'react-intl';

// Keep these client-side constraints aligned with the server's Entry metadata validators.
export const ENTRY_DISPLAY_NAME_MAX_LENGTH = 32;
export const ENTRY_KEY_MAX_LENGTH = 64;
export const MAX_ENTRY_ALIASES = 4;

export const truncateUnicode = (value: string, maxLength: number): string =>
  Array.from(value).slice(0, maxLength).join('');

export const normalizeEntryDisplayName = (displayName: string): string =>
  displayName.trim().normalize('NFC');

export const entryLabel = (entry: { key: string; displayName: string }): string =>
  entry.displayName.trim() || entry.key;

export const isValidEntryDisplayName = (displayName: string): boolean => {
  const length = Array.from(normalizeEntryDisplayName(displayName)).length;
  return length <= ENTRY_DISPLAY_NAME_MAX_LENGTH;
};

export const isValidEntryKey = (key: string): boolean => {
  const normalizedKey = key.trim();
  const length = Array.from(normalizedKey).length;
  return (
    length >= 1 &&
    length <= ENTRY_KEY_MAX_LENGTH &&
    /^[\p{L}\p{N}\p{M}\p{So}.。_%?？:：、・—()（）-]+$/u.test(normalizedKey)
  );
};

export const collectOtherScopeIdentifiers = (
  entries: readonly Pick<EntryMetadata, 'id' | 'key' | 'aliases'>[],
  excludeEntryId?: string | null,
): Set<string> => {
  const used = new Set<string>();
  for (const entry of entries) {
    if (excludeEntryId != null && entry.id === excludeEntryId) continue;
    used.add(normalizeVariableLookupKey(entry.key));
    for (const alias of entry.aliases) {
      if (alias.trim() !== '') used.add(normalizeVariableLookupKey(alias));
    }
  }
  return used;
};

export const hasEntryKeyConflict = ({
  key,
  savedKey,
  aliases,
  otherIdentifiers,
}: {
  key: string;
  savedKey: string | undefined;
  aliases: readonly string[];
  otherIdentifiers: ReadonlySet<string>;
}): boolean => {
  const isRenamed = key !== savedKey;
  const lookupKey = normalizeVariableLookupKey(key);
  return (
    isRenamed &&
    (otherIdentifiers.has(lookupKey) ||
      aliases.some((alias) => normalizeVariableLookupKey(alias) === lookupKey))
  );
};

export const entryAliasIssue = (
  intl: IntlShape,
  {
    alias,
    key,
    aliases,
    otherIdentifiers,
    isValid,
    invalidMessage,
  }: {
    alias: string;
    key: string;
    aliases: readonly string[];
    otherIdentifiers: ReadonlySet<string>;
    isValid: (alias: string) => boolean;
    invalidMessage: string;
  },
): string | null => {
  if (aliases.length >= MAX_ENTRY_ALIASES) {
    return intl.formatMessage(
      { defaultMessage: 'Maximum of {max} aliases reached.' },
      { max: MAX_ENTRY_ALIASES },
    );
  }
  if (!isValid(alias)) return invalidMessage;
  const lookupKey = normalizeVariableLookupKey(alias);
  const inUse =
    otherIdentifiers.has(lookupKey) ||
    [key, ...aliases].some((name) => normalizeVariableLookupKey(name) === lookupKey);
  return inUse
    ? intl.formatMessage({ defaultMessage: 'This identifier is already in use.' })
    : null;
};

export const sortEntries = <T extends Pick<EntryMetadata, 'pos'>>(
  entries: readonly T[] | undefined,
): T[] => [...(entries ?? [])].sort((a, b) => a.pos - b.pos);
