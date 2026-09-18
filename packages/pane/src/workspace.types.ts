export type PaneId = string;
export type PaneColumnId = string;
export type PaneSplitRatio = '1/3' | '1/2' | '2/3';

export interface PaneInstance<TTarget> {
  id: PaneId;
  target: TTarget;
}

export interface PaneTile {
  paneId: PaneId;
  /** Proportional height among tiles in the column. */
  weight: number;
  collapsed: boolean;
}

export interface PaneColumn {
  id: PaneColumnId;
  /** Proportional width among columns. */
  width: number;
  collapsed: boolean;
  tiles: PaneTile[];
}

export interface TransientPane {
  paneId: PaneId;
  anchorPaneId: PaneId | null;
}

export interface PaneWorkspace<TTarget> {
  panes: Record<PaneId, PaneInstance<TTarget>>;
  columns: PaneColumn[];
  transient: TransientPane[];
  focusedPaneId: PaneId | null;
}

export interface ExistingColumnDestination {
  type: 'COLUMN';
  columnId: PaneColumnId;
  index?: number;
  weight?: number;
}

export interface NewColumnDestination {
  type: 'NEW_COLUMN';
  columnId: PaneColumnId;
  index?: number;
  width?: number;
  weight?: number;
}

export interface TransientDestination {
  type: 'TRANSIENT';
  index?: number;
  anchorPaneId?: PaneId | null;
}

/** For moves, indexes refer to the layout after removing the pane and any column it leaves empty. */
export type PaneDestination =
  ExistingColumnDestination | NewColumnDestination | TransientDestination;

export type PanePlacement =
  | { type: 'COLUMN'; columnId: PaneColumnId; columnIndex: number; tileIndex: number }
  | { type: 'TRANSIENT'; index: number };

export type PaneWorkspaceCommand<TTarget> =
  | { type: 'OPEN_PANE'; pane: PaneInstance<TTarget>; destination: PaneDestination }
  | { type: 'CLOSE_PANE'; paneId: PaneId }
  | { type: 'REPLACE_PANE'; paneId: PaneId; pane: PaneInstance<TTarget> }
  | { type: 'MOVE_PANE'; paneId: PaneId; destination: PaneDestination }
  | { type: 'MOVE_COLUMN'; columnId: PaneColumnId; index: number }
  | { type: 'SET_COLUMN_WIDTH'; columnId: PaneColumnId; width: number }
  | { type: 'SET_TILE_WEIGHT'; paneId: PaneId; weight: number }
  | { type: 'SET_COLUMN_COLLAPSED'; columnId: PaneColumnId; collapsed: boolean }
  | { type: 'SET_PANE_COLLAPSED'; paneId: PaneId; collapsed: boolean }
  | { type: 'FOCUS_PANE'; paneId: PaneId };

export type PaneWorkspaceError =
  | { type: 'INVALID_PANE_ID'; paneId: PaneId }
  | { type: 'INVALID_COLUMN_ID'; columnId: PaneColumnId }
  | { type: 'PANE_NOT_FOUND'; paneId: PaneId }
  | { type: 'PANE_NOT_TILED'; paneId: PaneId }
  | { type: 'COLUMN_NOT_FOUND'; columnId: PaneColumnId }
  | { type: 'PANE_ALREADY_EXISTS'; paneId: PaneId }
  | { type: 'COLUMN_ALREADY_EXISTS'; columnId: PaneColumnId }
  | {
      type: 'INVALID_INDEX';
      destination: PaneDestination['type'] | 'COLUMN_ORDER';
      index: number;
      max: number;
    }
  | { type: 'INVALID_SIZE'; field: 'COLUMN_WIDTH' | 'TILE_WEIGHT'; value: number }
  | { type: 'INVALID_ANCHOR'; paneId: PaneId; anchorPaneId: PaneId };

export type PaneWorkspaceInvariantError =
  | { type: 'INVALID_PANE_ID'; paneId: PaneId }
  | { type: 'INVALID_COLUMN_ID'; columnId: PaneColumnId }
  | { type: 'DUPLICATE_COLUMN_ID'; columnId: PaneColumnId }
  | { type: 'EMPTY_COLUMN'; columnId: PaneColumnId }
  | { type: 'INVALID_SIZE'; field: 'COLUMN_WIDTH' | 'TILE_WEIGHT'; value: number }
  | { type: 'PLACED_PANE_NOT_FOUND'; paneId: PaneId }
  | { type: 'PANE_PLACED_MULTIPLE_TIMES'; paneId: PaneId }
  | { type: 'UNPLACED_PANE'; paneId: PaneId }
  | { type: 'INVALID_ANCHOR'; paneId: PaneId; anchorPaneId: PaneId }
  | { type: 'MISSING_FOCUS' }
  | { type: 'INVALID_FOCUS'; paneId: PaneId };
