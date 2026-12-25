import type { PartialCall } from '@boluo/interpreter';
import Cubes from '@boluo/icons/Cubes';
import { type FC } from 'react';
import { RollBox } from './RollBox';

export const PartialPresetCall: FC<{ call: PartialCall }> = ({
  call: { before, after, preset, params },
}) => (
  <>
    {before}
    <RollBox>
      <Cubes className="inline" /> {preset}
      {params.map(({ name, text }) => (
        <span key={name}>
          {' '}
          {text ?? <span className="font-bold">??</span>}
          <span className="text-text-muted text-xs">({name})</span>
        </span>
      ))}
    </RollBox>
    {after}
  </>
);
