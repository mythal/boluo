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
    className="EntityCode font-pixel px-1"
  />
);
