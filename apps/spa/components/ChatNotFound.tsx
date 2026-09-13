import { useMemo } from 'react';
import { PaneWorkspaceView } from './PaneWorkspaceView';

export const ChatNotFound = () => {
  const defaultPane = useMemo(() => {
    return (
      <div className="ChatNotFound flex h-full w-full items-center justify-center">Not found</div>
    );
  }, []);
  return <PaneWorkspaceView defaultPane={defaultPane} />;
};
