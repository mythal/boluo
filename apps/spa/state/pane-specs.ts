import { isRecord } from '@boluo/utils/object';
import type { PaneData, PaneSizeSpec } from './view.types';

type PaneType = PaneData['type'];
type PaneOfType<K extends PaneType> = Extract<PaneData, { type: K }>;

interface PaneDescriptor<K extends PaneType> {
  affinity: 'main' | 'sub';
  size: PaneSizeSpec;
  canDuplicate?: boolean;
  getIdentityKey?: (pane: PaneOfType<K>) => string;
  isValidPayload?: (raw: Record<string, unknown>) => boolean;
}

const IRC_LAYOUT_MIN_COLUMN_WIDTH = 720;

const CHANNEL_SIZE_SPEC: PaneSizeSpec = {
  minWidth: 360,
  preferredWidth: 520,
  tiledPreferredWidth: IRC_LAYOUT_MIN_COLUMN_WIDTH,
  maxWidth: null,
  preferredHeightRatio: 0.75,
};

const MAP_SIZE_SPEC: PaneSizeSpec = {
  minWidth: 380,
  preferredWidth: 640,
  maxWidth: null,
  preferredHeightRatio: 0.75,
};

const DIRECTORY_SIZE_SPEC: PaneSizeSpec = {
  minWidth: 340,
  preferredWidth: 460,
  maxWidth: 840,
  preferredHeightRatio: 0.62,
};

const PANEL_SIZE_SPEC: PaneSizeSpec = {
  minWidth: 320,
  preferredWidth: 390,
  maxWidth: 640,
  preferredHeightRatio: 0.6,
};

const hasSpaceId = (raw: Record<string, unknown>): boolean => typeof raw.spaceId === 'string';
const hasChannelId = (raw: Record<string, unknown>): boolean => typeof raw.channelId === 'string';

const PANE_DESCRIPTORS: { [K in PaneType]: PaneDescriptor<K> } = {
  SPACE: {
    affinity: 'main',
    size: DIRECTORY_SIZE_SPEC,
    getIdentityKey: (p) => `SPACE:${p.spaceId}`,
    isValidPayload: hasSpaceId,
  },
  CHANNEL: {
    affinity: 'main',
    size: CHANNEL_SIZE_SPEC,
    canDuplicate: true,
    getIdentityKey: (p) => `CHANNEL:${p.channelId}`,
    isValidPayload: hasChannelId,
  },
  CHARACTER: {
    affinity: 'sub',
    size: PANEL_SIZE_SPEC,
    getIdentityKey: (p) => `CHARACTER:${p.spaceId}:${p.characterId}`,
    isValidPayload: (raw) => typeof raw.spaceId === 'string' && typeof raw.characterId === 'string',
  },
  CHARACTERS: {
    affinity: 'sub',
    size: DIRECTORY_SIZE_SPEC,
    getIdentityKey: (p) => `CHARACTERS:${p.spaceId}`,
    isValidPayload: hasSpaceId,
  },
  GRID_MAPS: {
    affinity: 'sub',
    size: DIRECTORY_SIZE_SPEC,
    getIdentityKey: (p) => `GRID_MAPS:${p.spaceId}`,
    isValidPayload: hasSpaceId,
  },
  GRID_MAP: {
    affinity: 'sub',
    size: MAP_SIZE_SPEC,
    getIdentityKey: (p) => `GRID_MAP:${p.spaceId}:${p.entryId}`,
    isValidPayload: (raw) =>
      typeof raw.spaceId === 'string' &&
      typeof raw.scopeId === 'string' &&
      typeof raw.entryId === 'string',
  },
  SPACE_MEMBERS: {
    affinity: 'sub',
    size: DIRECTORY_SIZE_SPEC,
    getIdentityKey: (p) => `SPACE_MEMBERS:${p.spaceId}`,
    isValidPayload: hasSpaceId,
  },
  SPACE_SETTINGS: {
    affinity: 'sub',
    size: PANEL_SIZE_SPEC,
    getIdentityKey: (p) => `SPACE_SETTINGS:${p.spaceId}`,
    isValidPayload: hasSpaceId,
  },
  CREATE_CHANNEL: {
    affinity: 'sub',
    size: PANEL_SIZE_SPEC,
    getIdentityKey: (p) => `CREATE_CHANNEL:${p.spaceId}`,
    isValidPayload: hasSpaceId,
  },
  CHANNEL_SETTINGS: {
    affinity: 'sub',
    size: PANEL_SIZE_SPEC,
    getIdentityKey: (p) => `CHANNEL_SETTINGS:${p.channelId}`,
    isValidPayload: hasChannelId,
  },
  CHANNEL_TOPIC: {
    affinity: 'sub',
    size: PANEL_SIZE_SPEC,
    getIdentityKey: (p) => `CHANNEL_TOPIC:${p.channelId}`,
    isValidPayload: hasChannelId,
  },
  CHANNEL_EXPORT: {
    affinity: 'sub',
    size: PANEL_SIZE_SPEC,
    getIdentityKey: (p) => `CHANNEL_EXPORT:${p.channelId}`,
    isValidPayload: hasChannelId,
  },
  PROFILE: {
    affinity: 'sub',
    size: PANEL_SIZE_SPEC,
    getIdentityKey: (p) => `PROFILE:${p.userId}`,
    isValidPayload: (raw) => typeof raw.userId === 'string',
  },
  SETTINGS: {
    affinity: 'sub',
    size: PANEL_SIZE_SPEC,
  },
  HELP: {
    affinity: 'sub',
    size: PANEL_SIZE_SPEC,
  },
  CREATE_SPACE: {
    affinity: 'sub',
    size: PANEL_SIZE_SPEC,
  },
  LOGIN: {
    affinity: 'sub',
    size: PANEL_SIZE_SPEC,
  },
  SIGN_UP: {
    affinity: 'sub',
    size: PANEL_SIZE_SPEC,
  },
  RESET_PASSWORD: {
    affinity: 'sub',
    size: PANEL_SIZE_SPEC,
  },
};

const isKnownPaneType = (type: string): type is PaneType => Object.hasOwn(PANE_DESCRIPTORS, type);

export const getPaneDescriptor = <K extends PaneType>(type: K): PaneDescriptor<K> =>
  PANE_DESCRIPTORS[type];

export const getPaneIdentityKey = <K extends PaneType>(pane: PaneOfType<K>): string =>
  PANE_DESCRIPTORS[pane.type].getIdentityKey?.(pane) ?? pane.type;

export const isValidPaneData = (value: unknown): value is PaneData => {
  if (!isRecord(value) || typeof value.type !== 'string' || !isKnownPaneType(value.type)) {
    return false;
  }
  return PANE_DESCRIPTORS[value.type].isValidPayload?.(value) ?? true;
};
