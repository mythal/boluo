import Edit from '@boluo/icons/Edit';
import PaperPlane from '@boluo/icons/PaperPlane';
import { type FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useComposeIssues } from '../../hooks/useComposeIssues';
import { hasBlockingComposeIssue } from '../../state/compose-issues';
import { InComposeButton } from './InComposeButton';
import { Tooltip } from '@boluo/ui/Tooltip';
import { useSettings } from '../../hooks/useSettings';
import { Kbd } from '@boluo/ui/Kbd';
import { isApple } from '@boluo/utils/browser';

interface Props {
  isEditing?: boolean;
  send: () => Promise<void>;
}

export const SendButton: FC<Props> = ({ isEditing = false, send }) => {
  const intl = useIntl();

  const { enterSend } = useSettings();
  const issues = useComposeIssues();
  const title = isEditing
    ? intl.formatMessage({ defaultMessage: 'Edit' })
    : intl.formatMessage({ defaultMessage: 'Send' });
  return (
    <Tooltip
      placement="top-end"
      className="shrink-0 self-end py-1 pr-1"
      content={
        <>
          <div className="text-base">{title}</div>
          <div className="pb-1 text-sm">
            <span>
              <FormattedMessage defaultMessage="Press" />{' '}
            </span>
            {enterSend ? (
              <Kbd variant="small">↵</Kbd>
            ) : (
              <>
                <Kbd variant="small">{isApple() ? '⌘' : 'Ctrl'}</Kbd>
                <span> + </span>
                <Kbd variant="small">↵</Kbd>
              </>
            )}
          </div>
        </>
      }
    >
      <InComposeButton
        onClick={() => void send()}
        disabled={hasBlockingComposeIssue(issues)}
        label={title}
      >
        {isEditing ? <Edit /> : <PaperPlane />}
      </InComposeButton>
    </Tooltip>
  );
};
