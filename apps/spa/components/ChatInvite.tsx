import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { type FC, lazy, type ReactNode, useMemo } from 'react';
import { PaneLayout } from './pane/PaneLayout';
import { PaneWelcome } from './PaneWelcome';

const PaneLogin = lazy(() => import('./PaneLogin'));

export const ChatInvite: FC<{ spaceId: string; token: string }> = () => {
  const { data: currentUser, isLoading } = useQueryCurrentUser();
  const defaultPane: ReactNode = useMemo(() => {
    if (isLoading) {
      return null;
    }
    if (!currentUser) {
      return <PaneLogin />;
    } else {
      return <PaneWelcome />;
    }
  }, [currentUser, isLoading]);
  return <PaneLayout defaultPane={defaultPane} />;
};
