import type { ClientEvent } from '@boluo/api';
import { shallowEqual } from '@boluo/utils/equal';
import { type Atom, type Getter, type Setter, atom } from 'jotai';
import { atomFamily } from 'jotai-family';
import { selectAtom } from 'jotai/utils';
import { AWARENESS_REFRESH_MS } from '../awareness/publisher';
import { type AwarenessEntry, awarenessTargetAtomFamily } from '../awareness/store';
import { chatAtom, connectionStateAtom } from '../state/chat.atoms';
import {
  type ChannelPingState,
  type ChannelPingTarget,
  DEFAULT_PING_EMOJI,
  type PingEmoji,
  normalizeSenderFields,
  parseChannelPingState,
} from './codec';
import {
  CHANNEL_PING_COOLDOWN_MS,
  CHANNEL_PING_KEY,
  CHANNEL_PING_STRONG_MS,
  CHANNEL_PING_TOTAL_MS,
} from './constants';

type TimerHandle = ReturnType<typeof setTimeout>;

export type ChannelPingPhase = 'strong' | 'linger';

export interface SelfChannelPing {
  readonly state: ChannelPingState;
  readonly startedAt: number;
  readonly expiresAt: number;
}

export interface ChannelPingEntry {
  /** Unique token `${connectionId}:${state.id}` for deduplicating dismissals. */
  readonly token: string;
  readonly senderId: string;
  readonly isSelf: boolean;
  readonly state: ChannelPingState;
  readonly firstSeenAt: number;
  readonly phase: ChannelPingPhase;
  readonly dismissed: boolean;
}

export interface MessagePingSender {
  readonly senderId: string;
  readonly senderName?: string;
  readonly senderColor?: string;
  readonly senderColorSeed?: string;
  readonly isSelf: boolean;
  readonly emoji: PingEmoji;
}

export interface MessagePing {
  readonly messageId: string;
  readonly phase: ChannelPingPhase;
  readonly senders: readonly MessagePingSender[];
  readonly expiresAt: number;
}

export interface ChannelPingInputs {
  readonly awareness: readonly AwarenessEntry[];
  readonly selfPing: SelfChannelPing | null;
  readonly dismissed: ReadonlySet<string>;
  readonly clock: number;
  readonly whisperIds: readonly string[];
}

export interface ChannelPingProjection {
  readonly entries: readonly ChannelPingEntry[];
  readonly nextTransitionAt: number | null;
}

interface HeldSelfPing extends SelfChannelPing {
  refreshTimer: TimerHandle | null;
  expireTimer: TimerHandle;
}

interface SelfPingRuntime {
  readonly heldSelf: Map<string, HeldSelfPing>;
  readonly dirtyChannels: Set<string>;
  nextId: number;
  lastSentAt: number;
}

const SELF_CONNECTION_ID = '__self__';

const EMPTY_AWARENESS: readonly AwarenessEntry[] = [];
const EMPTY_TOKENS: ReadonlySet<string> = new Set();
const EMPTY_IDS: readonly string[] = [];
const EMPTY_ENTRIES: readonly ChannelPingEntry[] = [];

const EMPTY_INPUTS: ChannelPingInputs = {
  awareness: EMPTY_AWARENESS,
  selfPing: null,
  dismissed: EMPTY_TOKENS,
  clock: 0,
  whisperIds: EMPTY_IDS,
};

const EMPTY_PROJECTION: ChannelPingProjection = {
  entries: EMPTY_ENTRIES,
  nextTransitionAt: null,
};

const makeToken = (connectionId: string, id: number): string => `${connectionId}:${id}`;

export interface ChannelPingTransport {
  readonly send: (channelId: string, state: ChannelPingState | null) => void;
}

/**
 * Optional transport override (primarily for tests). Wrapped in an object so
 * Jotai never interprets the callback as a functional atom state updater.
 */
export const channelPingTransportAtom = atom<ChannelPingTransport | null>(null);

