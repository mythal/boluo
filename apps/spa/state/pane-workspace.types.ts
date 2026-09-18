import type {
  PaneInstance as GenericPaneInstance,
  PaneWorkspace as GenericPaneWorkspace,
  PaneWorkspaceCommand as GenericPaneWorkspaceCommand,
} from '@boluo/pane/workspace';
import type { PaneTarget } from './pane-target';

export type {
  ExistingColumnDestination,
  NewColumnDestination,
  PaneColumn,
  PaneColumnId,
  PaneDestination,
  PaneId,
  PanePlacement,
  PaneSplitRatio,
  PaneTile,
  PaneWorkspaceError,
  PaneWorkspaceInvariantError,
  TransientDestination,
  TransientPane,
} from '@boluo/pane/workspace';

export type PaneInstance = GenericPaneInstance<PaneTarget>;
export type PaneWorkspace = GenericPaneWorkspace<PaneTarget>;
export type PaneWorkspaceCommand = GenericPaneWorkspaceCommand<PaneTarget>;
