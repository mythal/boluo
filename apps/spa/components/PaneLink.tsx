import { link } from '@boluo/ui/classes';
import clsx from 'clsx';
import { type FC, type ReactNode } from 'react';
import { useOpenPane } from '../hooks/useOpenPane';
import type { PaneData } from '../state/pane-specs';
import type { PanePlacement } from '../state/view.types';

interface Props {
  pane: PaneData;
  placement?: PanePlacement;
  children: ReactNode;
}

export const PaneLink: FC<Props> = ({ pane, placement, children }) => {
  const openPane = useOpenPane();
  return (
    <button
      type="button"
      className={clsx(link, 'cursor-pointer')}
      onClick={() => openPane(pane, placement)}
    >
      {children}
    </button>
  );
};
