import { makeId } from '@boluo/utils/id';
import {
  DEFAULT_PANE_COLUMN_WIDTH,
  DEFAULT_PANE_TILE_WEIGHT,
  assertPaneWorkspace,
} from './pane-workspace';
import type { PaneLayout, PaneLayoutColumn } from './pane-layout.types';
import type {
  PaneColumn,
  PaneColumnId,
  PaneId,
  PaneInstance,
  PaneTarget,
  PaneTile,
  PaneWorkspace,
} from './pane-workspace.types';
import type { ChildPaneRatio, Pane } from './view.types';

export interface PaneWorkspaceCompatibility {
  workspace: PaneWorkspace;
  columnKeys: ReadonlyMap<PaneColumnId, number>;
}

const ratioWeights: Record<ChildPaneRatio, readonly [number, number]> = {
  '1/2': [1, 1],
  '2/3': [1, 2],
  '1/3': [2, 1],
};

const ratioValues: Array<readonly [ChildPaneRatio, number]> = [
  ['1/3', 1 / 3],
  ['1/2', 1 / 2],
  ['2/3', 2 / 3],
];

const childRatioFromTiles = (parent: PaneTile, child: PaneTile): ChildPaneRatio => {
  const childShare = child.weight / (parent.weight + child.weight);
  let nearest = ratioValues[0]!;
  for (const candidate of ratioValues.slice(1)) {
    if (Math.abs(candidate[1] - childShare) < Math.abs(nearest[1] - childShare)) {
      nearest = candidate;
    }
  }
  return nearest[0];
};

const paneTargetFromPane = (pane: Pane): PaneTarget => {
  const { key: _key, child: _child, ...target } = pane;
  return target;
};

const paneTargetsEqual = (left: PaneTarget, right: PaneTarget): boolean => {
  if (left.type !== right.type) return false;
  switch (left.type) {
    case 'SPACE':
    case 'SPACE_SETTINGS':
    case 'SPACE_GREETING':
    case 'CREATE_CHANNEL':
    case 'SPACE_MEMBERS':
      return left.spaceId === (right as typeof left).spaceId;
    case 'CHANNEL':
    case 'CHANNEL_SETTINGS':
    case 'CHANNEL_TOPIC':
    case 'CHANNEL_EXPORT':
      return left.channelId === (right as typeof left).channelId;
    case 'CHARACTER': {
      const other = right as typeof left;
      return left.spaceId === other.spaceId && left.characterId === other.characterId;
    }
    case 'PROFILE':
      return left.userId === (right as typeof left).userId;
    case 'EMPTY':
    case 'SETTINGS':
    case 'HELP':
    case 'WELCOME':
    case 'CREATE_SPACE':
    case 'LOGIN':
    case 'SIGN_UP':
    case 'RESET_PASSWORD':
      return true;
  }
};

const nextPaneKey = (used: Set<number>): number => {
  for (let key = 0; ; key++) {
    if (!used.has(key)) return key;
  }
};

export const adaptPaneLayoutForPaneList = (layout: PaneLayout): PaneLayout => {
  const columns: PaneLayoutColumn[] = [];
  for (const column of layout.columns) {
    for (let index = 0; index < column.tiles.length; index += 2) {
      columns.push({
        width: index === 0 ? column.width : DEFAULT_PANE_COLUMN_WIDTH,
        collapsed: index === 0 && column.collapsed,
        tiles: column.tiles.slice(index, index + 2),
      });
    }
  }
  for (const pane of layout.transient) {
    columns.push({
      width: DEFAULT_PANE_COLUMN_WIDTH,
      collapsed: false,
      tiles: [
        {
          target: pane.target,
          weight: DEFAULT_PANE_TILE_WEIGHT,
          collapsed: false,
        },
      ],
    });
  }
  return { columns, transient: [] };
};

export const createPaneWorkspaceCompatibility = (
  workspace: PaneWorkspace,
): PaneWorkspaceCompatibility => {
  assertPaneWorkspace(workspace);
  return {
    workspace,
    columnKeys: new Map(workspace.columns.map((column, index) => [column.id, index])),
  };
};

export const panesFromWorkspaceCompatibility = ({
  workspace,
  columnKeys,
}: PaneWorkspaceCompatibility): Pane[] =>
  workspace.columns.map((column, index) => {
    const parent = column.tiles[0]!;
    const child = column.tiles[1];
    const key = columnKeys.get(column.id) ?? index;
    return {
      ...workspace.panes[parent.paneId]!.target,
      key,
      ...(child
        ? {
            child: {
              pane: workspace.panes[child.paneId]!.target,
              ratio: childRatioFromTiles(parent, child),
            },
          }
        : {}),
    };
  });

