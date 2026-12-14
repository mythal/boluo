import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type Area, NO_SAFE_INSETS, type SafeInsets } from './state';

interface ViewportNodes {
  viewport: HTMLDivElement | null;
  overlay: HTMLDivElement | null;
  topBar: HTMLDivElement | null;
  panel: HTMLDivElement | null;
  bottomBar: HTMLDivElement | null;
}

interface MeasuredInsets {
  readonly ruler: SafeInsets;
  readonly area: Area;
}

const measureViewportInsets = ({
  viewport,
  overlay,
  topBar,
  panel,
  bottomBar,
}: ViewportNodes): MeasuredInsets | null => {
  const viewportRect = viewport?.getBoundingClientRect();
  if (viewportRect == null) return null;

  const overlayStyle = overlay == null ? null : getComputedStyle(overlay);
  const gap = overlayStyle == null ? 0 : parseFloat(overlayStyle.rowGap) || 0;
  const paddingTop = overlayStyle == null ? 0 : parseFloat(overlayStyle.paddingTop) || 0;
  const paddingLeft = overlayStyle == null ? 0 : parseFloat(overlayStyle.paddingLeft) || 0;
  // Extra top padding beyond the base padding (e.g. a translucent pane header fade).
  const headerOverhang = paddingTop > paddingLeft ? Math.ceil(paddingTop) : 0;

  const topBarBottom =
    topBar != null ? Math.max(0, topBar.getBoundingClientRect().bottom - viewportRect.top) : null;
  const panelRight =
    panel != null ? Math.max(0, panel.getBoundingClientRect().right - viewportRect.left) : null;
  const bottomBarHeight =
    bottomBar != null
      ? Math.max(0, viewportRect.bottom - bottomBar.getBoundingClientRect().top)
      : 0;

  const rulerTop = topBarBottom != null ? Math.ceil(topBarBottom + gap) : headerOverhang;
  const rulerLeft = panelRight != null ? Math.ceil(panelRight + gap) : 0;
  const areaTop = topBarBottom ?? headerOverhang;
  const areaLeft = panelRight ?? 0;

  return {
    ruler: { top: rulerTop, left: rulerLeft },
    area: {
      x: areaLeft,
      y: areaTop,
      width: viewportRect.width - areaLeft,
      height: viewportRect.height - areaTop - bottomBarHeight,
    },
  };
};

export const useViewportInsets = (overlayClassName: string | undefined) => {
  const [insets, setInsets] = useState<MeasuredInsets | null>(null);
  const nodesRef = useRef<ViewportNodes>({
    viewport: null,
    overlay: null,
    topBar: null,
    panel: null,
    bottomBar: null,
  });
  const observerRef = useRef<ResizeObserver | null>(null);

  const sync = useCallback(() => {
    const measured = measureViewportInsets(nodesRef.current);
    if (measured == null) return;
    setInsets((current) =>
      current != null &&
      current.ruler.top === measured.ruler.top &&
      current.ruler.left === measured.ruler.left &&
      current.area.x === measured.area.x &&
      current.area.y === measured.area.y &&
      current.area.width === measured.area.width &&
      current.area.height === measured.area.height
        ? current
        : measured,
    );
  }, []);

  const observeNode = useCallback(
    (key: 'viewport' | 'topBar' | 'panel' | 'bottomBar', element: HTMLDivElement | null) => {
      nodesRef.current[key] = element;
      if (element == null) return;
      observerRef.current ??= new ResizeObserver(() => sync());
      const observer = observerRef.current;
      observer.observe(element);
      sync();
      return () => {
        observer.unobserve(element);
        if (nodesRef.current[key] === element) nodesRef.current[key] = null;
        sync();
      };
    },
    [sync],
  );

  useEffect(
    () => () => {
      observerRef.current?.disconnect();
      observerRef.current = null;
    },
    [],
  );

  useLayoutEffect(() => {
    sync();
  }, [overlayClassName, sync]);

  const setViewport = useCallback(
    (element: HTMLDivElement | null) => observeNode('viewport', element),
    [observeNode],
  );
  const setTopBar = useCallback(
    (element: HTMLDivElement | null) => observeNode('topBar', element),
    [observeNode],
  );
  const setPanel = useCallback(
    (element: HTMLDivElement | null) => observeNode('panel', element),
    [observeNode],
  );
  const setOverlay = useCallback(
    (element: HTMLDivElement | null) => {
      nodesRef.current.overlay = element;
      if (element != null) sync();
    },
    [sync],
  );
  const setBottomBar = useCallback(
    (element: HTMLDivElement | null) => observeNode('bottomBar', element),
    [observeNode],
  );

  const visibleArea = useCallback(
    (): Area | null => measureViewportInsets(nodesRef.current)?.area ?? null,
    [],
  );

  return {
    rulerInsets: insets?.ruler ?? NO_SAFE_INSETS,
    area: insets?.area ?? null,
    visibleArea,
    setViewport,
    setOverlay,
    setTopBar,
    setPanel,
    setBottomBar,
  } as const;
};
