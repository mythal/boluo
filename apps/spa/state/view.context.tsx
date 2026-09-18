import { createContext, type FC, type ReactNode, useMemo } from 'react';
import type { PaneColumnId, PaneId } from './pane-workspace.types';

interface PaneContextValue {
  paneId: PaneId | null;
  columnId: PaneColumnId | null;
  isFocused: boolean;
  canClose: boolean;
  tileIndex: number | null;
}

export const PaneContext = createContext<PaneContextValue>({
  paneId: null,
  columnId: null,
  isFocused: true,
  canClose: false,
  tileIndex: null,
});

interface Props {
  children: ReactNode;
  paneId: PaneId;
  columnId: PaneColumnId;
  tileIndex: number;
  isFocused: boolean;
  canClose?: boolean;
}

export const PaneProvider: FC<Props> = ({
  paneId,
  columnId,
  tileIndex,
  isFocused,
  children,
  canClose = true,
}) => {
  const value: PaneContextValue = useMemo(
    () => ({ paneId, columnId, tileIndex, isFocused, canClose }),
    [canClose, columnId, isFocused, paneId, tileIndex],
  );
  return <PaneContext value={value}>{children}</PaneContext>;
};
