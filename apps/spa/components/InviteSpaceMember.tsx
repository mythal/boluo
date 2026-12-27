import { post } from '@boluo/api-browser';
import Clipboard from '@boluo/icons/Clipboard';
import Refresh from '@boluo/icons/Refresh';
import { type FC, useCallback, useId, useRef, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { useSWRConfig } from 'swr';
import { Button } from '@boluo/ui/Button';
import Icon from '@boluo/ui/Icon';
import { Loading } from '@boluo/ui/Loading';
import { TextInput } from '@boluo/ui/TextInput';
import { useSpaceInviteLink } from '../hooks/useSpaceInviteLink';

interface Props {
  spaceId: string;
}

export const InviteSpaceMember: FC<Props> = ({ spaceId }) => {
  const link = useSpaceInviteLink(spaceId);
  const { mutate } = useSWRConfig();
  const id = useId();
  const inviteLinkRef = useRef<HTMLInputElement>(null);
  const copy = useCallback(() => {
    if (inviteLinkRef.current) {
      inviteLinkRef.current.select();
      document.execCommand('copy');
    }
  }, []);
  const [didRefresh, setDidRefresh] = useState(false);
  const handleRefresh = useCallback(() => {
    setDidRefresh(true);

    void (async () => {
      const result = await post('/spaces/refresh_token', { id: spaceId }, {});
      if (result.isOk) {
        await mutate(['/spaces/token', spaceId], result.some);
      }
    })();
  }, [mutate, spaceId]);

  if (link == null) {
    return (
      <div className="py-2">
        <Loading />
      </div>
    );
  }

  return (
    <div className="InviteSpaceMember flex max-w-lg flex-col gap-4">
      <div>
        <label htmlFor={id + 'link'} className="mb-1 block">
          <FormattedMessage defaultMessage="Invite Link" />
        </label>
        <div className="flex gap-1">
          <TextInput
            ref={inviteLinkRef}
            id={id + 'link'}
            className="w-full flex-1"
            value={link}
            readOnly
          />

          <Button onClick={copy}>
            <Icon icon={Clipboard} />
            <span>
              <FormattedMessage defaultMessage="Copy" />
            </span>
          </Button>
          <Button onClick={handleRefresh} disabled={didRefresh}>
            <Icon icon={Refresh} />
            {didRefresh ? (
              <FormattedMessage defaultMessage="Regenerated" />
            ) : (
              <FormattedMessage defaultMessage="Regenerate" />
            )}
          </Button>
        </div>
      </div>
      <div>
        <div>
          <label htmlFor={id + 'find'} className="mb-1 block">
            <FormattedMessage defaultMessage="Find By Name" />
          </label>
          <div>
            <TextInput id={id + 'find'} className="w-full" placeholder="Not Implemented" />
          </div>
        </div>
      </div>
    </div>
  );
};
