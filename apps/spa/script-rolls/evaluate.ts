import type { Entity, EvaluatedExpr, ExprNode } from '@boluo/api';
import { evaluate, makeRng, childNodes, type ScriptNode, scriptNodes } from '@boluo/interpreter';

export type EvaluatedEntity = Exclude<Entity, { type: 'Expr' }> | EvaluatedExpr;

export const evaluateEntities = (
  entities: readonly Entity[],
  seed: number[],
  readScript?: (node: ScriptNode) => number,
): EvaluatedEntity[] => {
  const rng = makeRng(seed);
  return entities.map((entity): EvaluatedEntity =>
    entity.type === 'Expr'
      ? {
          type: 'EvaluatedExpr',
          node: evaluate(entity.node, rng, readScript),
          start: entity.start,
          len: entity.len,
        }
      : entity,
  );
};

export const messageScripts = (evaluated: readonly EvaluatedEntity[]): ScriptNode[] =>
  evaluated.flatMap((entity) => (entity.type === 'EvaluatedExpr' ? scriptNodes(entity.node) : []));

const assetIds = (node: ExprNode): string[] =>
  node.type === 'ScriptRoll' ? [node.scriptAssetId] : childNodes(node).flatMap(assetIds);

export const calledScriptAssetIds = (entities: readonly Entity[]): Set<string> =>
  new Set(entities.flatMap((entity) => (entity.type === 'Expr' ? assetIds(entity.node) : [])));

export const rolledScripts = (entities: readonly Entity[], seed: number[]): ScriptNode[] =>
  // Most messages call no script, so do not roll them just to find out.
  calledScriptAssetIds(entities).size > 0 ? messageScripts(evaluateEntities(entities, seed)) : [];
