import { createContext, type MouseEvent, type PointerEvent, type ReactNode, use } from 'react';

type PaneFocusIndicator = 'top-line' | 'header-only' | 'none';
type PaneFrameSizing = 'fill' | 'content';

export interface PaneFrameContextValue {
  focusIndicator: PaneFocusIndicator;
  sizing?: PaneFrameSizing;
  onClose?: () => void;
  expandHeight?: () => void;
  headerLeading?: ReactNode;
  headerTrailing?: ReactNode;
  onHeaderPointerDown?: (event: PointerEvent<HTMLDivElement>) => void;
  onHeaderDoubleClick?: (event: MouseEvent<HTMLDivElement>) => void;
}

const defaultFrameContext: PaneFrameContextValue = {
  focusIndicator: 'none',
};

export const PaneFrameContext = createContext<PaneFrameContextValue>(defaultFrameContext);

export const usePaneFrame = (): PaneFrameContextValue => use(PaneFrameContext);
