import { isRecord } from '@boluo/utils/object';

export interface SpacePane {
  type: 'SPACE';
  spaceId: string;
}

export interface ChannelPane {
  type: 'CHANNEL';
  channelId: string;
}

export interface CharacterPane {
  type: 'CHARACTER';
  spaceId: string;
  characterId: string;
}

export interface CharactersPane {
  type: 'CHARACTERS';
  spaceId: string;
}

export interface GridMapsPane {
  type: 'GRID_MAPS';
  spaceId: string;
}

export interface GridMapPane {
  type: 'GRID_MAP';
  spaceId: string;
  scopeId: string;
  entryId: string;
}

export interface SettingsPane {
  type: 'SETTINGS';
}

export interface LoginPane {
  type: 'LOGIN';
}

export interface SignUpPane {
  type: 'SIGN_UP';
}

export interface ResetPasswordPane {
  type: 'RESET_PASSWORD';
}

export interface HelpPane {
  type: 'HELP';
}

export interface SpaceMembersPane {
  type: 'SPACE_MEMBERS';
  spaceId: string;
}

export interface SpaceSettingsPane {
  type: 'SPACE_SETTINGS';
  spaceId: string;
}

export interface ChannelExportPane {
  type: 'CHANNEL_EXPORT';
  channelId: string;
}

export interface ChannelSettingsPane {
  type: 'CHANNEL_SETTINGS';
  channelId: string;
}

export interface ChannelTopicPane {
  type: 'CHANNEL_TOPIC';
  channelId: string;
}

export interface CreateChannelPane {
  type: 'CREATE_CHANNEL';
  spaceId: string;
}

export interface CreateSpacePane {
  type: 'CREATE_SPACE';
}

export interface ProfilePane {
  type: 'PROFILE';
  userId: string;
}

export interface DeleteChannelPane {
  type: 'DELETE_CHANNEL';
  channelId: string;
}

export interface DeleteSpacePane {
  type: 'DELETE_SPACE';
  spaceId: string;
}

export type PaneData =
  | SpacePane
  | ChannelPane
  | CharacterPane
  | CharactersPane
  | GridMapsPane
  | GridMapPane
  | SettingsPane
  | HelpPane
  | SpaceSettingsPane
  | ChannelSettingsPane
  | ChannelTopicPane
  | CreateChannelPane
  | CreateSpacePane
  | DeleteChannelPane
  | DeleteSpacePane
  | LoginPane
  | SignUpPane
  | ResetPasswordPane
  | ProfilePane
  | ChannelExportPane
  | SpaceMembersPane;

export interface PaneSizeSpec {
  minWidth: number;
  preferredWidth: number;
  maxWidth: number | null;
  preferredHeightRatio: number;
}

export type PaneType = PaneData['type'];
export type PaneOfType<K extends PaneType> = Extract<PaneData, { type: K }>;

/**
 * Semantic role describing how a pane opens by default (`placement: 'auto'`):
 * - `main`: Primary workspace view (e.g. channel, space overview); docks in main.
 * - `panel`: Persistent reference or settings panel; docks in sub (bottom sheet on mobile).
 * - `canvas`: Spacious parallel view (e.g. grid map); floats in wide main-sub, docks in tiled/narrow/mobile.
 * - `dialog`: Focused short-lived task (e.g. auth, create forms); modal on desktop, sub on mobile.
 * - `alert`: Interruptive confirmation or warning (e.g. delete space/channel); modal on all viewports.
 */
export type PaneRole = 'main' | 'panel' | 'canvas' | 'dialog' | 'alert';

interface PaneDescriptor<K extends PaneType> {
  role: PaneRole;
  size: PaneSizeSpec;
  canDuplicate?: boolean;
  getIdentityKey?: (pane: PaneOfType<K>) => string;
  isValidPayload?: (raw: Record<string, unknown>) => boolean;
}

const IRC_LAYOUT_MIN_COLUMN_WIDTH = 720;

const CHANNEL_SIZE_SPEC: PaneSizeSpec = {
  minWidth: 360,
  preferredWidth: IRC_LAYOUT_MIN_COLUMN_WIDTH,
  maxWidth: null,
  preferredHeightRatio: 0.75,
};

