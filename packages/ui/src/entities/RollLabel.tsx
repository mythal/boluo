import Cubes from '@boluo/icons/Cubes';
import { type FC } from 'react';
import { Delay } from '../Delay';
import { FallbackIcon } from '../FallbackIcon';

export const RollLabel: FC<{ presetName: string | null | undefined }> = ({ presetName }) => (
  <>
    <Delay fallback={<FallbackIcon />}>
      <Cubes className="inline" />
    </Delay>{' '}
    {presetName && <span>{presetName} </span>}
  </>
);
