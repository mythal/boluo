import { type FC, memo, type ReactNode, Suspense, useState } from 'react';
import { type Banner, emptyBanner, PaneBannerContext, ThrowBanner } from '../hooks/useBanner';
import type { PaneTarget } from '../state/pane-target';
import { PaneProvider } from '../state/view.context';
import type { PaneColumnId, PaneId } from '../state/pane-workspace.types';
import { PaneError } from './pane-error/PaneError';
import { PaneLoading } from './PaneLoading';
import { PaneTargetContent } from './PaneTargetContent';

const PaneBannerProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const [banner, setBanner] = useState<Banner | null>(emptyBanner);
  return (
    <PaneBannerContext value={banner ?? emptyBanner}>
      <ThrowBanner value={setBanner}>{children}</ThrowBanner>
    </PaneBannerContext>
  );
};

interface PaneRendererProps {
  target: PaneTarget;
  paneId: PaneId;
  columnId: PaneColumnId;
  tileIndex: number;
  isFocused: boolean;
}

export const PaneRenderer = memo(
  ({ target, paneId, columnId, tileIndex, isFocused }: PaneRendererProps) => (
    <PaneProvider paneId={paneId} columnId={columnId} tileIndex={tileIndex} isFocused={isFocused}>
      <PaneBannerProvider>
        <Suspense fallback={<PaneLoading />}>
          <PaneError>
            <PaneTargetContent target={target} />
          </PaneError>
        </Suspense>
      </PaneBannerProvider>
    </PaneProvider>
  ),
);
PaneRenderer.displayName = 'PaneRenderer';
