import Refresh from '@boluo/icons/Refresh';
import type { ReactNode } from 'react';
import { useCallback } from 'react';
import { Button } from './Button';
import Icon from './Icon';
import clsx from 'clsx';

interface Props {
  className?: string;
  small?: boolean;
  variant?: 'default' | 'primary';
  children: ReactNode;
}

export const RefreshButton = ({ className, small = false, variant, children }: Props) => {
  const refresh = useCallback(() => {
    location.reload();
  }, []);
  return (
    <Button
      onClick={refresh}
      className={clsx('RefreshButton', className)}
      small={small}
      variant={variant}
    >
      <Icon icon={Refresh} />
      {children}
    </Button>
  );
};