const sendChannelPing = (get: Getter, channelId: string, state: ChannelPingState | null): void => {
  const customTransport = get(channelPingTransportAtom);
  if (customTransport != null) {
    customTransport.send(channelId, state);
    return;
  }
  const connectionState = get(connectionStateAtom);
  if (connectionState.type !== 'CONNECTED') return;
  const socket = connectionState.connection;
  if (socket.readyState !== WebSocket.OPEN) return;
  const event: ClientEvent = {
    type: 'AWARENESS',
    target: channelId,
    key: CHANNEL_PING_KEY,
    state,
  };
  socket.send(JSON.stringify(event));
};

const runtimeAtom = atom<SelfPingRuntime>(() => ({
  heldSelf: new Map(),
  dirtyChannels: new Set(),
  nextId: 0,
  lastSentAt: -Infinity,
}));

const selfPingPrimitiveFamily = atomFamily((_channelId: string) =>
  atom<SelfChannelPing | null>(null),
);

export const selfPingAtomFamily: (channelId: string) => Atom<SelfChannelPing | null> =
  selfPingPrimitiveFamily;

const dismissedTokensAtomFamily = atomFamily((_channelId: string) =>
  atom<ReadonlySet<string>>(EMPTY_TOKENS),
);

export const channelPingClockAtomFamily = atomFamily((_channelId: string) => atom(0));

const clearSelfTimers = (entry: HeldSelfPing): void => {
  if (entry.refreshTimer != null) clearTimeout(entry.refreshTimer);
  clearTimeout(entry.expireTimer);
  entry.refreshTimer = null;
};

/** Stops a held self ping and clears it locally; `notify` also withdraws it from peers. */
const dropSelfPing = (
  get: Getter,
  set: Setter,
  channelId: string,
  entry: HeldSelfPing,
  notify: boolean,
): void => {
  clearSelfTimers(entry);
  get(runtimeAtom).heldSelf.delete(channelId);
  if (notify) sendChannelPing(get, channelId, null);
  set(selfPingPrimitiveFamily(channelId), null);
};

const scheduleSelfRefresh = (entry: HeldSelfPing, channelId: string, set: Setter): void => {
  const remaining = entry.expiresAt - Date.now();
  if (remaining <= AWARENESS_REFRESH_MS) return;
  entry.refreshTimer = setTimeout(() => {
    entry.refreshTimer = null;
    set(refreshSelfPingAtom, { channelId, id: entry.state.id });
  }, AWARENESS_REFRESH_MS);
};

const refreshSelfPingAtom = atom(
  null,
  (get, set, { channelId, id }: { channelId: string; id: number }) => {
    const runtime = get(runtimeAtom);
    const current = runtime.heldSelf.get(channelId);
    if (current?.state.id !== id || current.expiresAt <= Date.now()) return;
    sendChannelPing(get, channelId, current.state);
    scheduleSelfRefresh(current, channelId, set);
  },
);

const expireSelfPingAtom = atom(
  null,
  (get, set, { channelId, id }: { channelId: string; id: number }) => {
    const runtime = get(runtimeAtom);
    const current = runtime.heldSelf.get(channelId);
    if (current?.state.id !== id) return;
    dropSelfPing(get, set, channelId, current, true);
  },
);

