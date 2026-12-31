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

export interface NotesPane {
  type: 'NOTES';
  spaceId: string;
}

export interface NoteSandboxPane {
  type: 'NOTE_SANDBOX';
  spaceId: string;
}

export interface NotePane {
  type: 'NOTE';
  spaceId: string;
  documentId: string;
}

export interface GridMapsPane {
  type: 'GRID_MAPS';
  spaceId: string;
}

export interface DicePresetsPane {
  type: 'DICE_PRESETS';
  spaceId: string;
}

export interface GridMapSandboxPane {
  type: 'GRID_MAP_SANDBOX';
  spaceId: string;
}

export interface GridMapPane {
  type: 'GRID_MAP';
  spaceId: string;
  documentId: string;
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
  | NotesPane
  | NoteSandboxPane
  | NotePane
  | GridMapsPane
  | DicePresetsPane
  | GridMapSandboxPane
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
  urlCode: string;
  canDuplicate?: boolean;
  getIdentityKey?: (pane: PaneOfType<K>) => string;
  /**
   * Required string fields, in URL token order. They also define payload validation.
   * A trailing `spaceId` is omitted from the token when it matches the route's space.
   */
  urlFields?: readonly Exclude<keyof PaneOfType<K>, 'type'>[];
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
  preferredWidth: 720,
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

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;

const PANE_DESCRIPTORS: { [K in PaneType]: PaneDescriptor<K> } = {
  SPACE: {
    role: 'main',
    size: DIRECTORY_SIZE_SPEC,
    urlCode: 'sp',
    getIdentityKey: (p) => `SPACE:${p.spaceId}`,
    urlFields: ['spaceId'],
  },
  CHANNEL: {
    role: 'main',
    size: CHANNEL_SIZE_SPEC,
    urlCode: 'c',
    canDuplicate: true,
    getIdentityKey: (p) => `CHANNEL:${p.channelId}`,
    urlFields: ['channelId'],
  },
  CHARACTER: {
    role: 'panel',
    size: PANEL_SIZE_SPEC,
    urlCode: 'ch',
    getIdentityKey: (p) => `CHARACTER:${p.spaceId}:${p.characterId}`,
    urlFields: ['characterId', 'spaceId'],
  },
  CHARACTERS: {
    role: 'panel',
    size: DIRECTORY_SIZE_SPEC,
    urlCode: 'chs',
    getIdentityKey: (p) => `CHARACTERS:${p.spaceId}`,
    urlFields: ['spaceId'],
  },
  NOTES: {
    role: 'panel',
    size: DIRECTORY_SIZE_SPEC,
    urlCode: 'nts',
    getIdentityKey: (p) => `NOTES:${p.spaceId}`,
    urlFields: ['spaceId'],
  },
  NOTE_SANDBOX: {
    role: 'panel',
    size: DIRECTORY_SIZE_SPEC,
    urlCode: 'ntx',
    getIdentityKey: (p) => `NOTE_SANDBOX:${p.spaceId}`,
    urlFields: ['spaceId'],
  },
  NOTE: {
    role: 'panel',
    size: DIRECTORY_SIZE_SPEC,
    urlCode: 'nt',
    getIdentityKey: (p) => `NOTE:${p.spaceId}:${p.documentId}`,
    urlFields: ['documentId', 'spaceId'],
  },
  GRID_MAPS: {
    role: 'panel',
    size: DIRECTORY_SIZE_SPEC,
    urlCode: 'gms',
    getIdentityKey: (p) => `GRID_MAPS:${p.spaceId}`,
    urlFields: ['spaceId'],
  },
  DICE_PRESETS: {
    role: 'panel',
    size: DIRECTORY_SIZE_SPEC,
    urlCode: 'dps',
    getIdentityKey: (p) => `DICE_PRESETS:${p.spaceId}`,
    urlFields: ['spaceId'],
  },
  GRID_MAP_SANDBOX: {
    role: 'canvas',
    size: CANVAS_SIZE_SPEC,
    urlCode: 'gmx',
    getIdentityKey: (p) => `GRID_MAP_SANDBOX:${p.spaceId}`,
    urlFields: ['spaceId'],
  },
  GRID_MAP: {
    role: 'canvas',
    size: CANVAS_SIZE_SPEC,
    urlCode: 'map',
    getIdentityKey: (p) => `GRID_MAP:${p.spaceId}:${p.documentId}`,
    urlFields: ['documentId', 'spaceId'],
  },
  SPACE_MEMBERS: {
    role: 'panel',
    size: DIRECTORY_SIZE_SPEC,
    urlCode: 'mem',
    getIdentityKey: (p) => `SPACE_MEMBERS:${p.spaceId}`,
    urlFields: ['spaceId'],
  },
  SPACE_SETTINGS: {
    role: 'panel',
    size: PANEL_SIZE_SPEC,
    urlCode: 'ss',
    getIdentityKey: (p) => `SPACE_SETTINGS:${p.spaceId}`,
    urlFields: ['spaceId'],
  },
  CREATE_CHANNEL: {
    role: 'dialog',
    size: DIALOG_SIZE_SPEC,
    urlCode: 'nc',
    getIdentityKey: (p) => `CREATE_CHANNEL:${p.spaceId}`,
    urlFields: ['spaceId'],
  },
  CHANNEL_SETTINGS: {
    role: 'panel',
    size: PANEL_SIZE_SPEC,
    urlCode: 'cs',
    getIdentityKey: (p) => `CHANNEL_SETTINGS:${p.channelId}`,
    urlFields: ['channelId'],
  },
  CHANNEL_TOPIC: {
    role: 'panel',
    size: { ...PANEL_SIZE_SPEC, preferredHeightRatio: 0.4 },
    urlCode: 'ct',
    getIdentityKey: (p) => `CHANNEL_TOPIC:${p.channelId}`,
    urlFields: ['channelId'],
  },
  CHANNEL_EXPORT: {
    role: 'panel',
    size: PANEL_SIZE_SPEC,
    urlCode: 'ce',
    getIdentityKey: (p) => `CHANNEL_EXPORT:${p.channelId}`,
    urlFields: ['channelId'],
  },
  DELETE_CHANNEL: {
    role: 'alert',
    size: ALERT_SIZE_SPEC,
    urlCode: 'dc',
    getIdentityKey: (p) => `DELETE_CHANNEL:${p.channelId}`,
    urlFields: ['channelId'],
  },
  DELETE_SPACE: {
    role: 'alert',
    size: ALERT_SIZE_SPEC,
    urlCode: 'ds',
    getIdentityKey: (p) => `DELETE_SPACE:${p.spaceId}`,
    urlFields: ['spaceId'],
  },
  PROFILE: {
    role: 'panel',
    size: PANEL_SIZE_SPEC,
    urlCode: 'u',
    getIdentityKey: (p) => `PROFILE:${p.userId}`,
    urlFields: ['userId'],
  },
  SETTINGS: {
    role: 'panel',
    size: PANEL_SIZE_SPEC,
    urlCode: 'set',
  },
  HELP: {
    role: 'panel',
    size: PANEL_SIZE_SPEC,
    urlCode: 'help',
  },
  CREATE_SPACE: {
    role: 'dialog',
    size: DIALOG_SIZE_SPEC,
    urlCode: 'ns',
  },
  LOGIN: {
    role: 'dialog',
    size: DIALOG_SIZE_SPEC,
    urlCode: 'login',
  },
  SIGN_UP: {
    role: 'dialog',
    size: DIALOG_SIZE_SPEC,
    urlCode: 'signup',
  },
  RESET_PASSWORD: {
    role: 'dialog',
    size: DIALOG_SIZE_SPEC,
    urlCode: 'reset',
  },
};

const PANE_TYPE_BY_URL_CODE = new Map<string, PaneType>(
  (Object.keys(PANE_DESCRIPTORS) as PaneType[]).map((type) => [
    PANE_DESCRIPTORS[type].urlCode,
    type,
  ]),
);

const isKnownPaneType = (type: string): type is PaneType => Object.hasOwn(PANE_DESCRIPTORS, type);

export const getPaneDescriptor = <K extends PaneType>(type: K): PaneDescriptor<K> =>
  PANE_DESCRIPTORS[type];

export const getPaneIdentityKey = <K extends PaneType>(pane: PaneOfType<K>): string =>
  PANE_DESCRIPTORS[pane.type].getIdentityKey?.(pane) ?? pane.type;

const getUrlFields = (type: PaneType): readonly string[] =>
  (PANE_DESCRIPTORS[type].urlFields as readonly string[] | undefined) ?? [];

export const isValidPaneData = (value: unknown): value is PaneData => {
  if (!isRecord(value) || typeof value.type !== 'string' || !isKnownPaneType(value.type)) {
    return false;
  }
  return getUrlFields(value.type).every((field) => isNonEmptyString(value[field]));
};

export const encodePaneToken = (pane: PaneData, routeSpaceId?: string): string => {
  const fields = getUrlFields(pane.type);
  const values = fields.map((field) => (pane as unknown as Record<string, string>)[field]!);
  if (fields.at(-1) === 'spaceId' && values.at(-1) === routeSpaceId) values.pop();
  return [PANE_DESCRIPTORS[pane.type].urlCode, ...values].join('.');
};

const LEGACY_GRID_MAP_URL_CODE = 'gm';

const decodeLegacyGridMapPane = (
  args: readonly string[],
  routeSpaceId: string | undefined,
): PaneData | null => {
  if (args.length !== 2 && args.length !== 3) return null;
  const [_scopeId, migratedEntryId, spaceId = routeSpaceId] = args;
  const pane = { type: 'GRID_MAP', documentId: migratedEntryId, spaceId };
  return isValidPaneData(pane) ? pane : null;
};

export const decodePaneToken = (
  token: string | null | undefined,
  routeSpaceId?: string,
): PaneData | null => {
  if (!token) return null;
  const [code, ...args] = token.split('.');
  if (code === LEGACY_GRID_MAP_URL_CODE) return decodeLegacyGridMapPane(args, routeSpaceId);
  const type = code ? PANE_TYPE_BY_URL_CODE.get(code) : undefined;
  if (!type) return null;
  const fields = getUrlFields(type);
  if (fields.at(-1) === 'spaceId' && args.length === fields.length - 1 && routeSpaceId) {
    args.push(routeSpaceId);
  }
  if (args.length !== fields.length) return null;
  const pane: Record<string, string> = { type };
  fields.forEach((field, idx) => (pane[field] = args[idx]!));
  return isValidPaneData(pane) ? pane : null;
};
