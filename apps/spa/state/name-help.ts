import type { Character } from '@boluo/api';
import { shallowEqual } from '@boluo/utils/equal';
import { atom, type Atom, type Getter, type WritableAtom } from 'jotai';
import { atomWithStorage, selectAtom } from 'jotai/utils';
import { collectSpokenCharacterIds } from '../characters/characterHistory';
import { getAsTargetText } from '../characters/directory';
import {
  type QuickSwitch,
  removeQuickSwitchText,
  resolveQuickSwitch,
  splitQuickSwitchConfirmation,
} from '../characters/quickSwitch';
import { indexCharactersById } from '../characters/memberCharacter';
import { recentCharacterIdsAtomFamily } from '../characters/recentCharacters';
import { resolveDraftSpeaker, type SpeakerOptions } from '../characters/resolveSpeaker';
import { nameReaderAtom } from './name-reader';
import { chatAtom } from './chat.atoms';
import type { ComposeActionUnion } from './compose.actions';
import type { ComposeState } from './compose.reducer';
import { createSeenSuggestionAtoms, type MarkSeenAtom } from './seen-suggestion';

export const quickSwitchEnabledAtom = atomWithStorage('boluo:quick-character-switch', true);

interface QuickSwitchOffer {
  quickSwitch: QuickSwitch;
  source: string;
  isDraftInGame: boolean;
}

export type NameHelp = ({ type: 'QuickSwitch' } & QuickSwitchOffer) | { type: 'ChooseName' };

export interface NameHelpAtoms {
  nameHelpAtom: Atom<NameHelp | null>;
  markQuickSwitchSeenAtom: MarkSeenAtom;
  lastSpokenCharacterAtom: Atom<Character | null>;
  dismissNamePromptAtom: WritableAtom<null, [], void>;
  switchCharacterAtom: WritableAtom<null, [Character], void>;
  tryConfirmQuickSwitchAtom: WritableAtom<null, [written: string], boolean>;
}

interface Sources {
  composeAtom: WritableAtom<ComposeState, [ComposeActionUnion], void>;
  composeFocusedAtom: Atom<boolean>;
  isComposeEmptyAtom: Atom<boolean>;
  namePanelOpenAtom: Atom<boolean>;
}

interface Options {
  channelId: string;
  spaceId: string;
  userId: string;
  activeCharacters: readonly Character[] | undefined;
  speakerOptions: SpeakerOptions;
}

const selectDraft = ({
  source,
  edit,
  composingAt,
  originalMessageAttribution,
  isSpeakerChosenForDraft,
  namePrompt,
}: ComposeState) => ({
  source,
  edit,
  composingAt,
  originalMessageAttribution,
  isSpeakerChosenForDraft,
  namePrompt,
});
type Draft = ReturnType<typeof selectDraft>;

