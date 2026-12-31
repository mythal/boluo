import { type EntityOf } from '@boluo/api';
import type { FC } from 'react';
import { type HighlightableProps, HighlightedText } from './HighlightedText';

interface Props extends HighlightableProps {
  source: string;
  entity: EntityOf<'Text'>;
}

export const EntityText: FC<Props> = ({ source, entity, highlights }) => {
  return (
    <span className="EntityText">
      <HighlightedText source={source} span={entity} highlights={highlights} />
    </span>
  );
};
