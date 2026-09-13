import {
  type CSSProperties,
  type FC,
  type ReactNode,
  Suspense,
  use,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Loading } from '@boluo/ui/Loading';
import { type ChildrenProps } from '@boluo/types';
import clsx from 'clsx';
import { scrollPaneIntoView, usePaneFocus } from '../hooks/usePaneFocus';
import { Delay } from '@boluo/ui/Delay';
import { PaneBodyError } from './PaneBodyError';
import { BannerContext } from '../hooks/useBannerNode';
import { PaneContext } from '../state/view.context';
import { usePaneDrag } from '../hooks/usePaneDrag';

interface Props extends ChildrenProps {
  header?: ReactNode;
  standaloneSizeLevel?: number | undefined;
}

const Placeholder = () => {
  return <div className="h-full"></div>;
};

export const PaneBox: FC<Props> = ({ header, children, standaloneSizeLevel = 0 }) => {
  const { paneId, isFocused, tileIndex } = use(PaneContext);
  const paneBoxRef = useRef<HTMLDivElement | null>(null);
  const bannerRef = useRef<HTMLDivElement | null>(null);
  const focus = usePaneFocus(paneBoxRef);
  const { dragSource } = usePaneDrag();
  const [animateIn, setAnimateIn] = useState(false);
  const isDraggingCurrentPane = dragSource?.kind === 'tile' && dragSource.paneId === paneId;
  const isLowerTile = tileIndex != null && tileIndex > 0;

  useEffect(() => {
    const animation = requestAnimationFrame(() => {
      setAnimateIn(true);
    });
    return () => cancelAnimationFrame(animation);
  }, []);

  useEffect(() => {
    if (!isFocused) return;
    scrollPaneIntoView(paneBoxRef.current);
  }, [isFocused]);

  const content = (
    <div
      ref={paneBoxRef}
      onClick={focus}
      className={clsx(
        '@container relative flex h-full min-h-0 flex-[1_1_100%] flex-col',
        isLowerTile && 'border-border-subtle border-t',
        isDraggingCurrentPane && isLowerTile && 'opacity-50',
        animateIn && 'animate-pane-pop-in',
      )}
    >
      {header}
      <div
        ref={bannerRef}
        className={`${isFocused ? 'border-border-default' : 'border-border-subtle'} border-b`}
      ></div>

      <div
        onFocus={focus}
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

  const growStyle: CSSProperties = {
    ['--pane-flex-grow' as string]: (1 + standaloneSizeLevel * 0.25).toString(),
    ['--pane-min-delta' as string]: `${standaloneSizeLevel * 4}vw`,
  };
  return (
    <BannerContext value={bannerRef}>
      <div
        style={growStyle}
        className={clsx(
          'PaneColumn min-w-pane-min flex h-full flex-[0_0_0] flex-col max-md:flex-[1_1_100%]',
          'md:min-w-[max(calc(40%+var(--pane-min-delta,0)),375px)] md:flex-[var(--pane-flex-grow,1)_1]',
          'lg:min-w-[max(calc(38%+var(--pane-min-delta,0)),375px)]',
          'xl:min-w-[max(calc(32%+var(--pane-min-delta,0)),375px)]',
          '2xl:min-w-[max(calc(30%+var(--pane-min-delta,0)),375px)]',
          'min-[1890px]:min-w-[max(calc(20%+var(--pane-min-delta,0)),375px)]',
          'min-[2220px]:min-w-[max(calc(16%+var(--pane-min-delta,0)),375px)]',
        )}
      >
        {content}
      </div>
    </BannerContext>
  );
};