const CANVAS_SIZE_SPEC: PaneSizeSpec = {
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

const DIALOG_SIZE_SPEC: PaneSizeSpec = {
  minWidth: 320,
  preferredWidth: 460,
  maxWidth: 480,
  preferredHeightRatio: 0.6,
};

const ALERT_SIZE_SPEC: PaneSizeSpec = {
  minWidth: 320,
  preferredWidth: 420,
  maxWidth: 440,
  preferredHeightRatio: 0.5,
};

const hasSpaceId = (raw: Record<string, unknown>): boolean => typeof raw.spaceId === 'string';
const hasChannelId = (raw: Record<string, unknown>): boolean => typeof raw.channelId === 'string';

const PANE_DESCRIPTORS: { [K in PaneType]: PaneDescriptor<K> } = {
  SPACE: {
    role: 'main',
    size: DIRECTORY_SIZE_SPEC,
    getIdentityKey: (p) => `SPACE:${p.spaceId}`,
    isValidPayload: hasSpaceId,
  },
  CHANNEL: {
    role: 'main',
    size: CHANNEL_SIZE_SPEC,
    canDuplicate: true,
    getIdentityKey: (p) => `CHANNEL:${p.channelId}`,
    isValidPayload: hasChannelId,
  },
  CHARACTER: {
    role: 'panel',
    size: PANEL_SIZE_SPEC,
    getIdentityKey: (p) => `CHARACTER:${p.spaceId}:${p.characterId}`,
    isValidPayload: (raw) => typeof raw.spaceId === 'string' && typeof raw.characterId === 'string',
  },
  CHARACTERS: {
    role: 'panel',
    size: DIRECTORY_SIZE_SPEC,
    getIdentityKey: (p) => `CHARACTERS:${p.spaceId}`,
    isValidPayload: hasSpaceId,
  },
  GRID_MAPS: {
    role: 'panel',
    size: DIRECTORY_SIZE_SPEC,
    getIdentityKey: (p) => `GRID_MAPS:${p.spaceId}`,
    isValidPayload: hasSpaceId,
  },
  GRID_MAP: {
    role: 'canvas',
    size: CANVAS_SIZE_SPEC,
    getIdentityKey: (p) => `GRID_MAP:${p.spaceId}:${p.entryId}`,
    isValidPayload: (raw) =>
      typeof raw.spaceId === 'string' &&
      typeof raw.scopeId === 'string' &&
      typeof raw.entryId === 'string',
  },
  SPACE_MEMBERS: {
    role: 'panel',
    size: DIRECTORY_SIZE_SPEC,
    getIdentityKey: (p) => `SPACE_MEMBERS:${p.spaceId}`,
    isValidPayload: hasSpaceId,
  },
  SPACE_SETTINGS: {
    role: 'panel',
    size: PANEL_SIZE_SPEC,
    getIdentityKey: (p) => `SPACE_SETTINGS:${p.spaceId}`,
    isValidPayload: hasSpaceId,
  },
  CREATE_CHANNEL: {
    role: 'dialog',
    size: DIALOG_SIZE_SPEC,
    getIdentityKey: (p) => `CREATE_CHANNEL:${p.spaceId}`,
    isValidPayload: hasSpaceId,
  },
  CHANNEL_SETTINGS: {
    role: 'panel',
    size: PANEL_SIZE_SPEC,
    getIdentityKey: (p) => `CHANNEL_SETTINGS:${p.channelId}`,
    isValidPayload: hasChannelId,
  },
  CHANNEL_TOPIC: {
    role: 'panel',
    size: PANEL_SIZE_SPEC,
    getIdentityKey: (p) => `CHANNEL_TOPIC:${p.channelId}`,
    isValidPayload: hasChannelId,
  },
  CHANNEL_EXPORT: {
    role: 'panel',
    size: PANEL_SIZE_SPEC,
    getIdentityKey: (p) => `CHANNEL_EXPORT:${p.channelId}`,
    isValidPayload: hasChannelId,
  },
  DELETE_CHANNEL: {
    role: 'alert',
    size: ALERT_SIZE_SPEC,
    getIdentityKey: (p) => `DELETE_CHANNEL:${p.channelId}`,
    isValidPayload: hasChannelId,
  },
  DELETE_SPACE: {
    role: 'alert',
    size: ALERT_SIZE_SPEC,
    getIdentityKey: (p) => `DELETE_SPACE:${p.spaceId}`,
    isValidPayload: hasSpaceId,
  },
  PROFILE: {
    role: 'panel',
    size: PANEL_SIZE_SPEC,
    getIdentityKey: (p) => `PROFILE:${p.userId}`,
    isValidPayload: (raw) => typeof raw.userId === 'string',
  },
  SETTINGS: {
    role: 'panel',
    size: PANEL_SIZE_SPEC,
  },
  HELP: {
    role: 'panel',
    size: PANEL_SIZE_SPEC,
  },
  CREATE_SPACE: {
    role: 'dialog',
    size: DIALOG_SIZE_SPEC,
  },
  LOGIN: {
    role: 'dialog',
    size: DIALOG_SIZE_SPEC,
  },
  SIGN_UP: {
    role: 'dialog',
    size: DIALOG_SIZE_SPEC,
  },
  RESET_PASSWORD: {
    role: 'dialog',
    size: DIALOG_SIZE_SPEC,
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
