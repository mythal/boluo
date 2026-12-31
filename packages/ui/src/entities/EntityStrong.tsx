import { type EntityOf } from '@boluo/api';
import type { FC } from 'react';
import { type HighlightableProps, HighlightedText } from './HighlightedText';

interface Props extends HighlightableProps {
  source: string;
  entity: EntityOf<'Strong'>;
}

export const EntityStrong: FC<Props> = ({ source, entity: { child }, highlights }) => {
  return (
    <strong className="EntityStrong">
      <HighlightedText source={source} span={child} highlights={highlights} />
    </strong>
  );
};
