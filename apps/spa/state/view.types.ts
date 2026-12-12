export type NonEmptyArray<T> = [T, ...T[]];

export type PaneInstanceId = string;
export type ColumnId = string;
export type FloatId = string;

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
  | LoginPane
  | SignUpPane
  | ResetPasswordPane
  | ProfilePane
  | ChannelExportPane
  | SpaceMembersPane;

export type Pane = PaneData & { key: number; child?: { pane: PaneData; ratio: number } };

export type DraftScope = 'channel' | 'pane';

export interface ChannelPaneNode {
  instanceId: PaneInstanceId;
  data: ChannelPane;
  draftScope: DraftScope;
}

export interface NonChannelPaneNode {
  instanceId: PaneInstanceId;
  data: Exclude<PaneData, ChannelPane>;
}

export type PaneNode = ChannelPaneNode | NonChannelPaneNode;

export interface SubPaneHistory {
  back: PaneData[];
  current: PaneNode;
  forward: PaneData[];
}

export type PanePlacement =
  | 'auto'
  | 'main'
  | 'sub'
  | 'new-column'
  | 'split-below'
  | 'floating'
  | { kind: 'new-column'; duplicate?: boolean }
  | { kind: 'split-below'; ratio?: number; duplicate?: boolean }
  | { kind: 'floating'; collapsed?: boolean };

export interface PaneSizeSpec {
  minWidth: number;
  preferredWidth: number;
  tiledPreferredWidth?: number;
  maxWidth: number | null;
  preferredHeightRatio: number;
}

export type PaneColumnPosition = 'top' | 'bottom';

export type VerticalPaneSplit =
  | { kind: 'single'; pane: PaneNode }
  | {
      kind: 'split';
      top: PaneNode;
      bottom: PaneNode;
      bottomRatio: number;
    };

export interface TiledColumn {
  id: ColumnId;
  body: VerticalPaneSplit;
  customWidthPx?: number;
}

export type MainSubSlot = { kind: 'main' } | { kind: 'main-bottom' } | { kind: 'sub' };

export interface TiledSlot {
  kind: 'column';
  columnId: ColumnId;
  position: PaneColumnPosition;
}

export interface FloatingSlot {
  kind: 'floating';
  floatId: FloatId;
}

export type DockedSlot = MainSubSlot | TiledSlot;

export type PaneSlot = DockedSlot | FloatingSlot;

export interface MainSubLayout {
  mode: 'main-sub';
  main: VerticalPaneSplit | null;
  sub: SubPaneHistory | null;
  focusedSlot: MainSubSlot;
}

export interface TiledLayout {
  mode: 'tiled';
  columns: NonEmptyArray<TiledColumn>;
  focusedSlot: TiledSlot;
}

export type DockedLayout = MainSubLayout | TiledLayout;

export interface MobilePillSnap {
  side: 'left' | 'right';
  y: number;
}

export type FloatingPresentation = { kind: 'expanded'; zIndex: number } | { kind: 'collapsed' };

export interface FloatingRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FloatingPane {
  id: FloatId;
  node: PaneNode;
  rect: FloatingRect;
  presentation: FloatingPresentation;
  mobileSnap?: MobilePillSnap;
}

export type LayoutTransitionNotice =
  | { id: string; kind: 'entered-tiled'; previousLayout: MainSubLayout }
  | {
      id: string;
      kind: 'folded-to-pills';
      foldedCount: number;
      previousLayout: TiledLayout;
      previousFloats: FloatingPane[];
    };

export type FocusedLayer = 'layout' | 'floating';

export interface WorkspaceState {
  layout: DockedLayout;
  floats: FloatingPane[];
  focusedLayer: FocusedLayer;
  notice: LayoutTransitionNotice | null;
}

export interface CanvasSize {
  width: number;
  height: number;
}

export interface WorkspaceCanvas extends CanvasSize {
  isMobile: boolean;
}

export type TiledDropTarget =
  | { kind: 'insert'; index: number }
  | { kind: 'split-below'; targetColumnId: ColumnId }
  | { kind: 'none' };

