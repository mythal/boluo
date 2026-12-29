import type { FC } from 'react';
import { type MaybeEvalutedExprOf } from '@boluo/api';
import { EntityExprFateDice as FateDice } from './EntityExprFateDice';
import { Result } from './Result';
import { useIsTopLevel } from './top-level';
import clsx from 'clsx';

interface Props {
  node: MaybeEvalutedExprOf<'FateRoll'>;
}

export const EntityExprFateRoll: FC<Props> = ({ node }) => {
  const isTopLevel = useIsTopLevel();
  const className = clsx('EntityExprFateRoll inline-flex h-full items-baseline gap-0.5');
  if ('values' in node) {
    const [first, second, third, fourth] = node.values;
    return (
      <div className={className}>
        <FateDice value={first} />
        <FateDice value={second} />
        <FateDice value={third} />
        <FateDice value={fourth} />
        <Result final={isTopLevel}>{node.value}</Result>
      </div>
    );
  } else {
    return (
      <div className={className}>
        <FateDice value={null} />
        <FateDice value={null} />
        <FateDice value={null} />
        <FateDice value={null} />
      </div>
    );
  }
};
