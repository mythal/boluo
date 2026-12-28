import { type FC } from 'react';
import { useCurrentUserState } from '../hooks/useCurrentUserState';
import { useRootDefaultPane } from '../hooks/useRootDefaultPane';
import { PaneLayout } from './pane/PaneLayout';

export const ChatInvite: FC<{ spaceId: string; token: string }> = () => {
  const { status } = useCurrentUserState();
  return <PaneLayout defaultPane={useRootDefaultPane(status)} />;
};
