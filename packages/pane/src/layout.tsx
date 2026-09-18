import clsx from 'clsx';
import { type ComponentProps, createContext, use, useCallback, useRef } from 'react';

const revealPane = (pane: HTMLElement, container?: HTMLElement | null) => {
  const rect = pane.getBoundingClientRect();
  const viewport = container?.getBoundingClientRect() ?? {
    left: 0,
    top: 0,
    right: window.innerWidth,
    bottom: window.innerHeight,
  };
  if (
    rect.left >= viewport.left &&
    rect.right <= viewport.right &&
    rect.top >= viewport.top &&
    rect.bottom <= viewport.bottom
  )
    return;
  pane.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
};

const PaneRevealContext = createContext<(pane: HTMLElement) => void>(revealPane);
export const useRevealPane = () => use(PaneRevealContext);

export const PaneViewport = ({ children, ...props }: Omit<ComponentProps<'div'>, 'ref'>) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const reveal = useCallback((pane: HTMLElement) => revealPane(pane, containerRef.current), []);
  return (
    <div {...props} ref={containerRef}>
      <PaneRevealContext value={reveal}>{children}</PaneRevealContext>
    </div>
  );
};

interface PaneColumnFrameProps extends ComponentProps<'div'> {
  width?: number;
  fill?: boolean;
}

export const PaneColumnFrame = ({
  width = 1,
  fill = false,
  className,
  style,
  ...props
}: PaneColumnFrameProps) => (
  <div
    {...props}
    style={{
      ['--pane-column-grow' as string]: width,
      ['--pane-min-delta' as string]: `${Math.max(0, width - 1) * 16}vw`,
      ...style,
    }}
    className={clsx(
      'PaneColumn min-w-pane-min flex h-full flex-[0_0_0] flex-col max-md:flex-[1_1_100%]',
      fill
        ? 'md:flex-[1_1_100%]'
        : [
            'md:min-w-[max(calc(40%+var(--pane-min-delta,0)),375px)] md:flex-[var(--pane-column-grow,1)_1]',
            'lg:min-w-[max(calc(38%+var(--pane-min-delta,0)),375px)]',
            'xl:min-w-[max(calc(32%+var(--pane-min-delta,0)),375px)]',
            '2xl:min-w-[max(calc(30%+var(--pane-min-delta,0)),375px)]',
            'min-[1890px]:min-w-[max(calc(20%+var(--pane-min-delta,0)),375px)]',
            'min-[2220px]:min-w-[max(calc(16%+var(--pane-min-delta,0)),375px)]',
          ],
      className,
    )}
  />
);
