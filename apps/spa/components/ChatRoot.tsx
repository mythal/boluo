import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { type FC, lazy, type ReactNode, useEffect, useMemo } from 'react';
import { PaneWorkspaceView } from './PaneWorkspaceView';
import { PaneWelcome } from './PaneWelcome';
import { clearToken } from '@boluo/api-browser';
import { setTelemetryUser } from '../frontend-telemetry-user';

const PaneLogin = lazy(() => import('./PaneLogin'));

export const ChatRoot: FC = () => {
  const { data: currentUser, isLoading } = useQueryCurrentUser({
    onSuccess: (data) => {
      if (!data) clearToken();
    },
  });
  useEffect(() => {
    setTelemetryUser(currentUser?.id);
  }, [currentUser?.id]);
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
  return <PaneWorkspaceView defaultPane={defaultPane} />;
};