export const createNameHelpAtoms = (
  { composeAtom, composeFocusedAtom, isComposeEmptyAtom, namePanelOpenAtom }: Sources,
  options: Options | null,
): NameHelpAtoms => {
  const { markSeenAtom, isSeenAtom } = createSeenSuggestionAtoms(composeAtom);
  const draftAtom = selectAtom(composeAtom, selectDraft, shallowEqual);
  const isCaretAtEndAtom = atom((get) => {
    const { source, range } = get(composeAtom);
    return range.every((position) => position === source.length);
  });

  const characterHistoryAtom = selectAtom(
    chatAtom,
    (chat) =>
      options == null ? [] : collectSpokenCharacterIds(chat, options.channelId, options.userId),
    shallowEqual,
  );

  const recentIdsAtom = atom((get): string[] => {
    if (options == null) return [];
    const { spaceId, userId } = options;
    return [
      ...get(recentCharacterIdsAtomFamily({ spaceId, userId })),
      ...get(characterHistoryAtom),
    ];
  });

  const findQuickSwitch = (get: Getter, draft: Draft): QuickSwitchOffer | null => {
    if (options?.activeCharacters == null || draft.edit != null) return null;
    if (!get(quickSwitchEnabledAtom)) return null;
    const { activeCharacters, speakerOptions } = options;
    const { speaker } = resolveDraftSpeaker(draft, speakerOptions);
    const quickSwitch = resolveQuickSwitch(draft.source, {
      activeCharacters,
      getIdsByRecency: () => get(recentIdsAtom),
      draftCharacterId: speaker.characterId,
      defaultId: speakerOptions.channelCharacterId,
      readName: get(nameReaderAtom).readName,
    });
    if (quickSwitch == null) return null;
    const isWritingMessage = quickSwitch.type === 'Match' && draft.isSpeakerChosenForDraft;
    if (isWritingMessage) return null;
    return { quickSwitch, source: draft.source, isDraftInGame: speaker.inGame };
  };

  const findConfirmed = (get: Getter, draft: Draft) => {
    const confirmation = splitQuickSwitchConfirmation(draft.source);
    if (confirmation == null) return null;
    const { query, type } = confirmation;
    const offered = findQuickSwitch(get, { ...draft, source: query });
    if (offered?.quickSwitch.type !== type || offered.quickSwitch.selected == null) return null;
    // Text typed out of game is mostly chat, where `ok;` should not switch the speaker by surprise.
    const mustBeSeenFirst = type === 'Match' && !offered.isDraftInGame;
    if (mustBeSeenFirst && !get(isSeenAtom)({ source: query, caret: query.length })) return null;
    return { character: offered.quickSwitch.selected, query };
  };

  const isNameMissing = ({ speakerOptions }: Options, draft: Draft): boolean => {
    const { speaker, issue } = resolveDraftSpeaker(draft, speakerOptions);
    return (
      speaker.inGame &&
      speaker.name === '' &&
      speaker.characterId == null &&
      issue?.reason !== 'Loading'
    );
  };

  const switchAction = (
    { speakerOptions }: Options,
    character: Character,
    query: string,
    written: string,
  ): ComposeActionUnion => ({
    type: 'quickSwitch',
    payload: {
      target: getAsTargetText(character, speakerOptions.channelCharacterId),
      rest: removeQuickSwitchText(query),
      written,
    },
  });

  return {
    nameHelpAtom: atom((get): NameHelp | null => {
      if (options == null || get(isComposeEmptyAtom) || get(namePanelOpenAtom)) return null;
      const draft = get(draftAtom);
      const isFocused = get(composeFocusedAtom);
      if (!isFocused && draft.namePrompt !== 'Shown') return null;
      const offer = findQuickSwitch(get, draft);
      if (offer != null) {
        const canBeConfirmed = isFocused && get(isCaretAtEndAtom);
        return canBeConfirmed ? { type: 'QuickSwitch', ...offer } : null;
      }
      if (draft.namePrompt === 'Dismissed' || !isNameMissing(options, draft)) return null;
      const isSwitchComing = draft.composingAt != null && findConfirmed(get, draft) != null;
      if (isSwitchComing) return null;
      return { type: 'ChooseName' };
    }),
    markQuickSwitchSeenAtom: markSeenAtom,
    lastSpokenCharacterAtom: atom((get) => {
      const characters = indexCharactersById(options?.activeCharacters);
      const id = get(recentIdsAtom).find((id) => characters.has(id));
      return id == null ? null : (characters.get(id) ?? null);
    }),
    dismissNamePromptAtom: atom(null, (get, set) => {
      if (options == null) return;
      const draft = get(draftAtom);
      if (draft.namePrompt !== 'Shown' && !isNameMissing(options, draft)) return;
      set(composeAtom, { type: 'dismissNamePrompt', payload: {} });
    }),
    switchCharacterAtom: atom(null, (get, set, character: Character) => {
      if (options == null) return;
      const { source } = get(composeAtom);
      set(composeAtom, switchAction(options, character, source, source));
    }),
    tryConfirmQuickSwitchAtom: atom(null, (get, set, written: string) => {
      if (options == null) return false;
      const confirmed = findConfirmed(get, { ...get(draftAtom), source: written });
      if (confirmed == null) return false;
      set(composeAtom, switchAction(options, confirmed.character, confirmed.query, written));
      return true;
    }),
  };
};
