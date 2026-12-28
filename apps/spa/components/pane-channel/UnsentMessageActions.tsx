import { type FC } from 'react';
import { useSetAtom } from 'jotai';
import { FormattedMessage } from 'react-intl';
import { Button } from '@boluo/ui/Button';
import { type FailTo } from '../../state/channel.types';
import { chatAtom } from '../../state/chat.atoms';

interface Props {
  messageId: string;
  failTo: Extract<FailTo, { type: 'SEND' }>;
}

export const UnsentMessageActions: FC<Props> = ({ messageId, failTo }) => {
  const dispatch = useSetAtom(chatAtom);
  const handleDelete = () =>
    dispatch({ type: 'removeOptimisticMessage', payload: { id: messageId } });
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 pt-1 text-sm">
      <span className="text-state-danger-text">
        {failTo.onUpload ? (
          <FormattedMessage defaultMessage="Upload failed" />
        ) : (
          <FormattedMessage defaultMessage="Send failed" />
        )}
      </span>
      {failTo.retry && (
        <Button small onClick={failTo.retry}>
          <FormattedMessage defaultMessage="Retry" />
        </Button>
      )}
      <Button small onClick={handleDelete}>
        <FormattedMessage defaultMessage="Delete" />
      </Button>
    </div>
  );
};
