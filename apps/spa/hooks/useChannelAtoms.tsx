import { createComposeIssuesAtom, type ComposeIssue } from '../state/compose-issues';
import { useMember } from './useMember';
import { createNameHelpAtoms, type NameHelpAtoms } from '../state/name-help';
import {
  createWhisperHelpAtoms,
  UNLOADED_WHISPER_MEMBERS,
  type WhisperHelpAtoms,
  type WhisperMembers,
} from '../state/whisper-help';
import { type CommandHelpAtoms, createCommandHelpAtoms } from '../state/command-help';
import { createStateHelpAtoms, type StateHelpAtoms } from '../state/state-help';
import { recentStateKeysAtomFamily } from '../counters/recent-states';
import { type ComposeHelpAtoms, createComposeHelpAtoms } from '../state/compose-help';
import type { createRecentIdsAtomFamily } from '../state/recent-ids';
import { usePortrayableCharacters } from './usePortrayableCharacters';
import {
  type Atom,
  atom,
  type Getter,
  type PrimitiveAtom,
  useAtomValue,
  type WritableAtom,
} from 'jotai';
import { atomWithStorage, selectAtom, unwrap } from 'jotai/utils';
import { createContext, use, useLayoutEffect, useMemo, useRef } from 'react';
import { asyncParse } from '../interpreter/async-parse';
import {
  composeInitialParseResult,
  parseModifiers,
  type WhisperRecipients,
  type AsTarget,
  type ParseResult,
} from '@boluo/interpreter';
import type { MemberWithUser } from '@boluo/api';
import type { ComposeActionUnion } from '../state/compose.actions';
import {
  checkCompose,
  type ComposeError,
  type ComposeReducerContext,
  type ComposeState,
  resolveComposeIndent,
} from '../state/compose.reducer';
import {
  equalResolvedDraftIndent,
  findLastVisibleMessage,
  type ResolvedDraftIndent,
} from '../state/draft-indent';
import type { ChannelFilter } from '../state/channel-filter';
import { chatAtom } from '../state/chat.atoms';
import { useChannelComposeAtom } from '../state/compose.atoms';
import { usePaneSlotContext } from '../state/view.context';
import { resolveSpeakerMode } from '../characters/resolveSpeaker';

import { useComposeCountersAtoms } from '../counters/useComposeCountersAtom';
import { buildDraftNameEnv } from '../counters/parse-env';
import type { ComposeCountersState, SpeakerCountersState, CommandIssue } from '../counters/types';
import { prepareCounterPreview, resolveCommandIssue } from '../counters/prepare-preview';
import type { CallablePresets } from '../presets/lookup';
import { createCallablePresetsAtom } from '../state/callable-presets';
import { recentPresetKeysAtomFamily } from '../presets/recentPresets';
import type { SpacePresetsState } from '../presets/types';
import { useSpacePresetsAtom } from '../presets/useSpacePresetsAtom';

export type ChannelSidePanelState = 'NONE' | 'MEMBER_LIST' | 'SEARCH';

export interface ScrollToMessageRequest {
  messageId: string;
  archived: boolean;
  inGame: boolean;
  /** The position of the message, used for locating in the list */
  pos: number;
}

export type ComposeParseResult = ParseResult & {
  source: string;
};

