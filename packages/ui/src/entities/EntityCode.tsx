import { type FC } from 'react';
import type { EntityOf } from '@boluo/api';
import { CopyableCode } from '../CopyableCode';

interface Props {
  source: string;
  entity: EntityOf<'Code'>;
}

export const EntityCode: FC<Props> = ({
  source,
  entity: {
    child: { start, len },
  },
}) => (
  <CopyableCode
    text={source.substring(start, start + len)}
    className="EntityCode px-1 font-mono text-[0.9em] leading-none"
  />
);
