import { type ApiError } from '@boluo/api';
import { post } from '@boluo/api-browser';
import Clipboard from '@boluo/icons/Clipboard';
import Refresh from '@boluo/icons/Refresh';
import { type FC, useId, useRef } from 'react';
import { FormattedMessage } from 'react-intl';
import useSWRMutation from 'swr/mutation';
import { Button } from '@boluo/ui/Button';
import Icon from '@boluo/ui/Icon';
import { Loading } from '@boluo/ui/Loading';
import { TextInput } from '@boluo/ui/TextInput';
import { useCopiedTooltip } from '@boluo/ui/hooks/useCopiedTooltip';
import { neverMind } from '@boluo/utils/function';
import { unwrap } from '@boluo/utils/result';
import { useSpaceInviteLink } from '../hooks/useSpaceInviteLink';
import { ErrorDisplay } from './ErrorDisplay';

interface Props {
  spaceId: string;
}

export const SpaceInviteLinkField: FC<Props> = ({ spaceId }) => {
  const link = useSpaceInviteLink(spaceId);
  const {
    trigger: regenerate,
    data: regeneratedToken,
    isMutating: isRegenerating,
    error: regenerateError,
  } = useSWRMutation<string, ApiError, readonly ['/spaces/token', string]>(
    ['/spaces/token', spaceId],
    ([, id]) => post('/spaces/refresh_token', { id }, {}).then(unwrap),
    { populateCache: true, revalidate: false },
  );
  const isRegenerated = regeneratedToken != null;
  const id = useId();
  const inviteLinkRef = useRef<HTMLInputElement>(null);
  const { copy, setReference, copiedTooltip } = useCopiedTooltip();

  if (link == null) {
    return (
      <div className="py-2">
        <Loading />
      </div>
    );
  }

  const handleCopy = async () => {
    if (!(await copy(link))) inviteLinkRef.current?.select();
  };
  return (
    <div>
      <label htmlFor={id} className="mb-1 block">
        <FormattedMessage defaultMessage="Invite Link" />
      </label>
      <div className="flex flex-wrap gap-1">
        <TextInput
          ref={inviteLinkRef}
          id={id}
          className="min-w-0 grow basis-64"
          value={link}
          readOnly
        />

        <div className="flex gap-1">
          <Button ref={setReference} onClick={() => void handleCopy()}>
            <Icon icon={Clipboard} />
            <span>
              <FormattedMessage defaultMessage="Copy" />
            </span>
          </Button>
          {copiedTooltip}
          <Button
            onClick={() => void regenerate().catch(neverMind)}
            disabled={isRegenerating || isRegenerated}
          >
            <Icon icon={Refresh} />
            {isRegenerated ? (
              <FormattedMessage defaultMessage="Regenerated" />
            ) : (
              <FormattedMessage defaultMessage="Regenerate" />
            )}
          </Button>
        </div>
      </div>
      {regenerateError && <ErrorDisplay type="banner" error={regenerateError} />}
    </div>
  );
};

export const InviteSpaceMember: FC<Props> = ({ spaceId }) => {
  const id = useId();
  return (
    <div className="InviteSpaceMember flex max-w-lg flex-col gap-4">
      <SpaceInviteLinkField spaceId={spaceId} />
      <div>
        <div>
          <label htmlFor={id} className="mb-1 block">
            <FormattedMessage defaultMessage="Find By Name" />
          </label>
          <div>
            <TextInput id={id} className="w-full" placeholder="Not Implemented" />
          </div>
        </div>
      </div>
    </div>
  );
};
