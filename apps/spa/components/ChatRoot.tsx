import { type FC, useEffect } from 'react';
import { clearToken } from '@boluo/api-browser';
import { setTelemetryUser } from '../frontend-telemetry-user';
import { useCurrentUserState } from '../hooks/useCurrentUserState';
import { useRootDefaultPane } from '../hooks/useRootDefaultPane';
import { PaneLayout } from './pane/PaneLayout';

export const ChatRoot: FC = () => {
  const state = useCurrentUserState({
    onSuccess: (data) => {
      if (!data) clearToken();
    },
  });
  const userId = state.status === 'user' ? state.user.id : undefined;
  useEffect(() => {
    setTelemetryUser(userId);
  }, [userId]);
  return <PaneLayout defaultPane={useRootDefaultPane(state.status)} />;
};
