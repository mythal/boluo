import { EntityExprNode } from './EntityExprNode';
import { IsTopLevelContext, useIsTopLevel } from './top-level';
import { type ReactNode } from 'react';
import { Result } from './Result';
import type { MaybeEvalutedExprOf } from '@boluo/api';

interface Props {
  node: MaybeEvalutedExprOf<'SubExpr'>;
}

export const EntityExprSubExpr = ({ node }: Props) => {
  const isTopLevel = useIsTopLevel();
  let resultNode: ReactNode = null;
  if (isTopLevel && 'evaluatedNode' in node) {
    resultNode = <Result final>{node.value}</Result>;
  }
  const inner = 'evaluatedNode' in node ? node.evaluatedNode : node.node;
  const entityNode = (
    <span className="EntityExprSubExpr">
      (<EntityExprNode node={inner} />){resultNode}
    </span>
  );
  if (isTopLevel) {
    return <IsTopLevelContext value={false}>{entityNode}</IsTopLevelContext>;
  } else {
    return entityNode;
  }
};
