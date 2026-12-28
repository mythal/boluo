import Bell from '@boluo/icons/Bell';
import { type FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { type NotificationProblem, useNotificationSwitch } from '../../hooks/useNotificationSwitch';
import { type User } from '@boluo/api';
import { Button } from '@boluo/ui/Button';
import { LampSwitch } from '@boluo/ui/LampSwitch';
import { Popover } from '@boluo/ui/Popover';
import { usePopover } from '@boluo/ui/hooks/usePopover';

export const AppOperations: FC<{ currentUser: User | null | undefined }> = ({ currentUser }) => {
  return (
    <div className="flex justify-end px-4 pt-4">
      {currentUser != null && <NotificationSwitch />}
    </div>
  );
};

const NotificationProblemMessage: FC<{ problem: NotificationProblem }> = ({ problem }) => {
  switch (problem) {
    case 'UNSUPPORTED':
      return (
        <FormattedMessage defaultMessage="Your device does not support sending notifications." />
      );
    case 'BLOCKED':
      return (
        <FormattedMessage defaultMessage="Your browser blocks notifications. Allow them in its site settings." />
      );
    case 'UNANSWERED':
      return (
        <FormattedMessage defaultMessage="Choose “Allow” when the browser asks about notifications." />
      );
  }
};

export const NotificationSwitch: FC = () => {
  const intl = useIntl();
  const { canNotify, problem, startNotify, stopNotify, dismissProblem } = useNotificationSwitch();
  const popover = usePopover({
    open: problem != null,
    onOpenChange: (open) => {
      if (!open) dismissProblem();
    },
    placement: 'top-end',
    role: null,
    opensOnTrigger: false,
  });
  const title = canNotify
    ? intl.formatMessage({ defaultMessage: 'Turn off notification' })
    : intl.formatMessage({ defaultMessage: 'Turn on notification' });

  const handleClick = () => {
    if (canNotify) {
      stopNotify();
    } else {
      startNotify();
    }
  };

  return (
    <>
      <Button
        small
        on={canNotify}
        title={title}
        className="relative"
        onClick={handleClick}
        {...popover.triggerProps}
      >
        <Bell />
        <LampSwitch isOn={canNotify} />
      </Button>
      <Popover
        popover={popover}
        focus="stay"
        role="alert"
        className="font-ui w-max max-w-56 px-3 py-2"
      >
        {problem != null && <NotificationProblemMessage problem={problem} />}
      </Popover>
    </>
  );
};
