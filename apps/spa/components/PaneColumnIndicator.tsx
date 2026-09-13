import { useAtomValue } from 'jotai';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { focusedPaneColumnIdAtom, paneColumnsAtom } from '../state/view.atoms';
import { isSidebarExpandedAtom } from '../state/ui.atoms';

const DISPLAY_DURATION = 1000;

export const PaneColumnIndicator = () => {
  const columns = useAtomValue(paneColumnsAtom);
  const focusedColumnId = useAtomValue(focusedPaneColumnIdAtom);
  const isSidebarExpanded = useAtomValue(isSidebarExpandedAtom);
  const [visible, setVisible] = useState(false);
  const timeoutRef = useRef<number | undefined>(undefined);
  const previous = useRef({ columnCount: columns.length, focusedColumnId });

  const showTemporarily = useCallback(() => {
    window.clearTimeout(timeoutRef.current);
    setVisible(true);
    timeoutRef.current = window.setTimeout(() => setVisible(false), DISPLAY_DURATION);
  }, []);

  useEffect(() => {
    const columnCount = columns.length;
    const changed =
      previous.current.columnCount !== columnCount ||
      previous.current.focusedColumnId !== focusedColumnId;
    previous.current = { columnCount, focusedColumnId };
    if (columnCount <= 1 || !changed) return;
    const frame = window.requestAnimationFrame(showTemporarily);
    return () => window.cancelAnimationFrame(frame);
  }, [columns.length, focusedColumnId, showTemporarily]);

  useEffect(() => {
    const handleFocus = () => {
      if (columns.length > 1) showTemporarily();
    };
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
    };
  }, [columns.length, showTemporarily]);

  useEffect(() => {
    return () => window.clearTimeout(timeoutRef.current);
  }, []);

  const activeIndex = useMemo(() => {
    if (columns.length === 0) return -1;
    const index = columns.findIndex((column) => column.id === focusedColumnId);
    return index === -1 ? 0 : index;
  }, [columns, focusedColumnId]);

  if (columns.length <= 1) {
    return null;
  }

  return (
    <div
      data-sidebar-expanded={isSidebarExpanded ? 'true' : 'false'}
      className={clsx(
        'pointer-events-none fixed top-8 z-30 -translate-x-1/2 transition-opacity duration-200',
        'data-[sidebar-expanded=false]:left-1/2 data-[sidebar-expanded=true]:left-[calc(50%+var(--spacing-sidebar)/2)]',
        visible ? 'opacity-100' : 'opacity-0',
      )}
    >
      <div className="bg-surface-unit/90 border-border-default text-text-primary flex items-center gap-2 rounded-full border px-3 py-2 shadow-md backdrop-blur-sm">
        {columns.map((column, index) => {
          const isActive = index === activeIndex;
          return (
            <span
              key={column.id}
              className={clsx(
                'block h-2 w-2 rounded-full transition-all duration-300',
                isActive ? 'bg-brand-strong w-4' : 'bg-surface-muted',
              )}
            />
          );
        })}
      </div>
    </div>
  );
};
