import { use } from 'react';
import { PaneContext } from '../state/view.context';
import type { PaneId } from '../state/pane-workspace.types';

export const usePaneId = (): PaneId | null => use(PaneContext).paneId;
