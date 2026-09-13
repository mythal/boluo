import LogIn from '@boluo/icons/LogIn';
import { type FC, type MouseEventHandler, useCallback } from 'react';
import { FormattedMessage } from 'react-intl';
import { usePaneActions } from '../hooks/usePaneActions';
import { LoginForm } from './account/LoginForm';
import { PaneBox } from './PaneBox';
import { PaneHeaderBox } from './PaneHeaderBox';
import { paneHref } from '../href';
import * as classes from '@boluo/ui/classes';

const signUpPaneHref = paneHref({ type: 'SIGN_UP' });

const resetPasswordPaneHref = paneHref({ type: 'RESET_PASSWORD' });

export const PaneLogin: FC = () => {
  const { closePane: close, openPane } = usePaneActions();
  const handleForgotPassword: MouseEventHandler<HTMLAnchorElement> = useCallback(
    (event) => {
      event.preventDefault();
      openPane({ type: 'RESET_PASSWORD' });
    },
    [openPane],
  );
  const handleOpenSignUp: MouseEventHandler<HTMLAnchorElement> = useCallback(
    (event) => {
      event.preventDefault();
      openPane({ type: 'SIGN_UP' });
    },
    [openPane],
  );
  return (
    <PaneBox
      header={
        <PaneHeaderBox icon={<LogIn />}>
          <FormattedMessage defaultMessage="Login" />
        </PaneHeaderBox>
      }
    >
      <div className="p-pane max-w-lg">
        <LoginForm onSuccess={close} className="w-full" />
        <div className="mt-3 flex justify-between">
          <a href={signUpPaneHref} className={classes.link} onClick={handleOpenSignUp}>
            <FormattedMessage defaultMessage="Sign Up" />
          </a>
          <a href={resetPasswordPaneHref} className={classes.link} onClick={handleForgotPassword}>
            <FormattedMessage defaultMessage="Forgot password?" />
          </a>
        </div>
      </div>
    </PaneBox>
  );
};

export default PaneLogin;
