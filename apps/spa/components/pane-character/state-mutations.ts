import type {
  AccessPolicy,
  Channel,
  Character,
  ComponentPayload,
  EntryBatchOperation,
  EntryComponentMatch,
  EntryMetadata,
  NewMessage,
} from '@boluo/api';
import {
  formatStAssignment,
  normalizeVariableLookupKey,
  normalizeVariableSpelling,
} from '@boluo/interpreter';
import { COUNTER_COMPONENT_TYPE, COUNTER_SCHEMA_VERSION } from './entry-components';

export const COUNTER_LOG_DEBOUNCE_MS = 2000;
export const MAX_ENTRY_ALIASES = 4;

export interface CounterValueSpec {
  value: number;
  min?: number | null;
  max?: number | null;
}

export interface PendingCounterAdjustment {
  entryId: string;
  key: string;
  scopeId: string;
  expectedVersion: string;
  beforeValue: number;
  afterValue: number;
  min: number | null;
  max: number | null;
}

export const sortCounterEntries = (
  entries: readonly EntryComponentMatch[] | undefined,
): EntryComponentMatch[] => [...(entries ?? [])].sort((a, b) => a.pos - b.pos);

export const buildCounterPayload = ({ value, min, max }: CounterValueSpec): ComponentPayload => {
  const data: Record<string, number> = { value };
  if (min != null) data.min = min;
  if (max != null) data.max = max;
  return {
    payloadType: 'JSON',
    schemaVersion: COUNTER_SCHEMA_VERSION,
    data,
  };
};

export const formatStateChangeCommand = (
  items: ReadonlyArray<Pick<PendingCounterAdjustment, 'key' | 'beforeValue' | 'afterValue'>>,
): string => {
  const parts = items.map((item) => {
    const delta = item.afterValue - item.beforeValue;
    if (delta !== 0) {
      return formatStAssignment(item.key, { mode: 'adjust', delta });
    }
    return formatStAssignment(item.key, { mode: 'set', value: item.afterValue });
  });
  return `.st ${parts.join(' ')}`;
};

export const buildStateChangeNewMessage = ({
  spaceId,
  channelId,
  character,
  items,
  customAttribution = false,
}: {
  spaceId: string;
  channelId: string;
  character: Pick<Character, 'id' | 'name' | 'color' | 'scopeId'>;
  items: readonly PendingCounterAdjustment[];
  customAttribution?: boolean;
}): NewMessage => {
  const text = formatStateChangeCommand(items);
  return {
    messageId: null,
    previewId: null,
    channelId,
    spaceId,
    name: character.name,
    characterId: customAttribution ? null : character.id,
    portraitId: null,
    text,
    entities: [
      {
        type: 'ComponentReport',
        start: 0,
        len: text.length,
        report: {
          type: 'Change',
          items: items.map((item) => ({
            scopeId: item.scopeId,
            entryId: item.entryId,
            key: item.key,
            componentType: COUNTER_COMPONENT_TYPE,
          })),
        },
      },
    ],
    inGame: !customAttribution,
    isAction: false,
    mediaId: null,
    whisperToUsers: null,
    pos: null,
    color: character.color,
  };
};

export const buildCounterBatchOperations = (
  items: readonly PendingCounterAdjustment[],
): EntryBatchOperation[] =>
  items.map((item) => ({
    type: 'Update',
    entryId: item.entryId,
    onEmpty: 'Keep',
    changes: [
      {
        action: 'SET',
        componentType: COUNTER_COMPONENT_TYPE,
        expectedVersion: item.expectedVersion,
        ...buildCounterPayload({ value: item.afterValue, min: item.min, max: item.max }),
      },
    ],
  }));

export const buildCounterBatchRemoveOperations = (
  entries: readonly EntryComponentMatch[],
): EntryBatchOperation[] =>
  entries.map((entry) => ({
    type: 'Update',
    entryId: entry.id,
    onEmpty: 'Delete',
    changes: [
      {
        action: 'REMOVE',
        componentType: COUNTER_COMPONENT_TYPE,
        expectedVersion: entry.component.version,
      },
    ],
  }));

const isOpenToPlayers = (accessPolicy: AccessPolicy | undefined): boolean =>
  accessPolicy === 'PUBLIC' || accessPolicy === 'COLLABORATIVE';

export const sortAndInferLogChannels = ({
  accessPolicy,
  joinedChannels,
  visibleChannelIds,
  openChannelIds,
  playedChannelIds,
}: {
  accessPolicy: AccessPolicy | undefined;
  joinedChannels: readonly Channel[];
  visibleChannelIds: readonly string[];
  openChannelIds: readonly string[];
  playedChannelIds: readonly string[];
}): { sortedChannels: Channel[]; inferredChannelId: string | null } => {
  const visibleSet = new Set(visibleChannelIds);
  const openSet = new Set(openChannelIds);
  const playedSet = new Set(playedChannelIds);
  const joinedById = new Map(joinedChannels.map((channel) => [channel.id, channel]));

  const rank = (channel: Channel): number => {
    if (visibleSet.has(channel.id) && playedSet.has(channel.id)) return 0;
    if (visibleSet.has(channel.id)) return 1;
    if (openSet.has(channel.id) && playedSet.has(channel.id)) return 2;
    if (openSet.has(channel.id)) return 3;
    if (playedSet.has(channel.id)) return 4;
    return 5;
  };

  const sortedChannels = [...joinedChannels].sort((a, b) => rank(a) - rank(b));

  if (!isOpenToPlayers(accessPolicy)) {
    return { sortedChannels, inferredChannelId: null };
  }

  const visiblePlayed = visibleChannelIds.find((id) => playedSet.has(id) && joinedById.has(id));
  if (visiblePlayed != null) {
    return { sortedChannels, inferredChannelId: visiblePlayed };
  }
  const visibleJoined = visibleChannelIds.find((id) => joinedById.has(id));
  if (visibleJoined != null) {
    return { sortedChannels, inferredChannelId: visibleJoined };
  }
  return { sortedChannels, inferredChannelId: null };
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

export const hasStateKeyConflict = ({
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
  const spelling = normalizeVariableSpelling(key);
  // An alias may be the other-width spelling of the key, but not the key itself.
  if (aliases.some((alias) => normalizeVariableSpelling(alias) === spelling)) return true;
  // Existing states may already differ only in punctuation width; keep them editable.
  return key !== savedKey && otherIdentifiers.has(normalizeVariableLookupKey(key));
};