export const updatePaneWorkspaceFromPanes = (
  state: PaneWorkspaceCompatibility,
  panes: Pane[],
): PaneWorkspaceCompatibility => {
  const previousColumns = new Map<number, PaneColumn>();
  for (const column of state.workspace.columns) {
    const key = state.columnKeys.get(column.id);
    if (key != null) previousColumns.set(key, column);
  }

  const targets = panes.map((pane) => ({
    parent: paneTargetFromPane(pane),
    child: pane.child?.pane,
  }));
  const previousInstances = state.workspace.columns.flatMap((column) =>
    column.tiles.map((tile) => state.workspace.panes[tile.paneId]!),
  );
  const previousTiles = new Map(
    state.workspace.columns.flatMap((column) =>
      column.tiles.map((tile) => [tile.paneId, tile] as const),
    ),
  );
  const usedPaneIds = new Set<PaneId>();
  const reserved = targets.map(({ parent, child }, index) => {
    const previousColumn = previousColumns.get(panes[index]!.key);
    const reserve = (target: PaneTarget | undefined, tileIndex: number) => {
      if (!target) return undefined;
      const tile = previousColumn?.tiles[tileIndex];
      const instance = tile ? state.workspace.panes[tile.paneId] : undefined;
      if (!instance || !paneTargetsEqual(instance.target, target)) return undefined;
      usedPaneIds.add(instance.id);
      return instance;
    };
    return { parent: reserve(parent, 0), child: reserve(child, 1) };
  });
  const takePaneInstance = (
    target: PaneTarget,
    reservedInstance: PaneInstance | undefined,
    previousColumn: PaneColumn | undefined,
  ): PaneInstance => {
    if (reservedInstance) return reservedInstance;
    const matchesTarget = (instance: PaneInstance) =>
      !usedPaneIds.has(instance.id) && paneTargetsEqual(instance.target, target);
    const previous =
      previousColumn?.tiles
        .map((tile) => state.workspace.panes[tile.paneId]!)
        .find(matchesTarget) ?? previousInstances.find(matchesTarget);
    const instance = previous ?? { id: makeId(), target };
    usedPaneIds.add(instance.id);
    return instance;
  };

  const instances = Object.create(null) as Record<PaneId, PaneInstance>;
  const columns: PaneColumn[] = [];
  const columnKeys = new Map<PaneColumnId, number>();
  const newColumnIds = new Set<PaneColumnId>();
  for (const [index, pane] of panes.entries()) {
    const previousColumn = previousColumns.get(pane.key);
    const columnId = previousColumn?.id ?? makeId();
    if (!previousColumn) newColumnIds.add(columnId);
    const target = targets[index]!;
    const parent = takePaneInstance(target.parent, reserved[index]!.parent, previousColumn);
    instances[parent.id] = parent;

    let tiles: PaneTile[];
    if (pane.child) {
      const child = takePaneInstance(pane.child.pane, reserved[index]!.child, previousColumn);
      instances[child.id] = child;
      const [parentWeight, childWeight] = ratioWeights[pane.child.ratio];
      tiles = [
        {
          paneId: parent.id,
          weight: parentWeight,
          collapsed: previousTiles.get(parent.id)?.collapsed ?? false,
        },
        {
          paneId: child.id,
          weight: childWeight,
          collapsed: previousTiles.get(child.id)?.collapsed ?? false,
        },
      ];
    } else {
      tiles = [
        {
          paneId: parent.id,
          weight: previousTiles.get(parent.id)?.weight ?? DEFAULT_PANE_TILE_WEIGHT,
          collapsed: previousTiles.get(parent.id)?.collapsed ?? false,
        },
      ];
    }
    columns.push({
      id: columnId,
      width: previousColumn?.width ?? DEFAULT_PANE_COLUMN_WIDTH,
      collapsed: previousColumn?.collapsed ?? false,
      tiles,
    });
    columnKeys.set(columnId, pane.key);
  }

  const previousFocus = (() => {
    const focusedPaneId = state.workspace.focusedPaneId;
    if (focusedPaneId == null) return null;
    for (const column of state.workspace.columns) {
      const tileIndex = column.tiles.findIndex((tile) => tile.paneId === focusedPaneId);
      const key = state.columnKeys.get(column.id);
      if (tileIndex !== -1 && key != null) return { key, tileIndex };
    }
    return null;
  })();
  const newColumn = columns.find((column) => newColumnIds.has(column.id));
  const focusedPaneId = (() => {
    if (newColumn) return newColumn.tiles[0]!.paneId;
    if (state.workspace.focusedPaneId != null && instances[state.workspace.focusedPaneId] != null) {
      return state.workspace.focusedPaneId;
    }
    if (previousFocus) {
      const column = columns.find((item) => columnKeys.get(item.id) === previousFocus.key);
      if (column) return column.tiles[previousFocus.tileIndex]?.paneId ?? column.tiles[0]!.paneId;
    }
    return columns[0]?.tiles[0]?.paneId ?? null;
  })();
  const workspace = { panes: instances, columns, transient: [], focusedPaneId };
  assertPaneWorkspace(workspace);
  return { workspace, columnKeys };
};

export const updatePaneWorkspaceCompatibility = (
  state: PaneWorkspaceCompatibility,
  workspace: PaneWorkspace,
): PaneWorkspaceCompatibility => {
  assertPaneWorkspace(workspace);
  const used = new Set<number>();
  const columnKeys = new Map<PaneColumnId, number>();
  for (const column of workspace.columns) {
    const key = state.columnKeys.get(column.id);
    if (key == null || used.has(key)) continue;
    used.add(key);
    columnKeys.set(column.id, key);
  }
  for (const column of workspace.columns) {
    if (columnKeys.has(column.id)) continue;
    const key = nextPaneKey(used);
    used.add(key);
    columnKeys.set(column.id, key);
  }
  return { workspace, columnKeys };
};
