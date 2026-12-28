import type { ReactNode } from 'react';
import { lazy, useMemo } from 'react';
import { FormattedMessage } from 'react-intl';
import { CurrentUserFailed } from '../components/CurrentUserFailed';
import { PaneBox } from '../components/PaneBox';
import { PaneHeaderBox } from '../components/PaneHeaderBox';
import { PaneWelcome } from '../components/PaneWelcome';
import type { CurrentUserState } from './useCurrentUserState';

const PaneLogin = lazy(() => import('../components/PaneLogin'));

export const useRootDefaultPane = (status: CurrentUserState['status']): ReactNode =>
  useMemo(() => {
    switch (status) {
      case 'loading':
        return null;
      case 'guest':
        return <PaneLogin />;
      case 'user':
        return <PaneWelcome />;
      case 'failed':
        return (
          <PaneBox
            header={
              <PaneHeaderBox>
                <FormattedMessage defaultMessage="Oops!" />
              </PaneHeaderBox>
            }
          >
            <div className="p-pane">
              <CurrentUserFailed />
            </div>
          </PaneBox>
        );
    }
  }, [status]);
