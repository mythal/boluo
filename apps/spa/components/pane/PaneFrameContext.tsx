import { createContext, type MouseEvent, type PointerEvent, type ReactNode, use } from 'react';

export interface PaneFrameContextValue {
  showTopFocusLine: boolean;
  headerAlwaysActive?: boolean;
  onClose?: () => void;
  headerLeading?: ReactNode;
  headerTrailing?: ReactNode;
  onHeaderPointerDown?: (event: PointerEvent<HTMLDivElement>) => void;
  onHeaderDoubleClick?: (event: MouseEvent<HTMLDivElement>) => void;
}

const defaultFrameContext: PaneFrameContextValue = {
  showTopFocusLine: false,
};

export const PaneFrameContext = createContext<PaneFrameContextValue>(defaultFrameContext);

export const usePaneFrame = (): PaneFrameContextValue => use(PaneFrameContext);
