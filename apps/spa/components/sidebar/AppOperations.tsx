import Bell from '@boluo/icons/Bell';
import clsx from 'clsx';
import { type FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { type NotificationProblem, useNotificationSwitch } from '../../hooks/useNotificationSwitch';
import { type User } from '@boluo/api';
import { Button } from '@boluo/ui/Button';
import { LampSwitch } from '@boluo/ui/LampSwitch';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import {
  autoUpdate,
  FloatingPortal,
  offset,
  shift,
  useDismiss,
  useFloating,
  useInteractions,
} from '@floating-ui/react';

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
  const { refs, context, floatingStyles } = useFloating({
    open: problem != null,
    onOpenChange: (open) => {
      if (!open) dismissProblem();
    },
    placement: 'top-end',
    middleware: [offset(8), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const { getReferenceProps, getFloatingProps } = useInteractions([useDismiss(context)]);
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
        ref={setReference}
        aria-pressed={canNotify}
        title={title}
        className={clsx('relative')}
        {...getReferenceProps({ onClick: handleClick })}
      >
        <Bell />
        <LampSwitch isOn={canNotify} />
      </Button>
      {problem != null && (
        <FloatingPortal>
          <FloatingBox
            ref={setFloating}
            role="alert"
            style={floatingStyles}
            {...getFloatingProps()}
            className="font-ui w-max max-w-56 px-3 py-2"
          >
            <NotificationProblemMessage problem={problem} />
          </FloatingBox>
        </FloatingPortal>
      )}
    </>
  );
};
