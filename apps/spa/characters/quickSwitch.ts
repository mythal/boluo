import type { Character } from '@boluo/api';
import { parseModifiers } from '@boluo/interpreter';
import { hasCommandSyntax } from '../interpreter/commandSyntax';
import { matchCharacters, shortestAbbreviation } from './match';
import { indexCharactersById } from './memberCharacter';
import type { ReadName } from '../names/nameUnits';

export const MAX_SHOWN_CANDIDATES = 5;

export type QuickSwitch =
  | { type: 'Match'; candidates: Character[]; selected: Character; query: string }
  | { type: 'Recent'; candidates: Character[]; selected: Character | undefined };

export interface QuickSwitchContext {
  activeCharacters: readonly Character[];
  getIdsByRecency: () => readonly string[];
  draftCharacterId: string | null;
  defaultId: string | null;
  readName: ReadName;
}

const quickSwitchText = (source: string): string | null => {
  const { rest, as, isRoll, isWhisper } = parseModifiers(source);
  const isNamingTemporaryCharacter = as && as.target == null;
  // After `.h`, a name says who to whisper to.
  if (isRoll || isWhisper || isNamingTemporaryCharacter) return null;
  const text = rest.trimStart();
  const isPastAbbreviation = /\s$|\n/.test(text);
  return text === '' || isPastAbbreviation || hasCommandSyntax(text) ? null : text;
};

export const resolveQuickSwitch = (
  source: string,
  { activeCharacters, getIdsByRecency, draftCharacterId, defaultId, readName }: QuickSwitchContext,
): QuickSwitch | null => {
  const text = quickSwitchText(source);
  if (text == null) return null;
  if (/^[;；]+$/.test(text)) {
    const byId = indexCharactersById(activeCharacters);
    const ids = new Set(getIdsByRecency());
    if (defaultId != null) ids.add(defaultId);
    const candidates = [...ids]
      .flatMap((id) => (id === draftCharacterId ? [] : (byId.get(id) ?? [])))
      .slice(0, MAX_SHOWN_CANDIDATES);
    if (candidates.length === 0) return null;
    return { type: 'Recent', candidates, selected: candidates[text.length - 1] };
  }
  const candidates = matchCharacters(text, activeCharacters, readName);
  const [selected] = candidates;
  return selected == null ? null : { type: 'Match', candidates, selected, query: text };
};

const canBeTyped = (text: string): boolean => {
  const isConfirmedEarly = /[;；]/.test(text);
  return !isConfirmedEarly && quickSwitchText(text) === text;
};

export const quickSwitchHints = (
  quickSwitch: QuickSwitch,
  limit: number,
  readName: ReadName,
): Array<{ character: Character; typed: string | null }> =>
  quickSwitch.candidates.slice(0, limit).map((character, index) => ({
    character,
    typed:
      quickSwitch.type === 'Recent'
        ? ';'.repeat(index + 1)
        : shortestAbbreviation(
            character,
            quickSwitch.query,
            quickSwitch.candidates,
            readName,
            canBeTyped,
          ),
  }));

export const splitQuickSwitchConfirmation = (
  source: string,
): { query: string; type: QuickSwitch['type'] } | null => {
  const query = source.slice(0, -1);
  if (/[;；]$/.test(source)) return { query, type: 'Match' };
  if (/[;；][ \u3000]$/.test(source)) return { query, type: 'Recent' };
  return null;
};

export const removeQuickSwitchText = (query: string): string => {
  const text = quickSwitchText(query);
  return text == null ? query : query.slice(0, query.length - text.length);
};