export interface ChannelAtoms
  extends NameHelpAtoms, WhisperHelpAtoms, CommandHelpAtoms, StateHelpAtoms, ComposeHelpAtoms {
  composeIssuesAtom: Atom<ComposeIssue[]>;
  composeStashToastIdAtom: PrimitiveAtom<string | null>;
  sendingAtom: PrimitiveAtom<boolean>;
  countersStateAtom: Atom<ComposeCountersState>;
  speakerCountersAtom: Atom<SpeakerCountersState>;
  spacePresetsAtom: Atom<SpacePresetsState>;
  callablePresetsAtom: Atom<CallablePresets>;
  commandIssueAtom: Atom<CommandIssue | null>;
  composeAtom: WritableAtom<ComposeState, [ComposeActionUnion], void>;
  checkComposeAtom: Atom<ComposeError | null>;
  parsedAtom: Atom<ComposeParseResult>;
  composeFocusedAtom: Atom<boolean>;
  isActionAtom: Atom<boolean>;
  hasMediaAtom: Atom<boolean>;
  selfPreviewNamePanelOpenAtom: PrimitiveAtom<boolean>;
  selfPreviewNameElementAtom: PrimitiveAtom<HTMLElement | null>;
  selfPreviewDraftHistoryOpenAtom: PrimitiveAtom<boolean>;
  selfPreviewHideAtAtom: PrimitiveAtom<number | null>;
  selfPreviewHoverAtom: PrimitiveAtom<boolean>;
  selfPreviewShouldHoldAtom: Atom<boolean>;
  selfPreviewVisibleAtom: Atom<boolean>;
  isComposeEmptyAtom: Atom<boolean>;
  broadcastAtom: Atom<boolean>;
  asTargetTextAtom: Atom<string>;
  asTargetAtom: Atom<AsTarget | null>;
  isWhisperAtom: Atom<boolean>;
  whisperMembersAtom: PrimitiveAtom<WhisperMembers>;
  lastWhisperRecipientsAtom: PrimitiveAtom<WhisperRecipients>;
  inGameAtom: Atom<boolean>;
  draftIndentAtom: Atom<ResolvedDraftIndent>;
  isEditingAtom: Atom<boolean>;
  filterAtom: PrimitiveAtom<ChannelFilter>;
  showArchivedAtom: PrimitiveAtom<boolean>;
  sidePanelStateAtom: PrimitiveAtom<ChannelSidePanelState>;
  scrollToMessageAtom: PrimitiveAtom<ScrollToMessageRequest | null>;
  /** Incremented when the user sends a new message, asking the chat list to return to the bottom. */
  followBottomRequestAtom: PrimitiveAtom<number>;
  highlightMessageAtom: PrimitiveAtom<string | null>;
  undoableArchiveMessageIdAtom: PrimitiveAtom<string | null>;
  defaultDiceFaceRef: React.RefObject<number>;
}

export const ChannelAtomsContext = createContext<ChannelAtoms | null>(null);

const useRecentIdsAtom = (
  family: ReturnType<typeof createRecentIdsAtomFamily>,
  spaceId: string | undefined,
  userId: string | undefined,
): Atom<string[]> =>
  useMemo(
    () => (spaceId == null || userId == null ? atom([]) : family({ spaceId, userId })),
    [family, spaceId, userId],
  );

