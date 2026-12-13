import AlertCircle from '@boluo/icons/AlertCircle';
import { useMemo } from 'react';
import { FormattedMessage } from 'react-intl';
import { PaneLayout } from './pane/PaneLayout';
import { PaneBox } from './PaneBox';
import { PaneHeaderBox } from './PaneHeaderBox';

export const ChatNotFound = () => {
  const defaultPane = useMemo(
    () => (
      <PaneBox
        header={
          <PaneHeaderBox icon={<AlertCircle />}>
            <FormattedMessage defaultMessage="Not Found" />
          </PaneHeaderBox>
        }
      >
        <div className="ChatNotFound flex h-full w-full items-center justify-center">
          <FormattedMessage defaultMessage="Not Found" />
        </div>
      </PaneBox>
    ),
    [],
  );
  return <PaneLayout defaultPane={defaultPane} />;
};
