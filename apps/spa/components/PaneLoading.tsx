import React, { type FC, useMemo } from 'react';
import { Loading } from '@boluo/ui/Loading';
import { Spinner } from '@boluo/ui/Spinner';
import { PaneBox } from './PaneBox';
import { PaneHeaderBox } from './PaneHeaderBox';
import { LoadingText } from '@boluo/ui/LoadingText';
import { usePaneFrame } from './pane/PaneFrameContext';

interface Props {
  children?: React.ReactNode;
}

export const PaneLoading: FC<Props> = ({ children }) => {
  const isContentSized = usePaneFrame().sizing === 'content';
  const header = useMemo(
    () => (
      <PaneHeaderBox withoutDefaultOperators icon={<Spinner />}>
        <LoadingText />
      </PaneHeaderBox>
    ),
    [],
  );
  return (
    <PaneBox header={header}>
      <div className={isContentSized ? 'flex min-h-28 items-center justify-center' : 'h-full'}>
        <Loading />
      </div>
      {children}
    </PaneBox>
  );
};
