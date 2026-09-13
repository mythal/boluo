import { createContext, use } from 'react';
import { type PointerEvent as ReactPointerEvent } from 'react';
import type { PaneColumnId } from '../state/pane-workspace.types';
import type { PaneDragSource } from '../state/pane-workspace-actions';

export interface PaneDragContextValue {
  canDrag: boolean;
  dragSource: PaneDragSource | null;
  onHandlePointerDown?: (
    source: PaneDragSource,
    event: ReactPointerEvent<HTMLElement>,
  ) => void;
  registerColumnRef?: (columnId: PaneColumnId, node: HTMLDivElement | null) => void;
}

const defaultPaneDragContext: PaneDragContextValue = {
  canDrag: false,
  dragSource: null,
};

export const PaneDragContext = createContext<PaneDragContextValue>(defaultPaneDragContext);
export const usePaneDrag = () => use(PaneDragContext);
