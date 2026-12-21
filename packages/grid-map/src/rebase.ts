import {
  type CellChange,
  type LayerOp,
  applyChanges,
  applyLayerOp,
  changeKey,
  isInverseLayerOp,
  resolveLayerOp,
} from './command';
import { type CellDiff } from './diff';
import { type GridMap, cellEquals, findLayer, getCell, isInside, layerMetaMatches } from './model';

export interface Rebased {
  readonly map: GridMap;
  readonly diff: CellDiff;
  readonly overwritten: number;
}

const layerOpApplied = (map: GridMap, op: LayerOp): boolean => {
  switch (op.type) {
    case 'add':
      return findLayer(map, op.layer.id) != null;
    case 'remove':
      return findLayer(map, op.layer.id) == null;
    case 'update': {
      const layer = findLayer(map, op.id);
      return layer != null && layerMetaMatches(layer, op.after);
    }
    case 'move':
      return map.layers.findIndex((layer) => layer.id === op.id) === op.to;
    case 'setDefault':
      return map.defaultLayer === op.after;
  }
};

export const rebaseLayerOps = (
  remote: GridMap,
  ops: readonly LayerOp[],
): { readonly map: GridMap; readonly ops: readonly LayerOp[] } => {
  let map = remote;
  const kept: LayerOp[] = [];
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i]!;
    const nextOp = ops[i + 1];
    if (nextOp != null && isInverseLayerOp(op, nextOp) && !layerOpApplied(map, op)) {
      i++;
      continue;
    }
    if (layerOpApplied(map, op)) continue;
    const rebased = resolveLayerOp(map, op);
    if (rebased == null) continue;
    map = applyLayerOp(map, rebased);
    kept.push(rebased);
  }
  return { map, ops: kept };
};

/** Local changes win over remote ones to the same cell. */
export const rebase = (remote: GridMap, unsaved: CellDiff): Rebased => {
  const changes: CellChange[] = [];
  const diff = new Map<string, CellChange>();
  let overwritten = 0;
  for (const change of unsaved.values()) {
    if (findLayer(remote, change.layer) == null || !isInside(remote, change.x, change.y)) continue;
    const current = getCell(remote, change.layer, change.x, change.y);
    if (cellEquals(current, change.after)) continue;
    if (!cellEquals(current, change.before)) overwritten++;
    const rebased = { ...change, before: current };
    changes.push(rebased);
    diff.set(changeKey(change.layer, change.x, change.y), rebased);
  }
  return { map: applyChanges(remote, changes), diff, overwritten };
};
