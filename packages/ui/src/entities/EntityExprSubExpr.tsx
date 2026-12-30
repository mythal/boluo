import { EntityExprNode } from './EntityExprNode';
import { IsTopLevelContext, useIsTopLevel } from './top-level';
import { type FC, type ReactNode } from 'react';
import { RollLabel } from './RollLabel';
import { RollBox } from './RollBox';
import { Result } from './Result';
import type { MaybeEvalutedExprOf } from '@boluo/api';

interface Props {
  node: MaybeEvalutedExprOf<'SubExpr'>;
}

const PresetExpr: FC<Props & { name: string }> = ({ node, name }) => {
  const isTopLevel = useIsTopLevel();
  const inner = 'evaluatedNode' in node ? node.evaluatedNode : node.node;
  // Arithmetic only shows its own total at the top level.
  const needsTotal = !isTopLevel && inner.type === 'Binary' && 'value' in node;
  return (
    <RollBox>
      <RollLabel presetName={name} />
      <EntityExprNode node={inner} />
      {needsTotal && <Result>{node.value}</Result>}
    </RollBox>
  );
};

export const EntityExprSubExpr: FC<Props> = ({ node }) => {
  const isTopLevel = useIsTopLevel();
  if (node.name) return <PresetExpr node={node} name={node.name} />;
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
