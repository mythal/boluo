import { type EntityOf } from '@boluo/api';
import clsx from 'clsx';
import type { FC } from 'react';
import { type HighlightableProps, HighlightedText } from './HighlightedText';

interface Props extends HighlightableProps {
  source: string;
  entity: EntityOf<'StrongEmphasis'>;
  isAction?: boolean;
}

export const EntityStrongEmphasis: FC<Props> = ({
  source,
  entity: { child },
  highlights,
  isAction = false,
}) => {
  return (
    <strong
      className={clsx(
        'EntityStrongEmphasis',
        isAction ? 'decoration-text-subtle underline' : 'font-bold italic',
      )}
    >
      <HighlightedText source={source} span={child} highlights={highlights} />
    </strong>
  );
};
