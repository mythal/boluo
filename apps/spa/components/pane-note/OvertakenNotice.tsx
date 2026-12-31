import { Button } from '@boluo/ui/Button';
import type { FC, ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';
import { Notice } from '../entries/Notice';

interface Props {
  children: ReactNode;
  disabled: boolean;
  onOverwrite: () => void;
  onDiscard: () => void;
}

export const OvertakenNotice: FC<Props> = ({ children, disabled, onOverwrite, onDiscard }) => (
  <div role="alert">
    <Notice>
      {children}
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Button small disabled={disabled} onClick={onDiscard}>
          <FormattedMessage defaultMessage="Use theirs" />
        </Button>
        <Button small disabled={disabled} onClick={onOverwrite}>
          <FormattedMessage defaultMessage="Use mine" />
        </Button>
      </div>
    </Notice>
  </div>
);
