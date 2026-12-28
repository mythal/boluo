import TriangleAlert from '@boluo/icons/TriangleAlert';
import { Delay } from '@boluo/ui/Delay';
import { FallbackIcon } from '@boluo/ui/FallbackIcon';
import Icon from '@boluo/ui/Icon';
import clsx from 'clsx';
import { type FC, type ReactNode } from 'react';

export const MissingNameLabel: FC<{ className?: string; children: ReactNode }> = ({
  className,
  children,
}) => (
  <span className={clsx('font-ui font-normal', className)}>
    <Delay fallback={<FallbackIcon />}>
      <Icon className="mr-1" icon={TriangleAlert} />
    </Delay>
    {children}
  </span>
);