export const toggleChannelPingAtom = atom(
  null,
  (get, set, { channelId, target }: { channelId: string; target: ChannelPingTarget }): void => {
    const runtime = get(runtimeAtom);
    const now = Date.now();
    const existing = runtime.heldSelf.get(channelId);
    const emoji = target.emoji ?? DEFAULT_PING_EMOJI;
    if (
      existing != null &&
      existing.expiresAt > now &&
      existing.state.messageId === target.messageId &&
      (target.emoji == null || existing.state.emoji === emoji)
    ) {
      dropSelfPing(get, set, channelId, existing, true);
      return;
    }

    if (now - runtime.lastSentAt < CHANNEL_PING_COOLDOWN_MS) {
      return;
    }

    if (existing != null) {
      clearSelfTimers(existing);
      runtime.heldSelf.delete(channelId);
    }

    const id = ++runtime.nextId;
    const state: ChannelPingState = {
      id,
      messageId: target.messageId,
      pos: target.pos,
      inGame: target.inGame,
      archived: target.archived,
      emoji,
      ...normalizeSenderFields(target),
    };
    const startedAt = now;
    const expiresAt = now + CHANNEL_PING_TOTAL_MS;

    const expireTimer = setTimeout(() => {
      set(expireSelfPingAtom, { channelId, id });
    }, CHANNEL_PING_TOTAL_MS);

    const entry: HeldSelfPing = {
      state,
      startedAt,
      expiresAt,
      refreshTimer: null,
      expireTimer,
    };
    scheduleSelfRefresh(entry, channelId, set);
    runtime.heldSelf.set(channelId, entry);
    runtime.dirtyChannels.add(channelId);

    runtime.lastSentAt = now;
    sendChannelPing(get, channelId, state);
    set(selfPingPrimitiveFamily(channelId), { state, startedAt, expiresAt });
  },
);

export const reconnectedChannelPingsAtom = atom(null, (get, set) => {
  const runtime = get(runtimeAtom);
  const now = Date.now();
  for (const [channelId, entry] of runtime.heldSelf) {
    if (entry.expiresAt <= now) {
      dropSelfPing(get, set, channelId, entry, false);
      continue;
    }
    if (entry.refreshTimer != null) {
      clearTimeout(entry.refreshTimer);
      entry.refreshTimer = null;
    }
    sendChannelPing(get, channelId, entry.state);
    scheduleSelfRefresh(entry, channelId, set);
  }
});

export const resetChannelPingsAtom = atom(null, (get, set) => {
  const runtime = get(runtimeAtom);
  for (const entry of runtime.heldSelf.values()) {
    clearSelfTimers(entry);
  }
  runtime.heldSelf.clear();
  runtime.lastSentAt = -Infinity;

  for (const channelId of runtime.dirtyChannels) {
    set(selfPingPrimitiveFamily(channelId), null);
    set(dismissedTokensAtomFamily(channelId), EMPTY_TOKENS);
    set(channelPingClockAtomFamily(channelId), 0);
  }
  runtime.dirtyChannels.clear();
});

const collectActiveRemoteTokens = (
  awareness: readonly AwarenessEntry[],
  messageId?: string,
): { active: Set<string>; matched: string[] } => {
  const active = new Set<string>();
  const matched: string[] = [];
  for (const raw of awareness) {
    if (raw.key !== CHANNEL_PING_KEY) continue;
    const parsed = parseChannelPingState(raw.state);
    if (parsed == null) continue;
    const token = makeToken(raw.connectionId, parsed.id);
    active.add(token);
    if (messageId != null && parsed.messageId === messageId) {
      matched.push(token);
    }
  }
  return { active, matched };
};

const addDismissedTokens = (
  get: Getter,
  set: Setter,
  channelId: string,
  tokensToAdd: readonly string[],
  activeTokens: ReadonlySet<string>,
): void => {
  if (tokensToAdd.length === 0) return;
  const dismissedAtom = dismissedTokensAtomFamily(channelId);
  const prev = get(dismissedAtom);
  let changed = false;
  const next = new Set<string>();
  for (const token of prev) {
    if (activeTokens.has(token)) next.add(token);
    else changed = true;
  }
  for (const token of tokensToAdd) {
    if (!next.has(token)) {
      next.add(token);
      changed = true;
    }
  }
  if (!changed) return;
  get(runtimeAtom).dirtyChannels.add(channelId);
  set(dismissedAtom, next);
};

export const dismissChannelPingAtom = atom(
  null,
  (get, set, { channelId, token }: { channelId: string; token: string }) => {
    const { active } = collectActiveRemoteTokens(get(awarenessTargetAtomFamily(channelId)));
    if (!active.has(token)) return;
    addDismissedTokens(get, set, channelId, [token], active);
  },
);

