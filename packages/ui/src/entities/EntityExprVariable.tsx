import VariableIcon from '@boluo/icons/Variable';
import type { ExprOf } from '@boluo/api';
import { type FC } from 'react';
import { RollBox } from './RollBox';
import { Result } from './Result';
import { useIsTopLevel } from './top-level';

interface UnboxedVariableProps {
  name: string;
  value: number;
  final?: boolean;
}

export const UnboxedVariable: FC<UnboxedVariableProps> = ({ name, value, final }) => (
  <span className="UnboxedVariable">
    <VariableIcon className="text-text-muted mr-0.5 inline-block h-[1em] w-[1em]" />
    {name}{' '}
    <Result final={final} noEqual>
      {value}
    </Result>
  </span>
);

export const EntityExprVariable: FC<{ node: ExprOf<'Variable'> }> = ({ node }) => {
  const topLevel = useIsTopLevel();
  return (
    <RollBox>
      <UnboxedVariable name={node.name} value={node.value} final={topLevel} />
    </RollBox>
  );
};
