import { type FC } from 'react';
import type { PaneData } from '../../state/pane-specs';
import { PanePillBadge, PaneTitleLabel } from './PaneRegistry';

export const PanePillContent: FC<{ pane: PaneData }> = ({ pane }) => (
  <>
    <PaneTitleLabel pane={pane} titleClassName="text-text-primary max-w-28 font-semibold" />
    <PanePillBadge pane={pane} />
  </>
);
