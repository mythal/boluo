import type { EntityOf } from '@boluo/api';
import clsx from 'clsx';
import type { FC } from 'react';
import { type HighlightableProps, HighlightedText } from './HighlightedText';

interface Props extends HighlightableProps {
  source: string;
  entity: EntityOf<'Emphasis'>;
  isAction?: boolean;
}

export const EntityEmphasis: FC<Props> = ({
  source,
  entity: { child },
  highlights,
  isAction = false,
}) => {
  return (
    <em
      className={clsx('EntityEmphasis', isAction ? 'decoration-text-subtle underline' : 'italic')}
    >
      <HighlightedText source={source} span={child} highlights={highlights} />
    </em>
  );
};
