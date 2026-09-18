import { type FC, type ReactNode, Suspense, use, useEffect, useRef, useState } from 'react';
import { Loading } from '@boluo/ui/Loading';
import { type ChildrenProps } from '@boluo/types';
import clsx from 'clsx';
import { PaneColumnFrame, usePaneDrag, useRevealPane } from '@boluo/pane/react';
import { Delay } from '@boluo/ui/Delay';
import { PaneBodyError } from './PaneBodyError';
import { BannerContext } from '../hooks/useBannerNode';
import { PaneContext } from '../state/view.context';

interface Props extends ChildrenProps {
  header?: ReactNode;
  standaloneWidth?: number | undefined;
}

const Placeholder = () => {
  return <div className="h-full"></div>;
};

export const PaneBox: FC<Props> = ({ header, children, standaloneWidth = 1 }) => {
  const { paneId, isFocused, tileIndex } = use(PaneContext);
  const paneBoxRef = useRef<HTMLDivElement | null>(null);
  const bannerRef = useRef<HTMLDivElement | null>(null);
  const revealPane = useRevealPane();
  const revealStandalonePane = () => {
    if (paneId == null && paneBoxRef.current) revealPane(paneBoxRef.current);
  };
  const { dragSource } = usePaneDrag();
  const [animateIn, setAnimateIn] = useState(false);
  const isDraggingCurrentPane = paneId != null && dragSource?.paneId === paneId;
  const isLowerTile = tileIndex != null && tileIndex > 0;

  useEffect(() => {
    const animation = requestAnimationFrame(() => {
      setAnimateIn(true);
    });
    return () => cancelAnimationFrame(animation);
  }, []);

  useEffect(() => {
    if (paneId == null && isFocused && paneBoxRef.current) revealPane(paneBoxRef.current);
  }, [paneId, isFocused, revealPane]);

  const content = (
    <div
      ref={paneBoxRef}
      onClick={paneId == null ? revealStandalonePane : undefined}
      className={clsx(
        '@container relative flex h-full min-h-0 flex-[1_1_100%] flex-col',
        isLowerTile && 'border-border-subtle border-t',
        isDraggingCurrentPane && 'opacity-50',
        animateIn && 'animate-pane-pop-in',
      )}
    >
      {header}
      <div
        ref={bannerRef}
        className={`${isFocused ? 'border-border-default' : 'border-border-subtle'} border-b`}
      ></div>

      <div
        onFocus={paneId == null ? revealStandalonePane : undefined}
        className={clsx(
          'bg-pane-bg relative grow overflow-x-hidden overflow-y-auto transition-shadow duration-100',
          isFocused && 'shadow-pane-focus-shadow shadow-[0_10px_4px_-10px_inset]',
        )}
      >
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center">
              <Loading />
            </div>
          }
        >
          <PaneBodyError>
            <Delay fallback={<Placeholder />}>{children}</Delay>
          </PaneBodyError>
        </Suspense>
      </div>
    </div>
  );

  if (paneId != null) {
    return <BannerContext value={bannerRef}>{content}</BannerContext>;
  }

  return (
    <BannerContext value={bannerRef}>
      <PaneColumnFrame width={standaloneWidth}>{content}</PaneColumnFrame>
    </BannerContext>
  );
};
