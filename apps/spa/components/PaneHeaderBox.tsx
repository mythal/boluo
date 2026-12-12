import Square from '@boluo/icons/Square';
import { PaneBanner } from '@boluo/ui/PaneBanner';
import { stopPropagation } from '@boluo/utils/browser';
import clsx from 'clsx';
import type { FC, ReactNode, SyntheticEvent } from 'react';
import { usePaneBanner, useSetBanner } from '../hooks/useBanner';
import { usePaneSlotContext } from '../state/view.context';
import { ClosePaneButton } from './ClosePaneButton';
import { usePaneFrame } from './pane/PaneFrameContext';

const INTERACTIVE_TARGET_SELECTOR = 'button, a, input, select, textarea';

const isHeaderBackgroundEvent = (e: SyntheticEvent<HTMLDivElement>): boolean =>
  e.currentTarget.contains(e.target as Node) &&
  !(e.target as HTMLElement).closest(INTERACTIVE_TARGET_SELECTOR);

interface Props {
  withoutDefaultOperators?: boolean;
  children: ReactNode;
  operators?: ReactNode;
  icon?: ReactNode;
  subheader?: ReactNode;
}

export const PaneHeaderBox: FC<Props> = ({
  children,
  operators,
  icon,
  subheader,
  withoutDefaultOperators = false,
}) => {
  const { focused: isFocused } = usePaneSlotContext();
  const frame = usePaneFrame();
  const paneBanner = usePaneBanner();
  const setBanner = useSetBanner();

  const showClose = !withoutDefaultOperators && frame.onClose != null;

  const resolvedIcon = icon ?? <Square />;
  const headerActive = isFocused || frame.focusIndicator === 'none';
  const isDraggableHeader = frame.onHeaderPointerDown != null;

  return (
    <div className="PaneHeaderBox flex min-h-0 flex-col">
      <div
        onPointerDown={
          frame.onHeaderPointerDown
            ? (e) => {
                if (isHeaderBackgroundEvent(e)) frame.onHeaderPointerDown!(e);
              }
            : undefined
        }
        onDoubleClick={
          frame.onHeaderDoubleClick
            ? (e) => {
                if (isHeaderBackgroundEvent(e)) frame.onHeaderDoubleClick!(e);
              }
            : undefined
        }
        className={clsx(
          'min-h-pane-header relative flex items-center gap-1.5 pr-2 text-sm',
          frame.headerLeading ? 'pl-2' : 'pl-pane',
          isDraggableHeader && 'cursor-grab touch-none select-none active:cursor-grabbing',
        )}
      >
        {frame.headerLeading && (
          <div className="inline-flex shrink-0 items-center" onClick={stopPropagation}>
            {frame.headerLeading}
          </div>
        )}
        <span
          className={clsx(
            'inline-flex shrink-0 items-center justify-center',
            headerActive ? 'text-text-muted' : 'text-text-muted/50',
          )}
        >
          {resolvedIcon}
        </span>
        <div className="inline-flex min-w-0 grow flex-nowrap items-center">
          <div
            className={clsx(
              'shrink overflow-hidden text-ellipsis whitespace-nowrap',
              headerActive ? 'text-text-primary' : 'text-text-subtle',
            )}
          >
            {children}
          </div>
        </div>
        {(operators != null || frame.headerTrailing != null || showClose) && (
          <div
            className="ml-1 inline-flex flex-none items-center gap-0.5"
            onClick={stopPropagation}
          >
            {operators}
            {frame.headerTrailing}
            {showClose && <ClosePaneButton />}
          </div>
        )}
      </div>
      {paneBanner.content && <PaneBanner onDismiss={() => setBanner(null)} banner={paneBanner} />}
      {subheader != null && <div className="min-h-0 overflow-y-auto">{subheader}</div>}
    </div>
  );
};
