import React, { type FC, useMemo } from 'react';
import { Loading } from '@boluo/ui/Loading';
import { Spinner } from '@boluo/ui/Spinner';
import { PaneBox } from './PaneBox';
import { PaneHeaderBox } from './PaneHeaderBox';
import { LoadingText } from '@boluo/ui/LoadingText';

interface Props {
  children?: React.ReactNode;
}

export const PaneLoading: FC<Props> = ({ children }) => {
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
      <Loading />
      {children}
    </PaneBox>
  );
};