export type VerticalSplitTarget = { kind: 'main' } | { kind: 'column'; columnId: ColumnId };

export type WorkspaceCommand =
  | {
      type: 'OPEN_PANE';
      pane: PaneData;
      placement?: PanePlacement;
      interaction?: 'focus' | 'toggle';
      sourceSlot?: PaneSlot | null;
      canvas: WorkspaceCanvas;
    }
  | {
      type: 'REPLACE_SLOT';
      slot: PaneSlot;
      pane: PaneData;
      expectedInstanceId?: PaneInstanceId;
    }
  | {
      type: 'FOCUS_SLOT';
      slot: PaneSlot;
    }
  | {
      type: 'CLOSE_SLOT';
      slot: PaneSlot;
      expectedInstanceId?: PaneInstanceId;
    }
  | {
      type: 'CLOSE_SUB';
    }
  | {
      type: 'CLOSE_MATCHING';
      predicate: (pane: PaneData) => boolean;
    }
  | {
      type: 'SUB_STEP';
      delta: -1 | 1;
      isMobile?: boolean;
    }
  | {
      type: 'SUB_JUMP';
      index: number;
    }
  | {
      type: 'SUB_CLEAR_HISTORY';
    }
  | {
      type: 'MOVE_MAIN_TO_SUB';
    }
  | {
      type: 'MOVE_SUB_TO_MAIN';
    }
  | {
      type: 'SWAP_MAIN_AND_SUB';
    }
  | {
      type: 'ENTER_TILED';
    }
  | {
      type: 'EXIT_TILED';
      canvasSize: CanvasSize;
    }
  | {
      type: 'FLOAT_FROM_SLOT';
      slot: DockedSlot;
      collapsed?: boolean;
      canvasSize: CanvasSize;
    }
  | {
      type: 'DOCK_FLOAT';
      floatId: FloatId;
    }
  | {
      type: 'DOCK_FLOAT_TO_MAIN';
      floatId: FloatId;
    }
  | {
      type: 'DOCK_TO_SPLIT_BELOW';
      source: { kind: 'sub' } | { kind: 'floating'; floatId: FloatId };
    }
  | {
      type: 'SET_FLOAT_COLLAPSED';
      floatId: FloatId;
      collapsed?: boolean;
      isMobile?: boolean;
    }
  | {
      type: 'MOVE_FLOAT';
      floatId: FloatId;
      x: number;
      y: number;
    }
  | {
      type: 'SNAP_MOBILE_PILL';
      floatId: FloatId;
      snap: MobilePillSnap;
    }
  | {
      type: 'RESIZE_FLOAT';
      floatId: FloatId;
      width?: number;
      height?: number;
      canvasSize: CanvasSize;
    }
  | {
      type: 'SWAP_VERTICAL_SLOTS';
      target: VerticalSplitTarget;
    }
  | {
      type: 'DETACH_COLUMN_BOTTOM';
      columnId: ColumnId;
    }
  | {
      type: 'TILED_KEEP_ONLY_COLUMN';
      columnId: ColumnId;
    }
  | {
      type: 'REORDER_TILED';
      source: { columnId: ColumnId; position: PaneColumnPosition };
      dropTarget: TiledDropTarget;
    }
  | {
      type: 'SET_COLUMN_WIDTH';
      columnId: ColumnId;
      customWidthPx: number | undefined;
    }
  | {
      type: 'SET_BOTTOM_RATIO';
      target: VerticalSplitTarget;
      ratio: number;
    }
  | {
      type: 'DISMISS_NOTICE';
      noticeId?: string;
    }
  | {
      type: 'UNDO_NOTICE';
    };

interface RootRoute {
  type: 'ROOT';
}

interface SpaceRoute {
  type: 'SPACE';
  spaceId: string;
}

interface InviteRoute {
  type: 'INVITE';
  spaceId: string;
  token: string;
}

interface NotFoundRoute {
  type: 'NOT_FOUND';
}

export type Route = RootRoute | SpaceRoute | NotFoundRoute | InviteRoute;
