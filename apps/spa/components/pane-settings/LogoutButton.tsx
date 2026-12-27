import LogOut from '@boluo/icons/LogOut';
import { Button } from '@boluo/ui/Button';
import { type FC, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { useLogoutToRoot } from '../../hooks/useLogoutToRoot';
import { ConfirmPopover } from '../ConfirmPopover';

export const LogoutButton: FC = () => {
  const logout = useLogoutToRoot();
  const [isConfirmOpen, setConfirmOpen] = useState(false);
  return (
    <ConfirmPopover
      open={isConfirmOpen}
      onOpenChange={setConfirmOpen}
      trigger={(props) => (
        <Button active={isConfirmOpen} {...props}>
          <LogOut />
          <span>
            <FormattedMessage defaultMessage="Logout" />
          </span>
        </Button>
      )}
      confirmLabel={<FormattedMessage defaultMessage="Logout" />}
      onConfirm={logout}
    >
      <FormattedMessage defaultMessage="Log out? Your open panes will be closed." />
    </ConfirmPopover>
  );
};
