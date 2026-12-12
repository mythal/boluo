import { type FC } from 'react';
import type { PaneData } from '../../state/view.types';
import { CharacterPaneBadge } from '../pane-character/CharacterPaneBadge';
import { PaneTitleLabel } from './PaneTitleMeta';

export const PanePillContent: FC<{ pane: PaneData }> = ({ pane }) => (
  <>
    <PaneTitleLabel pane={pane} titleClassName="text-text-primary max-w-28 font-semibold" />
    {pane.type === 'CHARACTER' && <CharacterPaneBadge pane={pane} />}
  </>
);
