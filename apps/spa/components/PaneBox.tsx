import { type ChildrenProps } from '@boluo/types';
import { Delay } from '@boluo/ui/Delay';
import { Loading } from '@boluo/ui/Loading';
import clsx from 'clsx';
import { type FC, type ReactNode, type Ref, Suspense, useRef } from 'react';
import { BannerContext } from '../hooks/useBannerNode';
import { usePaneFocus } from '../hooks/usePaneFocus';
import { usePaneSlotContext } from '../state/view.context';
import { ClosePaneButton } from './ClosePaneButton';
import { usePaneFrame } from './pane/PaneFrameContext';
import { PaneBodyError } from './PaneBodyError';

interface Props extends ChildrenProps {
  header?: ReactNode;
  /** `children`: the children own the main scroll container and keep fixed content below the header's fade. */
  scroll?: 'pane' | 'children';
  scrollContainerRef?: Ref<HTMLDivElement>;
}

export const PaneBox: FC<Props> = ({ header, children, scroll = 'pane', scrollContainerRef }) => {
  const { focused } = usePaneSlotContext();
  const frame = usePaneFrame();
  const bannerRef = useRef<HTMLDivElement | null>(null);
  const focusSlot = usePaneFocus();

  const hasHeader = header != null;
  const isContentSized = frame.sizing === 'content';
  const fallbackSizeClass = isContentSized ? 'min-h-28' : 'h-full';

  return (
    <BannerContext value={bannerRef}>
      <div
        onMouseDown={focusSlot}
        className={clsx(
          'PaneBox bg-pane-bg @container relative isolate flex min-h-0 w-full flex-col overflow-hidden',
          !isContentSized && 'h-full',
        )}
      >
        {hasHeader ? (
          <div className="z-pane-header relative flex max-h-1/2 shrink-0 flex-col">
            <div
              aria-hidden
              className="bg-pane-header-fade -bottom-pane-header-fade-overhang pointer-events-none absolute inset-x-0 top-0"
            />
            <div className="relative flex min-h-0 flex-col">
              {header}
              <div ref={bannerRef} />
            </div>
          </div>
        ) : (
          <>
            {frame.headerLeading && (
              <div className="z-pane-header h-pane-header absolute top-0 left-2 flex items-center">
                {frame.headerLeading}
              </div>
            )}
            {(frame.headerTrailing || frame.onClose) && (
              <div className="z-pane-header h-pane-header absolute top-0 right-2 inline-flex items-center gap-1">
                {frame.headerTrailing}
                <ClosePaneButton />
              </div>
            )}
            <div ref={bannerRef} className="z-pane-header relative shrink-0" />
          </>
        )}

        {frame.focusIndicator === 'top-line' && (
          <div
            aria-hidden
            className={clsx(
              'bg-border-focus z-pane-focus-line pointer-events-none absolute inset-x-0 top-0 h-px',
              'transition-opacity duration-150',
              focused ? 'opacity-100' : 'opacity-0',
            )}
          />
        )}

        <div
          ref={scrollContainerRef}
          onFocus={focusSlot}
          className={clsx(
            'bg-pane-bg relative min-h-0 grow overflow-x-hidden overflow-y-auto',
            hasHeader && '-mt-pane-header-fade-under',
            scroll === 'pane' && hasHeader && 'scroll-pt-pane-header-fade pt-pane-header-fade',
          )}
        >
          <Suspense
            fallback={
              <div className={clsx('flex items-center justify-center', fallbackSizeClass)}>
                <Loading />
              </div>
            }
          >
            <PaneBodyError>
              <Delay fallback={<div className={fallbackSizeClass} />}>{children}</Delay>
            </PaneBodyError>
          </Suspense>
        </div>
      </div>
    </BannerContext>
  );
};
