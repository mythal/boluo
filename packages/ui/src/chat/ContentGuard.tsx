import clsx from 'clsx';
import { type FC, type ReactNode, useState } from 'react';
import { ContentGuardButton } from './ContentGuardButton';

interface Props {
  active: boolean;
  initiallyRevealed?: boolean;
  children: ReactNode;
}

export const ContentGuard: FC<Props> = ({ active, initiallyRevealed = false, children }) => {
  const [revealed, setRevealed] = useState(initiallyRevealed);
  const hidden = active && !revealed;
  return (
    <div className={clsx(active && 'relative')}>
      <div className="isolate" aria-hidden={hidden} inert={hidden}>
        {children}
      </div>
      {hidden && (
        <ContentGuardButton
          onReveal={() => {
            setRevealed(true);
          }}
        />
      )}
    </div>
  );
};
