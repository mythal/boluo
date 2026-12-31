import { type EntityOf } from '@boluo/api';
import type { FC } from 'react';
import { type HighlightableProps, HighlightedText } from './HighlightedText';

interface Props extends HighlightableProps {
  source: string;
  entity: EntityOf<'Strike'>;
}

export const EntityStrike: FC<Props> = ({ source, entity: { child }, highlights }) => {
  return (
    <del className="EntityStrike line-through">
      <HighlightedText source={source} span={child} highlights={highlights} />
    </del>
  );
};