export const useMakeChannelAtoms = (
  channelId: string,
  characterName: string,
  defaultInGame: boolean,
  defaultDiceFace: number,
): ChannelAtoms => {
  const { instanceId, isolated } = usePaneSlotContext();
  if (instanceId == null) {
    throw new Error('ChatPaneChannel must be rendered inside a PaneProvider');
  }
  const defaultDiceFaceRef = useRef(defaultDiceFace);
  useLayoutEffect(() => {
    defaultDiceFaceRef.current = defaultDiceFace;
  }, [defaultDiceFace]);
  const composeSessionAtom = useChannelComposeAtom(channelId, instanceId, isolated);
  const { countersStateAtom, speakerCountersAtom } = useComposeCountersAtoms(
    composeSessionAtom,
    defaultInGame,
  );
  const member = useMember();
  const spacePresetsAtom = useSpacePresetsAtom(member?.space.spaceId);
  const checkComposeAtom: Atom<ComposeError | null> = useMemo(
    () => selectAtom(composeSessionAtom, checkCompose(characterName, defaultInGame)),
    [characterName, composeSessionAtom, defaultInGame],
  );
  const atoms: Omit<
    ChannelAtoms,
    | 'composeAtom'
    | 'checkComposeAtom'
    | 'countersStateAtom'
    | 'speakerCountersAtom'
    | 'spacePresetsAtom'
    | 'callablePresetsAtom'
    | 'inGameAtom'
    | 'draftIndentAtom'
    | 'defaultDiceFaceRef'
    | 'composeIssuesAtom'
    | keyof NameHelpAtoms
    | keyof WhisperHelpAtoms
    | keyof CommandHelpAtoms
    | keyof StateHelpAtoms
    | keyof ComposeHelpAtoms
  > = useMemo(() => {
    const sourceAtom = atom((get) => get(composeSessionAtom).source);
    const editingAtom = atom((get) => get(composeSessionAtom).edit != null);
    const initialParseResult: ComposeParseResult = {
      ...composeInitialParseResult,
      source: '',
    };
    const cachedParseResultRef = { current: initialParseResult };
    // The atom read functions below run in the jotai store, not during
    // render, so capturing and mutating the refs there is safe.
    /* eslint-disable react-hooks/refs */
    const unwrappedParsedAtom = unwrap(
      atom(async (get, { signal }): Promise<ComposeParseResult> => {
        const source = get(sourceAtom);
        const editing = get(editingAtom);
        const loadState = get(countersStateAtom);
        const spacePresets = get(spacePresetsAtom);
        const result = await asyncParse(
          {
            source,
            defaultDiceFace: defaultDiceFaceRef.current,
            ...buildDraftNameEnv(loadState, spacePresets),
          },
          signal,
        );
        const prepared = prepareCounterPreview(result, {
          source,
          editing,
          loadState,
        });
        return {
          ...prepared.parsed,
          source,
        };
      }),
      (previous) => previous ?? initialParseResult,
    );
    const parsedAtom = atom((get) => {
      try {
        cachedParseResultRef.current = get(unwrappedParsedAtom);
      } catch {
        // Keep the last successful parse result if parsing fails.
      }
      return cachedParseResultRef.current;
    });
    /* eslint-enable react-hooks/refs */
    const commandIssueAtom = atom((get): CommandIssue | null =>
      resolveCommandIssue(
        get(sourceAtom),
        get(editingAtom),
        get(countersStateAtom),
        get(spacePresetsAtom),
      ),
    );
    const asTargetAtom = selectAtom(composeSessionAtom, ({ source }) => {
      try {
        return parseModifiers(source).asTarget;
      } catch {
        return null;
      }
    });
    const asTargetTextAtom = atom((get) => {
      const target = get(asTargetAtom);
      if (target == null) return '';
      if (target.type === 'CharacterReference') return `@${target.identifier}`;
      return target.type === 'DefaultCharacter' ? '@' : target.name;
    });
    const broadcastAtom = selectAtom(parsedAtom, ({ broadcast }) => broadcast);
    const isActionAtom = selectAtom(parsedAtom, ({ isAction }) => isAction);
    const hasMediaAtom = selectAtom(composeSessionAtom, ({ media }) => media != null);
    const isEditingAtom = selectAtom(composeSessionAtom, ({ edit }) => edit != null);
    const isWhisperAtom = selectAtom(parsedAtom, ({ whisper }) => whisper != null);
    const composeFocusedAtom = selectAtom(composeSessionAtom, ({ focused }) => focused);
    const isComposeEmptyAtom = atom((get) => {
      const compose = get(composeSessionAtom);
      const hasMedia = get(hasMediaAtom);
      return compose.source.trim().length === 0 && !hasMedia;
    });
    const selfPreviewNamePanelOpenAtom = atom<boolean>(false);
    const selfPreviewDraftHistoryOpenAtom = atom<boolean>(false);
    const selfPreviewHideAtAtom = atom<number | null>(null);
    const selfPreviewHoverAtom = atom<boolean>(false);
    const selfPreviewShouldHoldAtom = atom((get) => {
      const focused = get(composeFocusedAtom);
      const isComposeEmpty = get(isComposeEmptyAtom);
      const namePanelOpen = get(selfPreviewNamePanelOpenAtom);
      const draftHistoryOpen = get(selfPreviewDraftHistoryOpenAtom);
      const isEditing = get(isEditingAtom);
      const hovering = get(selfPreviewHoverAtom);
      return (
        !isComposeEmpty || focused || namePanelOpen || draftHistoryOpen || isEditing || hovering
      );
    });
    const selfPreviewVisibleAtom = atom((get) => {
      if (get(selfPreviewShouldHoldAtom)) return true;
      const hideAt = get(selfPreviewHideAtAtom);
      if (hideAt == null) return true;
      return hideAt > Date.now();
    });
    return {
      composeStashToastIdAtom: atom<string | null>(null),
      parsedAtom,
      commandIssueAtom,
      sendingAtom: atom(false),
      isActionAtom,
      asTargetTextAtom,
      asTargetAtom,
      hasMediaAtom,
      broadcastAtom,
      isWhisperAtom,
      whisperMembersAtom: atom(UNLOADED_WHISPER_MEMBERS),
      composeFocusedAtom,
      isEditingAtom,
      isComposeEmptyAtom,
      selfPreviewNamePanelOpenAtom,
      selfPreviewNameElementAtom: atom<HTMLElement | null>(null),
      selfPreviewDraftHistoryOpenAtom,
      selfPreviewHideAtAtom,
      selfPreviewHoverAtom,
      selfPreviewShouldHoldAtom,
      selfPreviewVisibleAtom,
      lastWhisperRecipientsAtom: atomWithStorage<WhisperRecipients>(
        `${channelId}:last-whisper-recipients`,
        { usernames: [], excludesMaster: false },
      ),
      filterAtom: atomWithStorage<ChannelFilter>(`${channelId}:filter`, 'ALL'),
      showArchivedAtom: atomWithStorage(`${channelId}:show-archived`, false),
      sidePanelStateAtom: atom<ChannelSidePanelState>('NONE'),
      scrollToMessageAtom: atom<ScrollToMessageRequest | null>(null),
      followBottomRequestAtom: atom(0),
      highlightMessageAtom: atom<string | null>(null),
      undoableArchiveMessageIdAtom: atom<string | null>(null),
    };
  }, [channelId, composeSessionAtom, countersStateAtom, spacePresetsAtom]);
  const originalMessageInGameAtom = useMemo(
    () =>
      selectAtom(
        composeSessionAtom,
        ({ originalMessageAttribution }) => originalMessageAttribution?.inGame,
      ),
    [composeSessionAtom],
  );
  const inGameAtom = useMemo(
    () =>
      atom((read) => {
        const parsed = read(atoms.parsedAtom);
        const originalMessageInGame = read(originalMessageInGameAtom);
        return resolveSpeakerMode({
          defaultInGame,
          parsedInGame: parsed.inGame,
          asTarget: parsed.asTarget,
          originalMessageAttribution:
            originalMessageInGame == null ? undefined : { inGame: originalMessageInGame },
        }).inGame;
      }),
    [atoms.parsedAtom, defaultInGame, originalMessageInGameAtom],
  );
  const spaceId = member?.space.spaceId;
  const userId = member?.user.id;
  const iAmMaster = member?.channel.isMaster ?? false;
  const { draftIndentAtom, composeAtom } = useMemo(() => {
    const lastVisibleMessageAtom = atom((read) => {
      const channel = read(chatAtom).channels[channelId];
      if (channel == null) return null;
      return findLastVisibleMessage(
        channel.messages,
        channel.optimisticMessageMap,
        read(atoms.filterAtom),
        read(atoms.showArchivedAtom),
      );
    });
    const readContext = (read: Getter): ComposeReducerContext => ({
      lastVisibleMessage: read(lastVisibleMessageAtom),
      defaultInGame,
      myUserId: userId,
      iAmMaster,
      now: Date.now(),
    });
    // `parsedAtom` lags behind the source, so the mode must not come from it.
    const resolvedAtom = atom((read) =>
      resolveComposeIndent(read(composeSessionAtom), readContext(read)),
    );
    const composeAtom = atom(
      (read) => read(composeSessionAtom),
      (read, set, action: ComposeActionUnion) => set(composeSessionAtom, action, readContext(read)),
    );
    return {
      draftIndentAtom: selectAtom(resolvedAtom, (value) => value, equalResolvedDraftIndent),
      composeAtom,
    };
  }, [
    atoms.filterAtom,
    atoms.showArchivedAtom,
    channelId,
    composeSessionAtom,
    defaultInGame,
    iAmMaster,
    userId,
  ]);
  const { activeCharacters, resolve: resolveCharacter } = usePortrayableCharacters(spaceId);
  const nickname = member?.user.nickname ?? '';
  const channelCharacterId = member?.channel.characterId ?? null;
  const speakerOptions = useMemo(
    () => ({
      nickname,
      defaultInGame,
      channelCharacterId,
      channelCharacterName: characterName,
      resolveCharacter,
    }),
    [nickname, defaultInGame, channelCharacterId, characterName, resolveCharacter],
  );
  const whisperHelpAtoms = useMemo(
    () =>
      createWhisperHelpAtoms(
        {
          composeAtom,
          composeFocusedAtom: atoms.composeFocusedAtom,
          whisperMembersAtom: atoms.whisperMembersAtom,
        },
        speakerOptions,
      ),
    [composeAtom, atoms.composeFocusedAtom, atoms.whisperMembersAtom, speakerOptions],
  );
  const composeIssuesAtom = useMemo(
    () =>
      createComposeIssuesAtom(
        {
          composeAtom,
          checkComposeAtom,
          commandIssueAtom: atoms.commandIssueAtom,
          sendingAtom: atoms.sendingAtom,
          whisperMembersAtom: atoms.whisperMembersAtom,
        },
        speakerOptions,
      ),
    [
      composeAtom,
      checkComposeAtom,
      atoms.commandIssueAtom,
      atoms.sendingAtom,
      atoms.whisperMembersAtom,
      speakerOptions,
    ],
  );
  const callablePresetsAtom = useMemo(
    () => createCallablePresetsAtom(speakerCountersAtom, spacePresetsAtom),
    [speakerCountersAtom, spacePresetsAtom],
  );
  const recentPresetKeysAtom = useRecentIdsAtom(recentPresetKeysAtomFamily, spaceId, userId);
  const commandHelpAtoms = useMemo(
    () =>
      createCommandHelpAtoms(
        {
          composeAtom,
          composeFocusedAtom: atoms.composeFocusedAtom,
          callablePresetsAtom,
          recentPresetKeysAtom,
        },
        speakerOptions,
      ),
    [
      composeAtom,
      atoms.composeFocusedAtom,
      callablePresetsAtom,
      recentPresetKeysAtom,
      speakerOptions,
    ],
  );
  const recentStateKeysAtom = useRecentIdsAtom(recentStateKeysAtomFamily, spaceId, userId);
  const stateHelpAtoms = useMemo(
    () =>
      createStateHelpAtoms({
        composeAtom,
        composeFocusedAtom: atoms.composeFocusedAtom,
        speakerCountersAtom,
        callablePresetsAtom,
        recentStateKeysAtom,
      }),
    [
      composeAtom,
      atoms.composeFocusedAtom,
      speakerCountersAtom,
      callablePresetsAtom,
      recentStateKeysAtom,
    ],
  );
  const nameHelpAtoms = useMemo(
    () =>
      createNameHelpAtoms(
        {
          composeAtom,
          composeFocusedAtom: atoms.composeFocusedAtom,
          isComposeEmptyAtom: atoms.isComposeEmptyAtom,
          namePanelOpenAtom: atoms.selfPreviewNamePanelOpenAtom,
        },
        spaceId == null || userId == null
          ? null
          : { channelId, spaceId, userId, activeCharacters, speakerOptions },
      ),
    [
      composeAtom,
      atoms.composeFocusedAtom,
      atoms.isComposeEmptyAtom,
      atoms.selfPreviewNamePanelOpenAtom,
      channelId,
      spaceId,
      userId,
      activeCharacters,
      speakerOptions,
    ],
  );
  const composeHelpAtoms = useMemo(
    () => createComposeHelpAtoms(whisperHelpAtoms, commandHelpAtoms, stateHelpAtoms, nameHelpAtoms),
    [commandHelpAtoms, nameHelpAtoms, stateHelpAtoms, whisperHelpAtoms],
  );
  return {
    ...atoms,
    ...nameHelpAtoms,
    ...whisperHelpAtoms,
    ...commandHelpAtoms,
    ...stateHelpAtoms,
    ...composeHelpAtoms,
    checkComposeAtom,
    composeAtom,
    countersStateAtom,
    speakerCountersAtom,
    spacePresetsAtom,
    callablePresetsAtom,
    inGameAtom,
    draftIndentAtom,
    defaultDiceFaceRef,
    composeIssuesAtom,
  };
};

export const useChannelAtoms = (): ChannelAtoms => {
  const atoms = use(ChannelAtomsContext);
  if (atoms == null) {
    throw new Error('Access channel atoms outside context');
  }
  return atoms;
};