export const dismissChannelMessagePingsAtom = atom(
  null,
  (get, set, { channelId, messageId }: { channelId: string; messageId: string }) => {
    const { active, matched } = collectActiveRemoteTokens(
      get(awarenessTargetAtomFamily(channelId)),
      messageId,
    );
    addDismissedTokens(get, set, channelId, matched, active);
  },
);

const channelMessagesAtomFamily = atomFamily((channelId: string) =>
  selectAtom(chatAtom, (chat) => chat.channels[channelId]?.messages),
);

const pingedWhisperIdsAtomFamily = atomFamily((channelId: string) =>
  selectAtom(
    atom((get): readonly string[] => {
      const awareness = get(awarenessTargetAtomFamily(channelId));
      const selfPing = get(selfPingPrimitiveFamily(channelId));
      const messages = get(channelMessagesAtomFamily(channelId));
      if (messages == null) return EMPTY_IDS;

      const ids: string[] = [];
      for (const raw of awareness) {
        if (raw.key !== CHANNEL_PING_KEY) continue;
        const parsed = parseChannelPingState(raw.state);
        if (parsed != null && messages.get(parsed.messageId)?.whisperToUsers != null) {
          ids.push(parsed.messageId);
        }
      }
      if (selfPing != null && messages.get(selfPing.state.messageId)?.whisperToUsers != null) {
        ids.push(selfPing.state.messageId);
      }
      return ids.length === 0 ? EMPTY_IDS : ids;
    }),
    (ids) => ids,
    shallowEqual,
  ),
);

export const channelPingInputsAtomFamily = atomFamily(
  (channelId: string): Atom<ChannelPingInputs> =>
    atom((get): ChannelPingInputs => {
      const awareness = get(awarenessTargetAtomFamily(channelId));
      const selfPing = get(selfPingPrimitiveFamily(channelId));
      const hasPing = selfPing != null || awareness.some((entry) => entry.key === CHANNEL_PING_KEY);
      if (!hasPing) return EMPTY_INPUTS;
      return {
        awareness,
        selfPing,
        dismissed: get(dismissedTokensAtomFamily(channelId)),
        clock: get(channelPingClockAtomFamily(channelId)),
        whisperIds: get(pingedWhisperIdsAtomFamily(channelId)),
      };
    }),
);

const phaseAt = (
  firstSeenAt: number,
  now: number,
): { phase: ChannelPingPhase; boundary: number } | null => {
  const age = now - firstSeenAt;
  if (age >= CHANNEL_PING_TOTAL_MS) return null;
  return age < CHANNEL_PING_STRONG_MS
    ? { phase: 'strong', boundary: firstSeenAt + CHANNEL_PING_STRONG_MS }
    : { phase: 'linger', boundary: firstSeenAt + CHANNEL_PING_TOTAL_MS };
};

