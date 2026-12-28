import {
  autoUpdate,
  flip,
  FloatingFocusManager,
  FloatingPortal,
  offset,
  type OpenChangeReason,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from '@floating-ui/react';
import { type ApiError, type Space, type SpaceMemberWithUser, type User } from '@boluo/api';
import { post } from '@boluo/api-browser';
import EllipsisVertical from '@boluo/icons/EllipsisVertical';
import UserCog from '@boluo/icons/UserCog';
import UserX from '@boluo/icons/UserX';
import clsx from 'clsx';
import { type FC, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import useSWRMutation from 'swr/mutation';
import { Button } from '@boluo/ui/Button';
import Icon from '@boluo/ui/Icon';
import { neverMind } from '@boluo/utils/function';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { ErrorDisplay } from '../ErrorDisplay';
import { InListButton } from './InListButton';

const ActionError: FC<{ error: ApiError }> = ({ error }) => (
  <div role="alert" className="py-2 text-sm">
    <ErrorDisplay type="banner" error={error} />
  </div>
);

const ExileConfirm: FC<{ spaceId: string; user: User; onCancel: () => void }> = ({
  spaceId,
  user,
  onCancel,
}) => {
  const key = ['/spaces/members', spaceId] as const;
  const {
    trigger: exile,
    isMutating,
    error,
  } = useSWRMutation<Record<string, SpaceMemberWithUser>, ApiError, typeof key>(
    key,
    async ([_, spaceId]) => {
      const result = await post('/spaces/kick', { spaceId, userId: user.id }, {});
      return result.unwrap();
    },
    {
      populateCache: (updatedMembers) => updatedMembers,
      revalidate: false,
    },
  );

  return (
    <div className="max-w-sm p-3">
      <div>
        <FormattedMessage
          defaultMessage="Are you sure you want to exile {nickname} ({username})?"
          values={{ nickname: user.nickname, username: user.username }}
        />
      </div>
      {error != null && <ActionError error={error} />}
      <div className="flex justify-end gap-2 pt-3">
        <Button small autoFocus onClick={onCancel}>
          <FormattedMessage defaultMessage="Cancel" />
        </Button>
        <Button
          small
          variant="danger"
          disabled={isMutating}
          onClick={() => void exile().catch(neverMind)}
        >
          <FormattedMessage defaultMessage="Exile" />
        </Button>
      </div>
    </div>
  );
};

const MENU_ITEM_CLASS =
  'hover:bg-surface-interactive-hover focus-visible:bg-surface-interactive-hover flex w-full cursor-pointer items-center gap-2 rounded-xs px-2 py-1.5 text-left whitespace-nowrap focus:outline-none';

const ToggleAdminItem: FC<{
  spaceId: string;
  userId: string;
  isAdmin: boolean;
  onDone: () => void;
}> = ({ spaceId, userId, isAdmin, onDone }) => {
  const key = ['/spaces/members', spaceId] as const;
  const {
    trigger: toggleAdmin,
    isMutating,
    error,
  } = useSWRMutation<Space, ApiError, typeof key>(
    key,
    async ([_, spaceId]) => {
      const result = await post('/spaces/edit', null, {
        spaceId,
        name: null,
        description: null,
        defaultDiceType: null,
        explorable: null,
        isPublic: null,
        allowSpectator: null,
        grantAdmins: isAdmin ? [] : [userId],
        removeAdmins: isAdmin ? [userId] : [],
      });
      return result.unwrap();
    },
    { onSuccess: onDone },
  );
  return (
    <>
      <button
        type="button"
        role="menuitem"
        disabled={isMutating}
        onClick={() => void toggleAdmin().catch(neverMind)}
        className={MENU_ITEM_CLASS}
      >
        <Icon icon={UserCog} />
        {isAdmin ? (
          <FormattedMessage defaultMessage="Remove from Admins" />
        ) : (
          <FormattedMessage defaultMessage="Make Admin" />
        )}
      </button>
      {error != null && <ActionError error={error} />}
    </>
  );
};

interface Props {
  spaceId: string;
  user: User;
  isAdmin: boolean;
  canEditAdmins: boolean;
}

type View = 'CLOSED' | 'MENU' | 'CONFIRM_EXILE';

export const MemberActionsMenu: FC<Props> = ({ spaceId, user, isAdmin, canEditAdmins }) => {
  const intl = useIntl();
  const [view, setView] = useState<View>('CLOSED');
  const open = view !== 'CLOSED';
  const handleOpenChange = (nextOpen: boolean, event?: Event, reason?: OpenChangeReason) => {
    if (reason === 'escape-key') event?.preventDefault();
    setView(nextOpen ? 'MENU' : 'CLOSED');
  };
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: handleOpenChange,
    placement: 'bottom-end',
    middleware: [offset(4), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const click = useClick(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: view === 'CONFIRM_EXILE' ? 'alertdialog' : 'menu' });
  const { getReferenceProps, getFloatingProps } = useInteractions([click, dismiss, role]);
  const label = intl.formatMessage(
    { defaultMessage: 'Actions for {name}' },
    { name: user.nickname },
  );

  return (
    <>
      <InListButton
        ref={setReference}
        active={open}
        {...getReferenceProps()}
        aria-label={label}
        title={label}
      >
        <Icon icon={EllipsisVertical} />
      </InListButton>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false}>
            <FloatingBox
              ref={setFloating}
              style={floatingStyles}
              {...getFloatingProps()}
              aria-label={label}
              className="max-w-[calc(100vw-16px)] shadow-lg focus:outline-none"
            >
              {view === 'CONFIRM_EXILE' ? (
                <ExileConfirm spaceId={spaceId} user={user} onCancel={() => setView('CLOSED')} />
              ) : (
                <div className="min-w-36 p-1">
                  {canEditAdmins && (
                    <ToggleAdminItem
                      spaceId={spaceId}
                      userId={user.id}
                      isAdmin={isAdmin}
                      onDone={() => setView('CLOSED')}
                    />
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setView('CONFIRM_EXILE')}
                    className={clsx(MENU_ITEM_CLASS, 'text-state-danger-text')}
                  >
                    <Icon icon={UserX} />
                    <FormattedMessage defaultMessage="Exile" />
                  </button>
                </div>
              )}
            </FloatingBox>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
};
