import { atom, useAtomValue } from 'jotai';
import { createContext, type FC, type ReactNode, useMemo } from 'react';
import { paneWorkspaceAtom } from './view.atoms';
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
  canClose?: boolean;
}

export const PaneProvider: FC<Props> = ({
  paneId,
  columnId,
  tileIndex,
  children,
  canClose = true,
}) => {
  const isFocusedAtom = useMemo(
    () =>
      atom((get) => {
        return get(paneWorkspaceAtom).focusedPaneId === paneId;
      }),
    [paneId],
  );
  const isFocused = useAtomValue(isFocusedAtom);
  const value: PaneContextValue = useMemo(
    () => ({ paneId, columnId, tileIndex, isFocused, canClose }),
    [canClose, columnId, isFocused, paneId, tileIndex],
  );
  return <PaneContext value={value}>{children}</PaneContext>;
};