export const projectChannelPings = (
  inputs: ChannelPingInputs,
  selfUserId: string | null,
  now: number,
): ChannelPingProjection => {
  if (inputs === EMPTY_INPUTS) return EMPTY_PROJECTION;

  const effectiveNow = Math.max(now, inputs.clock);
  const entries: ChannelPingEntry[] = [];
  let nextTransitionAt = Infinity;

  for (const raw of inputs.awareness) {
    if (raw.key !== CHANNEL_PING_KEY) continue;
    if (selfUserId != null && raw.sender === selfUserId) continue;
    const parsed = parseChannelPingState(raw.state);
    if (parsed == null) continue;
    if (inputs.whisperIds.includes(parsed.messageId)) continue;

    const firstSeenAt = raw.updatedAt;
    const timing = phaseAt(firstSeenAt, effectiveNow);
    if (timing == null) continue;
    nextTransitionAt = Math.min(nextTransitionAt, timing.boundary);

    const token = makeToken(raw.connectionId, parsed.id);
    entries.push({
      token,
      senderId: raw.sender,
      isSelf: false,
      state: parsed,
      firstSeenAt,
      phase: timing.phase,
      dismissed: inputs.dismissed.has(token),
    });
  }

  const { selfPing } = inputs;
  if (
    selfPing != null &&
    selfUserId != null &&
    !inputs.whisperIds.includes(selfPing.state.messageId)
  ) {
    const timing = phaseAt(selfPing.startedAt, effectiveNow);
    if (timing != null) {
      nextTransitionAt = Math.min(nextTransitionAt, timing.boundary);
      entries.push({
        token: makeToken(SELF_CONNECTION_ID, selfPing.state.id),
        senderId: selfUserId,
        isSelf: true,
        state: selfPing.state,
        firstSeenAt: selfPing.startedAt,
        phase: timing.phase,
        dismissed: true,
      });
    }
  }

  if (entries.length === 0) return EMPTY_PROJECTION;
  entries.sort((a, b) => b.firstSeenAt - a.firstSeenAt);
  return {
    entries,
    nextTransitionAt: Number.isFinite(nextTransitionAt) ? nextTransitionAt : null,
  };
};

/**
 * Projects a channel's pings once per input change, shared by every subscriber
 * (message rows, the ping bar, the sidebar) instead of re-projecting per row.
 */
export const channelPingProjectionAtomFamily = atomFamily(
  ({ channelId, selfUserId }: { channelId: string; selfUserId: string | null }) =>
    atom((get) =>
      projectChannelPings(get(channelPingInputsAtomFamily(channelId)), selfUserId, Date.now()),
    ),
  (a, b) => a.channelId === b.channelId && a.selfUserId === b.selfUserId,
);

export const selectMessagePing = (
  { entries }: ChannelPingProjection,
  messageId: string,
): MessagePing | undefined => {
  if (entries.length === 0) return undefined;
  let hasStrong = false;
  let latestExpiresAt = 0;
  const sendersByUser = new Map<string, MessagePingSender>();

  for (const entry of entries) {
    if (entry.state.messageId !== messageId) continue;
    if (entry.phase === 'strong') hasStrong = true;
    latestExpiresAt = Math.max(latestExpiresAt, entry.firstSeenAt + CHANNEL_PING_TOTAL_MS);
    if (!sendersByUser.has(entry.senderId)) {
      sendersByUser.set(entry.senderId, {
        senderId: entry.senderId,
        senderName: entry.state.senderName,
        senderColor: entry.state.senderColor,
        senderColorSeed: entry.state.senderColorSeed,
        isSelf: entry.isSelf,
        emoji: entry.state.emoji,
      });
    }
  }

  if (sendersByUser.size === 0) return undefined;
  return {
    messageId,
    phase: hasStrong ? 'strong' : 'linger',
    senders: [...sendersByUser.values()],
    expiresAt: latestExpiresAt,
  };
};

export const areMessagePingsEqual = (
  a: MessagePing | undefined,
  b: MessagePing | undefined,
): boolean => {
  if (a === b) return true;
  if (a == null || b == null) return false;
  return (
    a.messageId === b.messageId &&
    a.phase === b.phase &&
    a.expiresAt === b.expiresAt &&
    a.senders.length === b.senders.length &&
    a.senders.every((sender, i) => shallowEqual(sender, b.senders[i]!))
  );
};

export type WithMaster<T> = T & { readonly isMaster: boolean };

/** Marks the pings of Game Masters and moves them to the front, otherwise keeping the order. */
export const mastersFirst = <T extends { readonly senderId: string }>(
  pings: readonly T[],
  masterIds: ReadonlySet<string>,
): readonly WithMaster<T>[] =>
  pings
    .map((ping) => ({ ...ping, isMaster: masterIds.has(ping.senderId) }))
    .sort((a, b) => Number(b.isMaster) - Number(a.isMaster));
