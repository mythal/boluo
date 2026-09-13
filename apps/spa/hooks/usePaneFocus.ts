import { type RefObject, useCallback, use } from 'react';
import { PaneContext } from '../state/view.context';
import { usePaneActions } from './usePaneActions';

const isPaneVisible = (paneBox: HTMLElement, container: Element | null) => {
  const { left, right, top, bottom } = paneBox.getBoundingClientRect();
  if (container) {
    const containerRect = container.getBoundingClientRect();
    return (
      left >= containerRect.left &&
      right <= containerRect.right &&
      top >= containerRect.top &&
      bottom <= containerRect.bottom
    );
  }
  return left >= 0 && right <= window.innerWidth && top >= 0 && bottom <= window.innerHeight;
};

export const scrollPaneIntoView = (paneBox: HTMLElement | null) => {
  if (paneBox == null) return;
  const container = paneBox.closest('.ChatContentBox');
  if (isPaneVisible(paneBox, container)) {
    return;
  }
  paneBox.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
};

export const usePaneFocus = (ref: RefObject<HTMLDivElement | null>) => {
  const { paneId } = use(PaneContext);
  const { focusPane } = usePaneActions();
  return useCallback(() => {
    if (paneId != null) {
      focusPane(paneId);
    }
    scrollPaneIntoView(ref.current);
  }, [focusPane, paneId, ref]);
};
