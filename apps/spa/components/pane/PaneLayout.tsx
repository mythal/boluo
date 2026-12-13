import { useElementSize } from '@boluo/hooks/useElementSize';
import { useAtomValue, useSetAtom } from 'jotai';
import { type FC, type ReactNode, useLayoutEffect, useRef } from 'react';
import { useIsMobileViewport } from '../../breakpoint';
import { useSendStatus } from '../../hooks/useSendStatus';
import { resolveFallbackCanvasSize } from '../../state/panes';
import { dockedLayoutAtom, paneCanvasSizeAtom, paneWorkspaceAtom } from '../../state/view.atoms';
import { FloatingPaneLayer } from './FloatingPaneLayer';
import { MainSubPaneLayout } from './MainSubPaneLayout';
import { MobilePaneLayout } from './MobilePaneLayout';
import { ModalPaneLayer } from './ModalPaneLayer';
import { PaneToast } from './PaneToast';
import { TiledPaneLayout } from './TiledPaneLayout';

interface Props {
  defaultPane?: ReactNode;
}

export const PaneLayout: FC<Props> = ({ defaultPane }) => {
  useSendStatus();
  const layout = useAtomValue(dockedLayoutAtom);
  const dispatch = useSetAtom(paneWorkspaceAtom);
  const setCanvasSize = useSetAtom(paneCanvasSizeAtom);
  const isMobile = useIsMobileViewport();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const measuredSize = useElementSize(containerRef);

  useLayoutEffect(() => {
    if (measuredSize && measuredSize.width > 0 && measuredSize.height > 0) {
      setCanvasSize(measuredSize);
    }
  }, [measuredSize, setCanvasSize]);

  useLayoutEffect(() => {
    return () => setCanvasSize(null);
  }, [setCanvasSize]);

  const canvas =
    measuredSize && measuredSize.width > 0 && measuredSize.height > 0
      ? measuredSize
      : resolveFallbackCanvasSize(isMobile);

  useLayoutEffect(() => {
    if (isMobile && layout.mode === 'tiled') {
      dispatch({ type: 'EXIT_TILED', canvasSize: canvas, isMobile: true });
    }
  }, [canvas, dispatch, isMobile, layout.mode]);

  return (
    <div
      ref={containerRef}
      className="PaneLayout relative flex h-full min-h-0 w-full flex-1 overflow-hidden"
    >
      {isMobile ? (
        layout.mode === 'main-sub' ? (
          <MobilePaneLayout
            layout={layout}
            defaultPane={defaultPane}
            canvasWidth={canvas.width}
            canvasHeight={canvas.height}
          />
        ) : null
      ) : layout.mode === 'tiled' ? (
        <TiledPaneLayout layout={layout} canvasWidth={canvas.width} />
      ) : (
        <MainSubPaneLayout layout={layout} defaultPane={defaultPane} canvasWidth={canvas.width} />
      )}

      {!isMobile && <FloatingPaneLayer canvasWidth={canvas.width} canvasHeight={canvas.height} />}
      <ModalPaneLayer />
      <PaneToast />
    </div>
  );
};
