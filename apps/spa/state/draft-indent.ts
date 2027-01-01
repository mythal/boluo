import * as L from 'list';
import { clampMessageIndent } from '@boluo/ui/chat/MessageIndentGuides';
import { canReadWhisper } from '../whisper-access';
import { type ChannelFilter, matchesFilter } from './channel-filter';
import type { MessageItem } from './channel.types';
import type { OptimisticMessage } from './channel.reducer';
import type { MessageStore } from './message-store';

export { clampMessageIndent };

export const DRAFT_INDENT_INHERIT_WINDOW_MS = 15 * 60 * 1000;
export const MANUAL_INDENT_LOCK_TIMEOUT_MS = 15 * 60 * 1000;

export interface DraftMode {
  inGame: boolean;
  isWhisper: boolean;
}

/** The level the user chose for drafts of one in-game mode, kept across messages. */
export interface ManualDraftIndent {
  indent: number;
  inGame: boolean;
  updatedAt: number;
}

/** The level settled for the current draft when it first got content. */
export type HeldDraftIndent =
  | { kind: 'MANUAL'; indent: number; inGame: boolean }
  | { kind: 'INHERITED'; indent: number; inGame: boolean; isWhisper: boolean };

export interface ResolvedDraftIndent {
  indent: number;
  isManuallyLocked: boolean;
  inGame: boolean;
}

export const equalResolvedDraftIndent = (a: ResolvedDraftIndent, b: ResolvedDraftIndent): boolean =>
  a.indent === b.indent && a.isManuallyLocked === b.isManuallyLocked && a.inGame === b.inGame;

export interface InheritedDraftIndentInput {
  lastVisibleMessage: MessageItem | null;
  draftInGame: boolean;
  draftIsWhisper: boolean;
  myUserId?: string;
  iAmMaster?: boolean;
  now?: number;
}

export const computeInheritedDraftIndent = ({
  lastVisibleMessage,
  draftInGame,
  draftIsWhisper,
  myUserId,
  iAmMaster = false,
  now = Date.now(),
}: InheritedDraftIndentInput): number => {
  if (lastVisibleMessage == null) return 0;
  const indent = clampMessageIndent(lastVisibleMessage.indent);
  if (indent <= 0) return 0;
  if ((lastVisibleMessage.inGame ?? false) !== draftInGame) return 0;
  if (lastVisibleMessage.whisperToUsers != null) {
    if (!draftIsWhisper || myUserId == null) return 0;
    const isReadable =
      lastVisibleMessage.senderId === myUserId ||
      canReadWhisper(lastVisibleMessage, { userId: myUserId, isMaster: iAmMaster });
    if (!isReadable) return 0;
  }
  const createdMs = Date.parse(lastVisibleMessage.created);
  if (!Number.isFinite(createdMs) || now - createdMs > DRAFT_INDENT_INHERIT_WINDOW_MS) {
    return 0;
  }
  return indent;
};

export const isHeldForMode = (held: HeldDraftIndent, mode: DraftMode): boolean =>
  held.inGame === mode.inGame && (held.kind === 'MANUAL' || held.isWhisper === mode.isWhisper);

const isManualIndentInEffect = (manual: ManualDraftIndent, mode: DraftMode, now: number): boolean =>
  manual.inGame === mode.inGame && now - manual.updatedAt <= MANUAL_INDENT_LOCK_TIMEOUT_MS;

export const resolveDraftIndent = ({
  held,
  manual,
  inheritedIndent,
  mode,
  now = Date.now(),
}: {
  held?: HeldDraftIndent;
  manual?: ManualDraftIndent;
  inheritedIndent: number;
  mode: DraftMode;
  now?: number;
}): ResolvedDraftIndent => {
  const { inGame } = mode;
  if (held != null && isHeldForMode(held, mode)) {
    return { indent: held.indent, isManuallyLocked: held.kind === 'MANUAL', inGame };
  }
  if (manual != null && isManualIndentInEffect(manual, mode, now)) {
    return { indent: manual.indent, isManuallyLocked: true, inGame };
  }
  return { indent: clampMessageIndent(inheritedIndent), isManuallyLocked: false, inGame };
};

export const findLastVisibleMessage = (
  messages: MessageStore,
  optimisticMessageMap: Record<string, OptimisticMessage>,
  filterType: ChannelFilter,
  showArchived: boolean,
): MessageItem | null => {
  const matches = (message: MessageItem): boolean =>
    (showArchived || !message.folded) && matchesFilter(filterType, message);

  let best: MessageItem | null = null;
  let bestPos = -Infinity;

  const ordered = messages.ordered;
  for (let i = L.length(ordered) - 1; i >= 0; i--) {
    const stored = L.nth(i, ordered);
    if (!stored) continue;
    const isShownOptimistically = optimisticMessageMap[stored.id]?.item.item.type === 'MESSAGE';
    if (!isShownOptimistically && matches(stored)) {
      best = stored;
      bestPos = stored.pos;
      break;
    }
  }

  for (const key in optimisticMessageMap) {
    const entry = optimisticMessageMap[key];
    if (entry == null || entry.item.item.type !== 'MESSAGE') continue;
    const candidate = entry.item.item;
    if (!matches(candidate)) continue;
    const pos = entry.item.optimisticPos;
    if (pos >= bestPos) {
      best = candidate;
      bestPos = pos;
    }
  }

  return best;
};
