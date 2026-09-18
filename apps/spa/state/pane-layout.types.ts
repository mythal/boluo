import type { PaneTarget, PaneTargetError } from './pane-target';
import type { PaneColumnId, PaneId } from './pane-workspace.types';

export interface PaneLayoutTile {
  target: PaneTarget;
  weight: number;
  collapsed: boolean;
}

export interface PaneLayoutColumn {
  width: number;
  collapsed: boolean;
  tiles: PaneLayoutTile[];
}

export interface PaneLayoutTransient {
  target: PaneTarget;
  /** Index in serialized pane order: tiled panes first, then transient panes. */
  anchorIndex: number | null;
}

export interface PaneLayout {
  columns: PaneLayoutColumn[];
  transient: PaneLayoutTransient[];
}

export interface PaneWorkspaceIdFactory {
  paneId: (index: number) => PaneId;
  columnId: (index: number) => PaneColumnId;
}

export type PaneLayoutError =
  | PaneTargetError
  | { type: 'INVALID_COLUMN_SIZE'; columnIndex: number; value: number }
  | { type: 'INVALID_TILE_SIZE'; paneIndex: number; value: number }
  | { type: 'EMPTY_COLUMN'; columnIndex: number }
  | { type: 'INVALID_ANCHOR_INDEX'; paneIndex: number; anchorIndex: number }
  | { type: 'INVALID_RUNTIME_ID'; kind: 'PANE' | 'COLUMN'; index: number; value: string }
  | { type: 'DUPLICATE_RUNTIME_ID'; kind: 'PANE' | 'COLUMN'; value: string }
  | { type: 'INVALID_PANES_JSON' }
  | { type: 'INVALID_PANES_LAYOUT' }
  | { type: 'INVALID_PANES_CHILD_RATIO'; paneIndex: number; value: unknown };

export interface DecodedPaneLayout {
  layout: PaneLayout;
  source: 'LAYOUT' | 'PANES_JSON' | 'EMPTY';
}
