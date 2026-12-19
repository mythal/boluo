import clsx from 'clsx';
import { type FC } from 'react';
import { MAX_TEXT_GRAPHEMES } from '../text';

const COUNTER_THRESHOLD = MAX_TEXT_GRAPHEMES - 20;

interface GraphemeCounterProps {
  readonly count: number;
  readonly className?: string;
}

export const GraphemeCounter: FC<GraphemeCounterProps> = ({ count, className }) => {
  if (count < COUNTER_THRESHOLD) return null;
  return (
    <span
      className={clsx(
        'text-xs tabular-nums',
        count > MAX_TEXT_GRAPHEMES ? 'text-state-danger-text font-medium' : 'text-text-muted',
        className,
      )}
    >
      {count}/{MAX_TEXT_GRAPHEMES}
    </span>
  );
};
