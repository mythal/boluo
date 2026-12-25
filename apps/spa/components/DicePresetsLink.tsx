import { link } from '@boluo/ui/classes';
import clsx from 'clsx';
import { type FC, type ReactNode } from 'react';
import { useOpenPane } from '../hooks/useOpenPane';

export const DicePresetsLink: FC<{ spaceId: string; children: ReactNode }> = ({
  spaceId,
  children,
}) => {
  const openPane = useOpenPane();
  return (
    <button
      type="button"
      className={clsx(link, 'cursor-pointer')}
      onClick={() => openPane({ type: 'DICE_PRESETS', spaceId })}
    >
      {children}
    </button>
  );
};
